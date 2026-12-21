# Architecture

## Request flow

1. **Route** declares the URL, the middlewares (auth, rate limit) and the Zod schema.
2. **validate** middleware parses body, query and params. Invalid input never reaches the controller (400 with one message per field).
3. **Controller** is thin: reads the request, calls one service function, shapes the HTTP response.
4. **Service** holds the business rules.
5. **Repository** is the only layer that talks to MongoDB.
6. Errors are thrown as `AppError` (safe to show) and turned into JSON by one central **error handler**. Anything unexpected becomes a generic 500 and is logged.

## Lead lifecycle

```
POST /api/leads or POST /api/public/leads
        │
        ▼
 lead.service.createLead
   - find open lead with same email → set duplicateOf
   - save lead (status New, analysis.status pending, statusHistory[0])
   - analysisQueue.enqueue(id)
        │                                      API responds 201 immediately
        ▼
 AnalysisQueue (concurrency N, one job per lead at a time)
        │
        ▼
 analysis.service.processLead
   1. claimAnalysis: atomic pending → processing (prevents double work)
   2. toAnalysisInput: minimised data, no name/email/phone
   3. Gemini with retry (timeout, 429, 5xx, bad JSON are retried)
        └─ on final failure or no key → RulesProvider + fallbackReason
   4. completeAnalysis: saved only if requestedAt still matches
        (lead edited meanwhile → stale result discarded, newer run queued)
      latest result on lead.analysis, copy pushed to analysisHistory (max 10)
   5. category Hot and not alerted yet → Telegram notifier → store sent/failed/skipped
```

On startup `recoverUnfinishedAnalyses` resets `processing` back to `pending` and re-queues everything unfinished, so a crash or deploy never leaves a lead stuck.

## Data model (MongoDB, `leads` collection)

```ts
{
  _id, name, email (lowercased), phone?, company?, message?,
  source: "manual" | "web_form",
  status: "New" | "Contacted" | "Qualified" | "Closed",
  analysis: {
    status: "pending" | "processing" | "completed" | "failed",
    category?: "Hot" | "Warm" | "Cold", score?: 0-100,
    summary?, nextAction?, signals?: string[],
    provider?: "gemini" | "rules", model?, fallbackReason?,
    error?, attempts, requestedAt, analyzedAt
  },
  analysisHistory: [ ...previous completed results, newest first, max 10 ],
  statusHistory: [ { from?, to, changedBy, changedAt } ],
  telegramNotification?: { status: "sent" | "failed" | "skipped", at, error? },
  duplicateOf?: ObjectId,
  createdAt, updatedAt
}
```

Indexes: `createdAt`, `status + createdAt`, `analysis.category + analysis.score`, `analysis.status` (job recovery), `email` (duplicate check).

Why embedded instead of separate collections: a lead and its analysis/history are always read together on the detail page, the history arrays are small and capped, and single-document updates are atomic in MongoDB without transactions.

## Status rules

| From | Allowed to |
| --- | --- |
| New | Contacted, Qualified, Closed |
| Contacted | Qualified, Closed |
| Qualified | Contacted, Closed |
| Closed | Contacted (reopen) |

An invalid move returns `422` with the allowed list. The UI only offers allowed moves.

## Re-analysis triggers

* Lead created (dashboard or public form)
* `email`, `phone`, `company` or `message` changed (name or status changes do not affect intent)
* Manual **Re-analyze** (409 if one is already running, rate limited 10/min)

## Error classification for integrations

`IntegrationError { service, status, code, retryable, retryAfterMs }` is the common error type for Gemini and Telegram. The generic `retry()` helper only retries when `retryable` is true and honours `retryAfterMs` when the service asked for a specific wait.

| Situation | Gemini | Telegram | Retried |
| --- | --- | --- | --- |
| Timeout / network | TIMEOUT / NETWORK | TIMEOUT / NETWORK | yes |
| Rate limited | 429 RATE_LIMITED | 429 + retry_after | yes |
| Server error | 5xx UPSTREAM | 5xx UPSTREAM | yes |
| Invalid output | INVALID_OUTPUT | n/a | yes |
| Bad credentials | 401/403 AUTH | 401/404 AUTH | no |
| Bad config / request | 404 CONFIG, 400 | 400 BAD_REQUEST, 403 FORBIDDEN | no |
