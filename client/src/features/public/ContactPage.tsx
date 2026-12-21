import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "../../shared/apiClient";
import { Button } from "../../shared/ui/Button";
import { ErrorBanner, Field } from "../../shared/ui/Field";
import { inputClass } from "../../shared/utils";
import { leadsApi } from "../leads/api/leads.api";
import { leadFormSchema } from "../leads/components/LeadForm";

const schema = leadFormSchema.extend({
  message: z.string().trim().min(10, "Tell us a little more (at least 10 characters)").max(5000),
  website: z.string().optional(), // honeypot, hidden from humans
});
type Values = z.infer<typeof schema>;

/**
 * Example public "Contact us" form, as it would sit on a company website.
 * Submissions arrive as leads with source "web_form" and are scored automatically.
 */
export function ContactPage() {
  const submit = useMutation({ mutationFn: leadsApi.submitPublic });
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = (values: Values) =>
    submit.mutate(values, {
      onSuccess: () => reset(),
      onError: (err) => {
        if (err instanceof ApiError) {
          Object.entries(err.fieldErrors).forEach(([f, message]) => setError(f as keyof Values, { message }));
        }
      },
    });

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg space-y-6 rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Contact our sales team</h1>
          <p className="text-sm text-slate-500">Tell us what you need and we will get back to you.</p>
        </div>

        {submit.isSuccess ? (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            {submit.data.message}
            <button className="mt-2 block text-emerald-700 underline" onClick={() => submit.reset()}>
              Send another message
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <ErrorBanner message={submit.error && !(submit.error instanceof ApiError && submit.error.status === 400) ? submit.error.message : undefined} />
            <Field label="Name" required error={errors.name?.message}>
              <input className={inputClass} {...register("name")} />
            </Field>
            <Field label="Work email" required error={errors.email?.message}>
              <input type="email" className={inputClass} {...register("email")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone" error={errors.phone?.message}>
                <input type="tel" className={inputClass} {...register("phone")} />
              </Field>
              <Field label="Company" error={errors.company?.message}>
                <input className={inputClass} {...register("company")} />
              </Field>
            </div>
            <Field label="How can we help?" required error={errors.message?.message}>
              <textarea rows={5} className={inputClass} {...register("message")} />
            </Field>

            {/* Honeypot: off screen and skipped by keyboard and screen readers */}
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="absolute -left-[9999px] h-0 w-0 opacity-0"
              {...register("website")}
            />

            <Button type="submit" className="w-full" loading={submit.isPending}>
              Send message
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
