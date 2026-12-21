import { Link, useNavigate } from "react-router";
import { LeadForm, type LeadFormValues } from "../components/LeadForm";
import { useCreateLead } from "../hooks/useLeads";

export function LeadCreatePage() {
  const navigate = useNavigate();
  const create = useCreateLead();

  const onSubmit = async (values: LeadFormValues) => {
    const lead = await create.mutateAsync(values);
    navigate(`/leads/${lead.id}`);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link to="/leads" className="text-sm text-indigo-600 hover:underline">
          &larr; Back to leads
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Add lead</h1>
        <p className="text-sm text-slate-500">The lead is scored by AI automatically after saving.</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <LeadForm submitLabel="Save lead" onSubmit={onSubmit} onCancel={() => navigate("/leads")} />
      </div>
    </div>
  );
}
