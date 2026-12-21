import { Schema, model, type HydratedDocument, type InferSchemaType, Types } from "mongoose";
import { ANALYSIS_STATUSES, LEAD_CATEGORIES, LEAD_SOURCES, LEAD_STATUSES } from "./lead.constants";

const analysisResultFields = {
  category: { type: String, enum: LEAD_CATEGORIES },
  score: { type: Number, min: 0, max: 100 },
  summary: String,
  nextAction: String,
  signals: { type: [String], default: undefined },
  provider: { type: String, enum: ["gemini", "rules"] },
  model: String,
  /** Set when the rule based scorer was used because Gemini was unavailable */
  fallbackReason: String,
  analyzedAt: Date,
};

const analysisSchema = new Schema(
  {
    status: { type: String, enum: ANALYSIS_STATUSES, default: "pending" },
    ...analysisResultFields,
    error: String,
    attempts: { type: Number, default: 0 },
    requestedAt: Date,
  },
  { _id: false },
);

const analysisHistorySchema = new Schema(analysisResultFields, { _id: false });

const statusChangeSchema = new Schema(
  {
    from: { type: String, enum: LEAD_STATUSES },
    to: { type: String, enum: LEAD_STATUSES, required: true },
    changedBy: String,
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const notificationSchema = new Schema(
  {
    status: { type: String, enum: ["sent", "failed", "skipped"] },
    at: Date,
    error: String,
  },
  { _id: false },
);

const leadSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 32 },
    company: { type: String, trim: true, maxlength: 160 },
    message: { type: String, trim: true, maxlength: 5000 },
    source: { type: String, enum: LEAD_SOURCES, default: "manual" },
    status: { type: String, enum: LEAD_STATUSES, default: "New" },

    /** Latest AI result, kept on the lead so the list can filter and sort by it */
    analysis: { type: analysisSchema, default: () => ({ status: "pending" }) },
    /** Previous completed analyses (newest first, capped at 10) for auditing */
    analysisHistory: { type: [analysisHistorySchema], default: [] },

    statusHistory: { type: [statusChangeSchema], default: [] },
    telegramNotification: { type: notificationSchema, default: undefined },

    /** Earlier open lead with the same email, flagged instead of rejected */
    duplicateOf: { type: Schema.Types.ObjectId, ref: "Lead" },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = String(ret._id);
        delete ret._id;
        return ret;
      },
    },
  },
);

leadSchema.index({ createdAt: -1 });
leadSchema.index({ status: 1, createdAt: -1 });
leadSchema.index({ "analysis.category": 1, "analysis.score": -1 });
leadSchema.index({ "analysis.status": 1 });
leadSchema.index({ email: 1 });

export type Lead = InferSchemaType<typeof leadSchema> & { _id: Types.ObjectId };
export type LeadDocument = HydratedDocument<Lead>;

export const LeadModel = model("Lead", leadSchema);
