import { logger } from "../../config/logger";
import { AppError } from "../../shared/AppError";
import { analysisQueue, scheduleAnalysis } from "../analysis/analysis.service";
import { ANALYSIS_INPUT_FIELDS, canTransition, STATUS_TRANSITIONS, type LeadSource } from "./lead.constants";
import * as repo from "./lead.repository";
import type { CreateLeadInput, ListLeadsQuery, PublicLeadInput, UpdateLeadInput } from "./lead.schema";

type Actor = { email: string } | undefined;

export async function createLead(input: CreateLeadInput, source: LeadSource, actor?: Actor) {
  // Same person writing again is common. Keep the new lead, but link it to the open one
  // so sales sees the history instead of the system silently dropping data.
  const duplicate = await repo.findOpenByEmail(input.email);

  const lead = await repo.create({
    ...input,
    source,
    status: "New",
    duplicateOf: duplicate?._id,
    statusHistory: [{ to: "New", changedBy: actor?.email ?? source, changedAt: new Date() }],
    analysis: { status: "pending", requestedAt: new Date(), attempts: 0 },
  });

  analysisQueue.enqueue(String(lead._id));
  return lead;
}

export async function submitPublicLead({ website, ...input }: PublicLeadInput) {
  // Honeypot filled: almost certainly a bot. Pretend success so it learns nothing.
  if (website) {
    logger.warn("Public form submission rejected by honeypot");
    return;
  }
  await createLead(input, "web_form");
}

export async function listLeads(query: ListLeadsQuery) {
  const { items, total } = await repo.list(query);
  return {
    items,
    page: query.page,
    limit: query.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getLead(id: string) {
  const lead = await repo.findById(id);
  if (!lead) throw AppError.notFound("Lead not found");
  return lead;
}

export async function updateLead(id: string, input: UpdateLeadInput, actor: Actor) {
  const lead = await getLead(id);
  const { status, ...fields } = input;

  if (status && status !== lead.status) {
    if (!canTransition(lead.status, status)) {
      throw AppError.unprocessable(`Cannot move a lead from ${lead.status} to ${status}`, {
        allowed: STATUS_TRANSITIONS[lead.status],
      });
    }
    lead.statusHistory.push({ from: lead.status, to: status, changedBy: actor?.email, changedAt: new Date() });
    lead.status = status;
  }

  const analysisInputChanged = ANALYSIS_INPUT_FIELDS.some(
    (key) => key in fields && (fields[key] ?? undefined) !== (lead[key] ?? undefined),
  );

  for (const [key, value] of Object.entries(fields)) {
    // null from the edit form means "clear this optional field"
    lead.set(key, value === null ? undefined : value);
  }

  if (fields.email && lead.isModified("email")) {
    const duplicate = await repo.findOpenByEmail(fields.email, id);
    lead.duplicateOf = duplicate?._id;
  }

  await lead.save();

  // The old score no longer reflects what the lead said, so analyse again
  if (analysisInputChanged) {
    await scheduleAnalysis(id);
    return getLead(id);
  }
  return lead;
}

export async function deleteLead(id: string) {
  const deleted = await repo.deleteById(id);
  if (!deleted) throw AppError.notFound("Lead not found");
}

export async function reanalyzeLead(id: string) {
  const lead = await getLead(id);
  if (lead.analysis?.status === "pending" || lead.analysis?.status === "processing") {
    throw AppError.conflict("Analysis is already in progress for this lead");
  }
  await scheduleAnalysis(id);
  return getLead(id);
}

export async function getStats() {
  const { byStatus, byCategory, total } = await repo.stats();
  const toMap = (rows: { _id: string | null; count: number }[]) =>
    Object.fromEntries(rows.map((r) => [r._id ?? "Unscored", r.count]));
  return { total, byStatus: toMap(byStatus), byCategory: toMap(byCategory) };
}
