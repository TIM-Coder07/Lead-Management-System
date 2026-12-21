import mongoose from "mongoose";
import { logger } from "./logger";

// Unknown fields in a filter are dropped instead of being sent to MongoDB.
// NoSQL injection ({ "$gt": "" } in a body) is blocked earlier: every input passes a Zod
// schema that only accepts plain strings/numbers, so an operator object never reaches a query.
mongoose.set("strictQuery", true);

export async function connectDatabase(uri: string): Promise<void> {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  logger.info({ db: mongoose.connection.name }, "MongoDB connected");
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}
