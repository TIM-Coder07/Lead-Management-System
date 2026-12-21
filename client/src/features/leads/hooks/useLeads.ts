import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { leadsApi, type LeadUpdate } from "../api/leads.api";
import { isAnalysing, type LeadInput, type LeadListParams } from "../types";

export const leadKeys = {
  all: ["leads"] as const,
  list: (params: LeadListParams) => ["leads", "list", params] as const,
  stats: ["leads", "stats"] as const,
  detail: (id: string) => ["leads", "detail", id] as const,
};

/** Polls every 2s while any lead on the page is still being analysed */
export function useLeadList(params: LeadListParams) {
  return useQuery({
    queryKey: leadKeys.list(params),
    queryFn: () => leadsApi.list(params),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.items.some(isAnalysing) ? 2000 : false),
  });
}

export function useLeadStats() {
  return useQuery({ queryKey: leadKeys.stats, queryFn: leadsApi.stats });
}

export function useLead(id: string) {
  return useQuery({
    queryKey: leadKeys.detail(id),
    queryFn: () => leadsApi.get(id),
    refetchInterval: (query) => (isAnalysing(query.state.data) ? 2000 : false),
  });
}

export function useCreateLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LeadInput) => leadsApi.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadKeys.all }),
  });
}

export function useUpdateLead(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LeadUpdate) => leadsApi.update(id, input),
    onSuccess: (lead) => {
      qc.setQueryData(leadKeys.detail(id), lead);
      qc.invalidateQueries({ queryKey: ["leads", "list"] });
      qc.invalidateQueries({ queryKey: leadKeys.stats });
    },
  });
}

export function useDeleteLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => leadsApi.remove(id),
    onSuccess: (_data, id) => {
      qc.removeQueries({ queryKey: leadKeys.detail(id) });
      qc.invalidateQueries({ queryKey: leadKeys.all });
    },
  });
}

export function useReanalyzeLead(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => leadsApi.reanalyze(id),
    onSuccess: (lead) => qc.setQueryData(leadKeys.detail(id), lead),
  });
}
