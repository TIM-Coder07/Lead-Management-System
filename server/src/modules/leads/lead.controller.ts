import type { Request, Response } from "express";
import type { ListLeadsQuery } from "./lead.schema";
import * as leadService from "./lead.service";

export async function list(req: Request, res: Response) {
  res.json(await leadService.listLeads(req.validatedQuery as ListLeadsQuery));
}

export async function stats(_req: Request, res: Response) {
  res.json(await leadService.getStats());
}

export async function getOne(req: Request, res: Response) {
  res.json({ lead: await leadService.getLead(req.params.id as string) });
}

export async function create(req: Request, res: Response) {
  const lead = await leadService.createLead(req.body, "manual", req.user);
  res.status(201).location(`/api/leads/${lead.id}`).json({ lead });
}

export async function update(req: Request, res: Response) {
  res.json({ lead: await leadService.updateLead(req.params.id as string, req.body, req.user) });
}

export async function remove(req: Request, res: Response) {
  await leadService.deleteLead(req.params.id as string);
  res.status(204).end();
}

export async function reanalyze(req: Request, res: Response) {
  const lead = await leadService.reanalyzeLead(req.params.id as string);
  res.status(202).json({ lead });
}

export async function submitPublic(req: Request, res: Response) {
  await leadService.submitPublicLead(req.body);
  // Same answer whether the lead was saved or caught as spam
  res.status(201).json({ message: "Thanks! Our team will get back to you soon." });
}
