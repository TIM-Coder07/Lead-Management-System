import { cn } from "../utils";

const tones: Record<string, string> = {
  Hot: "bg-red-100 text-red-700 ring-red-200",
  Warm: "bg-amber-100 text-amber-800 ring-amber-200",
  Cold: "bg-sky-100 text-sky-700 ring-sky-200",
  New: "bg-indigo-100 text-indigo-700 ring-indigo-200",
  Contacted: "bg-violet-100 text-violet-700 ring-violet-200",
  Qualified: "bg-emerald-100 text-emerald-700 ring-emerald-200",
  Closed: "bg-slate-200 text-slate-700 ring-slate-300",
  pending: "bg-slate-100 text-slate-600 ring-slate-200",
  processing: "bg-slate-100 text-slate-600 ring-slate-200",
  failed: "bg-red-50 text-red-600 ring-red-200",
};

export function Badge({ value, className }: { value: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
        tones[value] ?? "bg-slate-100 text-slate-700 ring-slate-200",
        className,
      )}
    >
      {value}
    </span>
  );
}
