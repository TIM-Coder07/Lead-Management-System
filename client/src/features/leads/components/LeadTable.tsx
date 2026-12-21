import { Link } from "react-router";
import { Badge } from "../../../shared/ui/Badge";
import { timeAgo } from "../../../shared/utils";
import type { Lead } from "../types";

export function LeadTable({ leads }: { leads: Lead[] }) {
  if (!leads.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
        No leads match these filters.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3">Lead</th>
            <th className="px-4 py-3">Company</th>
            <th className="px-4 py-3">AI rating</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Source</th>
            <th className="px-4 py-3">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {leads.map((lead) => (
            <tr key={lead.id} className="hover:bg-slate-50">
              <td className="px-4 py-3">
                <Link to={`/leads/${lead.id}`} className="font-medium text-indigo-700 hover:underline">
                  {lead.name}
                </Link>
                <div className="text-xs text-slate-500">{lead.email}</div>
                {lead.duplicateOf && <div className="text-xs text-amber-700">Possible duplicate</div>}
              </td>
              <td className="px-4 py-3 text-slate-700">{lead.company || "-"}</td>
              <td className="px-4 py-3">
                {lead.analysis.status === "completed" && lead.analysis.category ? (
                  <div className="flex items-center gap-2">
                    <Badge value={lead.analysis.category} />
                    <span className="text-xs text-slate-500">{lead.analysis.score}</span>
                  </div>
                ) : (
                  <Badge value={lead.analysis.status === "failed" ? "failed" : "analysing..."} />
                )}
              </td>
              <td className="px-4 py-3">
                <Badge value={lead.status} />
              </td>
              <td className="px-4 py-3 text-xs text-slate-500">{lead.source === "web_form" ? "Website" : "Manual"}</td>
              <td className="px-4 py-3 text-xs text-slate-500">{timeAgo(lead.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
