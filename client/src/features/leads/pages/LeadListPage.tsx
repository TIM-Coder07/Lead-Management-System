import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "../../../shared/ui/Button";
import { ErrorBanner } from "../../../shared/ui/Field";
import { cn, inputClass } from "../../../shared/utils";
import { LeadTable } from "../components/LeadTable";
import { useLeadList, useLeadStats } from "../hooks/useLeads";
import { LEAD_CATEGORIES, LEAD_STATUSES, type LeadCategory, type LeadListParams, type LeadStatus } from "../types";

const PAGE_SIZE = 20;

export function LeadListPage() {
  // Filters live in the URL so a filtered view can be refreshed or shared
  const [searchParams, setSearchParams] = useSearchParams();
  const params: LeadListParams = {
    page: Number(searchParams.get("page") ?? 1) || 1,
    limit: PAGE_SIZE,
    status: (searchParams.get("status") as LeadStatus) || undefined,
    category: (searchParams.get("category") as LeadCategory) || undefined,
    q: searchParams.get("q") || undefined,
    sort: (searchParams.get("sort") as LeadListParams["sort"]) || "newest",
  };

  const [search, setSearch] = useState(params.q ?? "");
  const list = useLeadList(params);
  const stats = useLeadStats();

  const setParam = (key: string, value?: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setSearchParams(next);
  };

  // Debounce the search box so we do not hit the API on every key press
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.q ?? "") !== search.trim()) setParam("q", search.trim() || undefined);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-slate-900">Leads</h1>
        <Link to="/leads/new">
          <Button>Add lead</Button>
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Total" value={stats.data?.total} />
        {LEAD_CATEGORIES.map((c) => (
          <StatCard
            key={c}
            label={c}
            value={stats.data?.byCategory[c] ?? 0}
            active={params.category === c}
            onClick={() => setParam("category", params.category === c ? undefined : c)}
          />
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          className={cn(inputClass, "max-w-xs")}
          placeholder="Search name, email, company"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className={cn(inputClass, "w-40")} value={params.status ?? ""} onChange={(e) => setParam("status", e.target.value)}>
          <option value="">All statuses</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select className={cn(inputClass, "w-40")} value={params.category ?? ""} onChange={(e) => setParam("category", e.target.value)}>
          <option value="">All ratings</option>
          {LEAD_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select className={cn(inputClass, "w-44")} value={params.sort} onChange={(e) => setParam("sort", e.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="score">Highest AI score</option>
        </select>
      </div>

      <ErrorBanner message={list.error?.message} />

      {list.isLoading ? (
        <p className="text-sm text-slate-500">Loading leads...</p>
      ) : (
        list.data && (
          <>
            <LeadTable leads={list.data.items} />
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>
                {list.data.total} lead{list.data.total === 1 ? "" : "s"}
              </span>
              <div className="flex items-center gap-2">
                <Button variant="secondary" disabled={params.page <= 1} onClick={() => setParam("page", String(params.page - 1))}>
                  Previous
                </Button>
                <span>
                  Page {list.data.page} of {list.data.totalPages}
                </span>
                <Button
                  variant="secondary"
                  disabled={params.page >= list.data.totalPages}
                  onClick={() => setParam("page", String(params.page + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}

function StatCard({ label, value, active, onClick }: { label: string; value?: number; active?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        "rounded-xl border bg-white p-4 text-left shadow-sm transition",
        active ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200",
        onClick && "hover:border-indigo-300",
      )}
    >
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-slate-900">{value ?? "-"}</div>
    </button>
  );
}
