import type { QueryFilter, SortOrder } from "mongoose";
import type { Types } from "mongoose";
import { LeadModel, type Lead } from "./lead.model";
import type { ListLeadsQuery } from "./lead.schema";
import type { AnalysisResult } from "../analysis/analysis.schema";
import type { LeadSource, LeadStatus } from "./lead.constants";

/** All database access for leads lives here, so services stay free of query details. */

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type NewLeadRecord = {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  message?: string;
  source: LeadSource;
  status: LeadStatus;
  duplicateOf?: Types.ObjectId;
  statusHistory: { from?: LeadStatus; to: LeadStatus; changedBy?: string; changedAt: Date }[];
  analysis: { status: "pending"; requestedAt: Date; attempts: number };
};

export async function create(data: NewLeadRecord) {
  return LeadModel.create(data);
}

export async function findById(id: string) {
  return LeadModel.findById(id);
}

export async function list({ page, limit, status, category, q, sort }: ListLeadsQuery) {
  const filter: QueryFilter<Lead> = {};
  if (status) filter.status = status;
  if (category) filter["analysis.category"] = category;
  if (q) {
    // Escaped so user input can never become a regex pattern (ReDoS / injection)
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ name: rx }, { email: rx }, { company: rx }];
  }

  const sortBy: Record<string, SortOrder> =
    sort === "oldest" ? { createdAt: 1 } : sort === "score" ? { "analysis.score": -1, createdAt: -1 } : { createdAt: -1 };

  const [items, total] = await Promise.all([
    LeadModel.find(filter)
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit)
      .select("-analysisHistory -statusHistory"),
    LeadModel.countDocuments(filter),
  ]);

  return { items, total };
}

export async function deleteById(id: string) {
  return LeadModel.findByIdAndDelete(id);
}

/** Most recent lead with the same email that is still being worked on */
export async function findOpenByEmail(email: string, excludeId?: string) {
  const filter: QueryFilter<Lead> = { email, status: { $ne: "Closed" } };
  if (excludeId) filter._id = { $ne: excludeId };
  return LeadModel.findOne(filter).sort({ createdAt: -1 }).select("_id");
}

export async function stats() {
  const [byStatus, byCategory, total] = await Promise.all([
    LeadModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    LeadModel.aggregate<{ _id: string | null; count: number }>([
      { $group: { _id: "$analysis.category", count: { $sum: 1 } } },
    ]),
    LeadModel.countDocuments(),
  ]);
  return { byStatus, byCategory, total };
}

/** Marks a lead as waiting for analysis and returns the token that identifies this request */
export async function requestAnalysis(id: string) {
  const requestedAt = new Date();
  const lead = await LeadModel.findByIdAndUpdate(
    id,
    { $set: { "analysis.status": "pending", "analysis.requestedAt": requestedAt }, $unset: { "analysis.error": 1 } },
    { returnDocument: "after" },
  );
  return lead ? requestedAt : null;
}

/**
 * Atomically moves a pending analysis to "processing". Returns null if another worker
 * already took it or the lead was deleted, so the same lead is never analysed twice at once.
 */
export async function claimAnalysis(id: string) {
  return LeadModel.findOneAndUpdate(
    { _id: id, "analysis.status": "pending" },
    { $set: { "analysis.status": "processing" }, $inc: { "analysis.attempts": 1 } },
    { returnDocument: "after" },
  );
}

/**
 * Saves a finished analysis only if nobody requested a newer one meanwhile
 * (e.g. the lead's message was edited while Gemini was still thinking).
 */
export async function completeAnalysis(id: string, requestedAt: Date | undefined, result: AnalysisResult) {
  const analyzedAt = new Date();
  const finished = { ...result, analyzedAt };
  return LeadModel.findOneAndUpdate(
    { _id: id, "analysis.requestedAt": requestedAt, "analysis.status": "processing" },
    {
      $set: {
        "analysis.status": "completed",
        "analysis.category": result.category,
        "analysis.score": result.score,
        "analysis.summary": result.summary,
        "analysis.nextAction": result.nextAction,
        "analysis.signals": result.signals,
        "analysis.provider": result.provider,
        "analysis.model": result.model,
        "analysis.fallbackReason": result.fallbackReason,
        "analysis.analyzedAt": analyzedAt,
      },
      $unset: { "analysis.error": 1 },
      $push: { analysisHistory: { $each: [finished], $position: 0, $slice: 10 } },
    },
    { returnDocument: "after" },
  );
}

export async function failAnalysis(id: string, requestedAt: Date | undefined, error: string) {
  return LeadModel.findOneAndUpdate(
    { _id: id, "analysis.requestedAt": requestedAt, "analysis.status": "processing" },
    { $set: { "analysis.status": "failed", "analysis.error": error.slice(0, 500) } },
    { returnDocument: "after" },
  );
}

/** Leads left pending/processing by a crash or restart, so the queue can pick them up again */
export async function findUnfinishedAnalysisIds() {
  const leads = await LeadModel.find({ "analysis.status": { $in: ["pending", "processing"] } })
    .select("_id")
    .limit(500);
  return leads.map((l) => String(l._id));
}

export async function resetStuckProcessing() {
  await LeadModel.updateMany({ "analysis.status": "processing" }, { $set: { "analysis.status": "pending" } });
}

export async function setTelegramNotification(id: string, status: "sent" | "failed" | "skipped", error?: string) {
  await LeadModel.updateOne(
    { _id: id },
    { $set: { telegramNotification: { status, at: new Date(), ...(error ? { error: error.slice(0, 300) } : {}) } } },
  );
}

export type StatusChange = { from: LeadStatus; to: LeadStatus; changedBy?: string };
