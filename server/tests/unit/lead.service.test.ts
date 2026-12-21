import { beforeEach, describe, expect, it, vi } from "vitest";

// The service is tested without a database: repository and queue are mocked.
vi.mock("../../src/modules/leads/lead.repository", () => ({
  findOpenByEmail: vi.fn(),
  create: vi.fn(),
  findById: vi.fn(),
  deleteById: vi.fn(),
}));
vi.mock("../../src/modules/analysis/analysis.service", () => ({
  analysisQueue: { enqueue: vi.fn() },
  scheduleAnalysis: vi.fn().mockResolvedValue(true),
}));

import * as analysis from "../../src/modules/analysis/analysis.service";
import { canTransition } from "../../src/modules/leads/lead.constants";
import * as repo from "../../src/modules/leads/lead.repository";
import * as service from "../../src/modules/leads/lead.service";
import { AppError } from "../../src/shared/AppError";

const mocked = vi.mocked;

function fakeLead(overrides: Record<string, unknown> = {}) {
  const lead: any = {
    _id: "64b000000000000000000001",
    name: "Jane",
    email: "jane@acme.com",
    message: "Need a quote",
    status: "New",
    statusHistory: [],
    analysis: { status: "completed" },
    ...overrides,
    set(key: string, value: unknown) {
      this[key] = value;
    },
    isModified: () => false,
    save: vi.fn().mockResolvedValue(undefined),
  };
  return lead;
}

beforeEach(() => vi.clearAllMocks());

describe("status transitions", () => {
  it.each([
    ["New", "Contacted", true],
    ["New", "Closed", true],
    ["Contacted", "Qualified", true],
    ["Closed", "Contacted", true],
    ["Contacted", "New", false],
    ["Closed", "Qualified", false],
    ["Qualified", "New", false],
  ] as const)("%s -> %s allowed: %s", (from, to, allowed) => {
    expect(canTransition(from, to)).toBe(allowed);
  });
});

describe("createLead", () => {
  it("saves the lead, links an open duplicate and queues analysis", async () => {
    mocked(repo.findOpenByEmail).mockResolvedValue({ _id: "dup-id" } as any);
    mocked(repo.create).mockResolvedValue({ _id: "new-id" } as any);

    await service.createLead({ name: "Jane", email: "jane@acme.com" }, "manual", { email: "admin@x.com" });

    const saved = mocked(repo.create).mock.calls[0][0];
    expect(saved).toMatchObject({ status: "New", source: "manual", duplicateOf: "dup-id" });
    expect(saved.statusHistory[0]).toMatchObject({ to: "New", changedBy: "admin@x.com" });
    expect(saved.analysis.status).toBe("pending");
    expect(analysis.analysisQueue.enqueue).toHaveBeenCalledWith("new-id");
  });
});

describe("submitPublicLead", () => {
  it("silently drops honeypot submissions", async () => {
    await service.submitPublicLead({ name: "Bot", email: "bot@spam.com", message: "Buy cheap SEO now!!", website: "http://spam" });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("creates a web_form lead for real visitors", async () => {
    mocked(repo.findOpenByEmail).mockResolvedValue(null);
    mocked(repo.create).mockResolvedValue({ _id: "id" } as any);
    await service.submitPublicLead({ name: "Real", email: "real@corp.com", message: "Please send pricing" });
    expect(mocked(repo.create).mock.calls[0][0].source).toBe("web_form");
  });
});

describe("updateLead", () => {
  it("rejects an invalid status move with 422 and lists the allowed ones", async () => {
    mocked(repo.findById).mockResolvedValue(fakeLead({ status: "Closed" }));
    const err = await service.updateLead("id", { status: "Qualified" }, undefined).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(422);
    expect(err.details).toEqual({ allowed: ["Contacted"] });
  });

  it("records status history on a valid move", async () => {
    const lead = fakeLead();
    mocked(repo.findById).mockResolvedValue(lead);
    await service.updateLead("id", { status: "Contacted" }, { email: "rep@x.com" });
    expect(lead.status).toBe("Contacted");
    expect(lead.statusHistory).toEqual([expect.objectContaining({ from: "New", to: "Contacted", changedBy: "rep@x.com" })]);
    expect(analysis.scheduleAnalysis).not.toHaveBeenCalled();
  });

  it("re-runs the AI analysis when the message changes", async () => {
    mocked(repo.findById).mockResolvedValue(fakeLead());
    await service.updateLead("id", { message: "Actually we need 2000 units next week" }, undefined);
    expect(analysis.scheduleAnalysis).toHaveBeenCalledWith("id");
  });

  it("does not re-analyse when only the name changes", async () => {
    mocked(repo.findById).mockResolvedValue(fakeLead());
    await service.updateLead("id", { name: "Jane Doe" }, undefined);
    expect(analysis.scheduleAnalysis).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing lead", async () => {
    mocked(repo.findById).mockResolvedValue(null);
    await expect(service.updateLead("id", { name: "X Y" }, undefined)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("reanalyzeLead", () => {
  it("refuses while an analysis is already running", async () => {
    mocked(repo.findById).mockResolvedValue(fakeLead({ analysis: { status: "processing" } }));
    await expect(service.reanalyzeLead("id")).rejects.toMatchObject({ statusCode: 409 });
  });
});
