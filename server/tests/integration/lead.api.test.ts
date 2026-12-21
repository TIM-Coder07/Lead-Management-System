import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { connectDatabase } from "../../src/config/database";
import { analysisQueue } from "../../src/modules/analysis/analysis.service";
import { LeadModel } from "../../src/modules/leads/lead.model";

/**
 * Full HTTP + real MongoDB tests. Uses an in-memory MongoDB (downloaded on first run),
 * or the database in TEST_MONGODB_URI if set. No GEMINI_API_KEY is set, so analysis
 * runs through the rule based fallback and the tests stay deterministic and free.
 */
let mongo: MongoMemoryServer | undefined;
const app = createApp();
let token: string;

const auth = () => ({ Authorization: `Bearer ${token}` });

const hotLead = {
  name: "Rahim Uddin",
  email: "rahim@acme-retail.com",
  phone: "+880 1711-000000",
  company: "Acme Retail",
  message: "Please send a quote for 500 units, budget approved, we need delivery this month.",
};

beforeAll(async () => {
  const uri = process.env.TEST_MONGODB_URI ?? (mongo = await MongoMemoryServer.create()).getUri("lms_test");
  await connectDatabase(uri);
  await LeadModel.syncIndexes();

  const res = await request(app).post("/api/auth/login").send({ email: "admin@test.local", password: "Test@12345" });
  token = res.body.token;
});

beforeEach(async () => {
  await analysisQueue.onIdle();
  await LeadModel.deleteMany({});
});

afterAll(async () => {
  await analysisQueue.onIdle();
  await mongoose.disconnect();
  await mongo?.stop();
});

describe("auth", () => {
  it("rejects requests without a token", async () => {
    const res = await request(app).get("/api/leads");
    expect(res.status).toBe(401);
  });

  it("rejects a wrong password with a generic message", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "admin@test.local", password: "nope" });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Invalid email or password");
  });

  it("sets an httpOnly cookie on login", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "ADMIN@test.local", password: "Test@12345" });
    expect(res.status).toBe(200);
    expect(res.headers["set-cookie"][0]).toMatch(/lms_token=.*HttpOnly/);
  });
});

