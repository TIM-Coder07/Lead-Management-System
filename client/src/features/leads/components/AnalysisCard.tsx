import { useState } from "react";
import { Badge } from "../../../shared/ui/Badge";
import { Button } from "../../../shared/ui/Button";
import { formatDate } from "../../../shared/utils";
import type { Lead } from "../types";

type Props = { lead: Lead; onReanalyze: () => void; reanalyzing: boolean; error?: string };

export function AnalysisCard({ lead, onReanalyze, reanalyzing, error }: Props) {
  const [showJson, setShowJson] = useState(false);
  const a = lead.analysis;
  const busy = a.status === "pending" || a.status === "processing";

  // The structured result exactly as the AI pipeline produced it
  const json = {
    category: a.category,
    score: a.score,
    summary: a.summary,
    nextAction: a.nextAction,
    signals: a.signals,
    provider: a.provider,
    model: a.model,
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-900">AI analysis</h2>
        <Button variant="secondary" onClick={onReanalyze} loading={reanalyzing} disabled={busy}>
          Re-analyze
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {busy && (
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
          Analysing this lead...
        </div>
      )}

      {a.status === "failed" && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">Analysis failed: {a.error}. Try Re-analyze.</p>
      )}

      {a.status === "completed" && a.category && (
        <>
          <div className="flex items-center gap-4">
            <Badge value={a.category} className="px-4 py-1 text-base" />
            <div className="flex-1">
              <div className="mb-1 flex justify-between text-xs text-slate-500">
                <span>Intent score</span>
                <span className="font-medium text-slate-700">{a.score}/100</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100">
                <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${a.score ?? 0}%` }} />
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Summary</h3>
            <p className="mt-1 text-sm text-slate-800">{a.summary}</p>
          </div>

          <div className="rounded-md border border-indigo-100 bg-indigo-50 p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Recommended next action</h3>
            <p className="mt-1 text-sm text-indigo-900">{a.nextAction}</p>
          </div>

          {!!a.signals?.length && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Signals</h3>
              <ul className="mt-1 flex flex-wrap gap-2">
                {a.signals.map((s) => (
                  <li key={s} className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-xs text-slate-500">
            By <strong>{a.provider === "gemini" ? `Gemini (${a.model})` : "rule based fallback"}</strong> on{" "}
            {formatDate(a.analyzedAt)}
            {a.fallbackReason && <span className="block text-amber-700">Fallback reason: {a.fallbackReason}</span>}
          </p>

          <button type="button" onClick={() => setShowJson((v) => !v)} className="text-xs text-indigo-600 hover:underline">
            {showJson ? "Hide" : "Show"} structured JSON
          </button>
          {showJson && (
            <pre className="overflow-x-auto rounded-md bg-slate-900 p-3 text-xs text-slate-100">
              {JSON.stringify(json, null, 2)}
            </pre>
          )}
        </>
      )}

      {lead.telegramNotification && (
        <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">
          Telegram alert: <strong>{lead.telegramNotification.status}</strong>
          {lead.telegramNotification.error && ` (${lead.telegramNotification.error})`}
        </p>
      )}
    </section>
  );
}
