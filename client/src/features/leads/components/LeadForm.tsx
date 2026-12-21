import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "../../../shared/apiClient";
import { Button } from "../../../shared/ui/Button";
import { ErrorBanner, Field } from "../../../shared/ui/Field";
import { inputClass } from "../../../shared/utils";
import type { LeadInput } from "../types";

// Same rules as the server, so most mistakes are caught before a request is sent.
// The server still validates everything: client checks are only for user experience.
export const leadFormSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().trim().pipe(z.email("Enter a valid email")),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\+?[0-9\s\-().]{7,20}$/.test(v), "Enter a valid phone number"),
  company: z.string().trim().max(160),
  message: z.string().trim().max(5000),
});

export type LeadFormValues = z.infer<typeof leadFormSchema>;

const empty: LeadFormValues = { name: "", email: "", phone: "", company: "", message: "" };

type Props = {
  defaultValues?: Partial<LeadInput>;
  submitLabel: string;
  onSubmit: (values: LeadFormValues) => Promise<unknown>;
  onCancel?: () => void;
};

export function LeadForm({ defaultValues, submitLabel, onSubmit, onCancel }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LeadFormValues>({
    resolver: zodResolver(leadFormSchema),
    defaultValues: { ...empty, ...stripUndefined(defaultValues) },
  });

  const submit = async (values: LeadFormValues) => {
    try {
      await onSubmit(values);
    } catch (err) {
      if (err instanceof ApiError) {
        // Show server side validation messages next to the right input
        const fieldErrors = err.fieldErrors;
        Object.entries(fieldErrors).forEach(([field, message]) =>
          setError(field as keyof LeadFormValues, { message }),
        );
        if (!Object.keys(fieldErrors).length) setError("root", { message: err.message });
      } else {
        setError("root", { message: "Something went wrong" });
      }
    }
  };

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <ErrorBanner message={errors.root?.message} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" required error={errors.name?.message}>
          <input className={inputClass} {...register("name")} />
        </Field>
        <Field label="Email" required error={errors.email?.message}>
          <input type="email" className={inputClass} {...register("email")} />
        </Field>
        <Field label="Phone" error={errors.phone?.message}>
          <input type="tel" className={inputClass} placeholder="+880 1XXX-XXXXXX" {...register("phone")} />
        </Field>
        <Field label="Company" error={errors.company?.message}>
          <input className={inputClass} {...register("company")} />
        </Field>
      </div>

      <Field label="Message" error={errors.message?.message} hint="What the lead asked for. The AI uses this to score the lead.">
        <textarea rows={5} className={inputClass} {...register("message")} />
      </Field>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function stripUndefined(values?: Partial<LeadInput>) {
  return Object.fromEntries(Object.entries(values ?? {}).filter(([, v]) => v != null)) as Partial<LeadFormValues>;
}
