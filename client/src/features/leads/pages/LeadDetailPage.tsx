import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Badge } from "../../../shared/ui/Badge";
import { Button } from "../../../shared/ui/Button";
import { ErrorBanner } from "../../../shared/ui/Field";
import { cn, formatDate, inputClass } from "../../../shared/utils";
import { AnalysisCard } from "../components/AnalysisCard";
import { LeadForm, type LeadFormValues } from "../components/LeadForm";
import { useDeleteLead, useLead, useReanalyzeLead, useUpdateLead } from "../hooks/useLeads";
import { STATUS_TRANSITIONS, type LeadStatus } from "../types";

export function LeadDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);

  const { data: lead, isLoading, error } = useLead(id);
  const update = useUpdateLead(id);
  const remove = useDeleteLead();
  const reanalyze = useReanalyzeLead(id);

  if (isLoading) return <p className="text-sm text-slate-500">Loading lead...</p>;
  if (error || !lead) {
    return (
      <div className="space-y-4">
        <ErrorBanner message={error?.message ?? "Lead not found"} />
        <Link to="/leads" className="text-sm text-indigo-600 hover:underline">
          &larr; Back to leads
        </Link>
      </div>
    );
  }

  const onSave = async (values: LeadFormValues) => {
    await update.mutateAsync(values);
    setEditing(false);
  };

  const onDelete = () => {
    if (!window.confirm(`Delete ${lead.name}? This cannot be undone.`)) return;
    remove.mutate(lead.id, { onSuccess: () => navigate("/leads", { replace: true }) });
  };

  const nextStatuses = STATUS_TRANSITIONS[lead.status];

  return (
    <div className="space-y-6">
      <div>
        <Link to="/leads" className="text-sm text-indigo-600 hover:underline">
          &larr; Back to leads
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold text-slate-900">{lead.name}</h1>
            <Badge value={lead.status} />
          </div>
          <div className="flex gap-2">
            {!editing && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            <Button variant="danger" onClick={onDelete} loading={remove.isPending}>
              Delete
            </Button>
          </div>
        </div>
      </div>

      <ErrorBanner message={update.error?.message ?? remove.error?.message} />

      {lead.duplicateOf && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          An open lead with this email already exists.{" "}
          <Link to={`/leads/${lead.duplicateOf}`} className="font-medium underline">
            View the earlier lead
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            {editing ? (
              <LeadForm
                submitLabel="Save changes"
                defaultValues={lead}
                onSubmit={onSave}
                onCancel={() => setEditing(false)}
              />
            ) : (
              <dl className="grid gap-4 sm:grid-cols-2">
                <Detail label="Email" value={<a href={`mailto:${lead.email}`} className="text-indigo-700 hover:underline">{lead.email}</a>} />
                <Detail label="Phone" value={lead.phone ? <a href={`tel:${lead.phone}`} className="text-indigo-700 hover:underline">{lead.phone}</a> : "-"} />
                <Detail label="Company" value={lead.company || "-"} />
                <Detail label="Source" value={lead.source === "web_form" ? "Website form" : "Added manually"} />
                <Detail label="Created" value={formatDate(lead.createdAt)} />
                <Detail label="Updated" value={formatDate(lead.updatedAt)} />
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Message</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{lead.message || "-"}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-semibold text-slate-900">Status</h2>
            <div className="flex items-center gap-3">
              <select
                className={cn(inputClass, "max-w-xs")}
                value=""
                disabled={update.isPending}
                onChange={(e) => e.target.value && update.mutate({ status: e.target.value as LeadStatus })}
              >
                <option value="">Move to...</option>
                {nextStatuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <span className="text-xs text-slate-500">Allowed from {lead.status}: {nextStatuses.join(", ")}</span>
            </div>

            <ol className="space-y-2 border-l border-slate-200 pl-4">
              {[...(lead.statusHistory ?? [])].reverse().map((h, i) => (
                <li key={i} className="text-sm text-slate-600">
                  <span className="font-medium text-slate-800">{h.from ? `${h.from} → ${h.to}` : `Created as ${h.to}`}</span>
                  <span className="text-xs text-slate-500"> · {formatDate(h.changedAt)} · {h.changedBy ?? "system"}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="lg:col-span-2">
          <AnalysisCard
            lead={lead}
            onReanalyze={() => reanalyze.mutate()}
            reanalyzing={reanalyze.isPending}
            error={reanalyze.error?.message}
          />
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm text-slate-800">{value}</dd>
    </div>
  );
}