describe("lead CRUD", () => {
  it("validates input and reports every invalid field", async () => {
    const res = await request(app).post("/api/leads").set(auth()).send({ name: "A", email: "not-an-email", phone: "abc" });
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["name", "email", "phone"]));
  });

  it("rejects unknown fields (mass assignment guard)", async () => {
    const res = await request(app)
      .post("/api/leads")
      .set(auth())
      .send({ ...hotLead, status: "Closed", analysis: { category: "Hot" } });
    expect(res.status).toBe(400);
  });

  it("rejects operator injection in place of a string", async () => {
    const res = await request(app).post("/api/leads").set(auth()).send({ ...hotLead, email: { $gt: "" } });
    expect(res.status).toBe(400);
  });

  it("creates a lead, analyses it in the background and returns structured AI output", async () => {
    const created = await request(app).post("/api/leads").set(auth()).send(hotLead);
    expect(created.status).toBe(201);
    expect(created.body.lead).toMatchObject({ status: "New", source: "manual", analysis: { status: "pending" } });

    await analysisQueue.onIdle();

    const res = await request(app).get(`/api/leads/${created.body.lead.id}`).set(auth());
    expect(res.status).toBe(200);
    expect(res.body.lead.analysis).toMatchObject({
      status: "completed",
      category: "Hot",
      provider: "rules",
      summary: expect.any(String),
      nextAction: expect.any(String),
    });
    expect(res.body.lead.analysisHistory).toHaveLength(1);
    expect(res.body.lead.telegramNotification).toMatchObject({ status: "skipped" });
  });

  it("lists with filters, search and pagination", async () => {
    await request(app).post("/api/leads").set(auth()).send(hotLead);
    await request(app)
      .post("/api/leads")
      .set(auth())
      .send({ name: "Karim", email: "karim@gmail.com", message: "hi, student here, just looking" });
    await analysisQueue.onIdle();

    const hot = await request(app).get("/api/leads?category=Hot").set(auth());
    expect(hot.body.total).toBe(1);
    expect(hot.body.items[0].name).toBe("Rahim Uddin");

    const search = await request(app).get("/api/leads?q=karim").set(auth());
    expect(search.body.items.map((l: { name: string }) => l.name)).toEqual(["Karim"]);

    const regexSafe = await request(app).get("/api/leads?q=.*").set(auth());
    expect(regexSafe.body.total).toBe(0);

    const page = await request(app).get("/api/leads?limit=1&page=2").set(auth());
    expect(page.body).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });

    const bad = await request(app).get("/api/leads?status=Maybe").set(auth());
    expect(bad.status).toBe(400);
  });

  it("enforces status transitions and keeps history", async () => {
    const { body } = await request(app).post("/api/leads").set(auth()).send(hotLead);
    const id = body.lead.id;

    const contacted = await request(app).patch(`/api/leads/${id}`).set(auth()).send({ status: "Contacted" });
    expect(contacted.status).toBe(200);

    const backToNew = await request(app).patch(`/api/leads/${id}`).set(auth()).send({ status: "New" });
    expect(backToNew.status).toBe(422);
    expect(backToNew.body.error.details.allowed).toEqual(["Qualified", "Closed"]);

    const lead = await request(app).get(`/api/leads/${id}`).set(auth());
    expect(lead.body.lead.statusHistory.map((h: { to: string }) => h.to)).toEqual(["New", "Contacted"]);
  });

  it("re-analyses when the message is edited", async () => {
    const { body } = await request(app).post("/api/leads").set(auth()).send(hotLead);
    await analysisQueue.onIdle();

    await request(app)
      .patch(`/api/leads/${body.lead.id}`)
      .set(auth())
      .send({ message: "Sorry, I am a student doing research, just curious." });
    await analysisQueue.onIdle();

    const res = await request(app).get(`/api/leads/${body.lead.id}`).set(auth());
    expect(res.body.lead.analysis.category).not.toBe("Hot");
    expect(res.body.lead.analysisHistory).toHaveLength(2);
  });

  it("flags a second open lead with the same email as a duplicate", async () => {
    const first = await request(app).post("/api/leads").set(auth()).send(hotLead);
    const second = await request(app).post("/api/leads").set(auth()).send({ ...hotLead, email: "RAHIM@acme-retail.com" });
    expect(second.body.lead.duplicateOf).toBe(first.body.lead.id);
  });

  it("supports manual re-analysis", async () => {
    const { body } = await request(app).post("/api/leads").set(auth()).send(hotLead);
    await analysisQueue.onIdle();
    const res = await request(app).post(`/api/leads/${body.lead.id}/analyze`).set(auth());
    expect(res.status).toBe(202);
    await analysisQueue.onIdle();
  });

  it("deletes a lead", async () => {
    const { body } = await request(app).post("/api/leads").set(auth()).send(hotLead);
    expect((await request(app).delete(`/api/leads/${body.lead.id}`).set(auth())).status).toBe(204);
    expect((await request(app).get(`/api/leads/${body.lead.id}`).set(auth())).status).toBe(404);
  });

  it("returns 400 for a malformed id and 404 for an unknown one", async () => {
    expect((await request(app).get("/api/leads/123").set(auth())).status).toBe(400);
    expect((await request(app).get("/api/leads/64b000000000000000000000").set(auth())).status).toBe(404);
  });

  it("returns stats", async () => {
    await request(app).post("/api/leads").set(auth()).send(hotLead);
    await analysisQueue.onIdle();
    const res = await request(app).get("/api/leads/stats").set(auth());
    expect(res.body).toMatchObject({ total: 1, byStatus: { New: 1 }, byCategory: { Hot: 1 } });
  });
});

describe("public lead form", () => {
  it("accepts a submission without login and never echoes data back", async () => {
    const res = await request(app).post("/api/public/leads").send(hotLead);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ message: expect.any(String) });
    expect(await LeadModel.countDocuments({ source: "web_form" })).toBe(1);
  });

  it("drops honeypot submissions but answers the same way", async () => {
    const res = await request(app).post("/api/public/leads").send({ ...hotLead, website: "http://spam.example" });
    expect(res.status).toBe(201);
    expect(await LeadModel.countDocuments()).toBe(0);
  });
});
