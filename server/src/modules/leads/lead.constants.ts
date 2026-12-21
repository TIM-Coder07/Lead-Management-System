export const LEAD_STATUSES = ["New", "Contacted", "Qualified", "Closed"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_CATEGORIES = ["Hot", "Warm", "Cold"] as const;
export type LeadCategory = (typeof LEAD_CATEGORIES)[number];

export const LEAD_SOURCES = ["manual", "web_form"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const ANALYSIS_STATUSES = ["pending", "processing", "completed", "failed"] as const;
export type AnalysisStatus = (typeof ANALYSIS_STATUSES)[number];

/**
 * Allowed status moves. A lead never goes back to "New", and a closed lead
 * can only be reopened as "Contacted" so the pipeline history stays meaningful.
 */
export const STATUS_TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  New: ["Contacted", "Qualified", "Closed"],
  Contacted: ["Qualified", "Closed"],
  Qualified: ["Contacted", "Closed"],
  Closed: ["Contacted"],
};

export function canTransition(from: LeadStatus, to: LeadStatus): boolean {
  return from === to || STATUS_TRANSITIONS[from].includes(to);
}

/** Fields whose change makes the previous AI analysis stale */
export const ANALYSIS_INPUT_FIELDS = ["email", "phone", "company", "message"] as const;
