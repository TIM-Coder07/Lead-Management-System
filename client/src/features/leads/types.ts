export const LEAD_STATUSES = ["New", "Contacted", "Qualified", "Closed"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_CATEGORIES = ["Hot", "Warm", "Cold"] as const;
export type LeadCategory = (typeof LEAD_CATEGORIES)[number];

/** Mirrors the server rule so the UI only offers valid moves */
export const STATUS_TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  New: ["Contacted", "Qualified", "Closed"],
  Contacted: ["Qualified", "Closed"],
  Qualified: ["Contacted", "Closed"],
  Closed: ["Contacted"],
};

export type AnalysisResult = {
  category?: LeadCategory;
  score?: number;
  summary?: string;
  nextAction?: string;
  signals?: string[];
  provider?: "gemini" | "rules";
  model?: string;
  fallbackReason?: string;
  analyzedAt?: string;
};

export type Analysis = AnalysisResult & {
  status: "pending" | "processing" | "completed" | "failed";
  error?: string;
  attempts?: number;
};

export type Lead = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  message?: string;
  source: "manual" | "web_form";
  status: LeadStatus;
  analysis: Analysis;
  analysisHistory?: AnalysisResult[];
  statusHistory?: { from?: LeadStatus; to: LeadStatus; changedBy?: string; changedAt: string }[];
  telegramNotification?: { status: "sent" | "failed" | "skipped"; at: string; error?: string };
  duplicateOf?: string;
  createdAt: string;
  updatedAt: string;
};

export type LeadInput = {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  message?: string;
};

export type LeadListParams = {
  page: number;
  limit: number;
  status?: LeadStatus;
  category?: LeadCategory;
  q?: string;
  sort?: "newest" | "oldest" | "score";
};

export type LeadListResponse = { items: Lead[]; page: number; limit: number; total: number; totalPages: number };

export type LeadStats = {
  total: number;
  byStatus: Partial<Record<LeadStatus, number>>;
  byCategory: Partial<Record<LeadCategory | "Unscored", number>>;
};

export const isAnalysing = (lead?: Lead) =>
  lead?.analysis?.status === "pending" || lead?.analysis?.status === "processing";
