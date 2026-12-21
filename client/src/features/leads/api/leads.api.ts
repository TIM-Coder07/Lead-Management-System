import { api } from "../../../shared/apiClient";
import type { Lead, LeadInput, LeadListParams, LeadListResponse, LeadStats, LeadStatus } from "../types";

function toQuery(params: LeadListParams) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") search.set(key, String(value));
  });
  return search.toString();
}

export type LeadUpdate = Partial<{ [K in keyof LeadInput]: LeadInput[K] | null }> & { status?: LeadStatus };

export const leadsApi = {
  list: (params: LeadListParams) => api<LeadListResponse>(`/leads?${toQuery(params)}`),
  stats: () => api<LeadStats>("/leads/stats"),
  get: (id: string) => api<{ lead: Lead }>(`/leads/${id}`).then((r) => r.lead),
  create: (body: LeadInput) => api<{ lead: Lead }>("/leads", { method: "POST", body }).then((r) => r.lead),
  update: (id: string, body: LeadUpdate) =>
    api<{ lead: Lead }>(`/leads/${id}`, { method: "PATCH", body }).then((r) => r.lead),
  remove: (id: string) => api<void>(`/leads/${id}`, { method: "DELETE" }),
  reanalyze: (id: string) => api<{ lead: Lead }>(`/leads/${id}/analyze`, { method: "POST" }).then((r) => r.lead),
  submitPublic: (body: LeadInput & { website?: string }) =>
    api<{ message: string }>("/public/leads", { method: "POST", body }),
};
