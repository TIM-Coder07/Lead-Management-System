import { z } from "zod";
import { LEAD_CATEGORIES, LEAD_STATUSES } from "./lead.constants";

// Empty strings from forms become undefined, so "" is never stored
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .transform((v) => v || undefined)
    .optional();

const phone = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\+?[0-9\s\-().]{7,20}$/.test(v), "Enter a valid phone number")
  .transform((v) => v || undefined)
  .optional();

const leadFields = {
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  phone,
  company: optionalText(160),
  message: optionalText(5000),
};

export const createLeadSchema = z.object(leadFields).strict();

export const updateLeadSchema = z
  .object({
    ...leadFields,
    status: z.enum(LEAD_STATUSES),
    // Allows clearing an optional field from the edit form
    phone: phone.nullable(),
    company: optionalText(160).nullable(),
    message: optionalText(5000).nullable(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field to update");

/** Public website form. `website` is a honeypot: humans never see it, bots fill it. */
export const publicLeadSchema = z.object({
  ...leadFields,
  message: z.string().trim().min(10, "Tell us a little more (at least 10 characters)").max(5000),
  website: z.string().optional(),
});

export const listLeadsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(LEAD_STATUSES).optional(),
  category: z.enum(LEAD_CATEGORIES).optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(["newest", "oldest", "score"]).default("newest"),
});

export const leadIdParamSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid lead id"),
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
export type PublicLeadInput = z.infer<typeof publicLeadSchema>;
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;
