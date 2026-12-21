# AI-Powered Lead Management System

A small CRM for sales teams. Leads come in from a dashboard or a public website form, an AI model scores each one as **Hot, Warm or Cold** with a summary and a recommended next action, and Hot leads trigger an instant **Telegram** alert to the sales group.

**Stack:** Node.js + Express 5 + TypeScript, MongoDB (Mongoose), Google Gemini, Telegram Bot API, React 19 + Vite + TanStack Query + Tailwind CSS.

---

## Features

| Area | What it does |
| --- | --- |
| Lead management | Create, view, edit, delete leads (name, email, phone, company, message). Search, filter by status or AI rating, sort by score, paginate. |
| Status workflow | New → Contacted → Qualified → Closed with enforced transitions (no going back to New, Closed can only reopen as Contacted) and a full status history with who changed it. |
| AI scoring | Gemini returns structured JSON: `category`, `score`, `summary`, `nextAction`, `signals`. Validated with Zod before it is saved. Runs in the background so the API answers instantly. |
| Fallback | If Gemini is not configured, rate limited or down after retries, a rule based scorer still rates the lead and the UI shows why the fallback was used. |
| Third party integration | Telegram Bot API: Hot leads post an alert to a sales chat, with retries, `retry_after` handling, timeouts and HTML escaping. |
| Public capture form | `/contact` page that any website could embed. Rate limited, honeypot spam trap, no login. |
| Duplicates | A new lead with the same email as an open lead is saved and flagged as a possible duplicate (linked), never silently dropped. |
| Security | httpOnly JWT cookie, bcrypt hashed admin password, Zod validation on every input, rate limiting, Helmet, CORS allow list, PII redacted from logs, AI only sees the minimum data. |

---

## Quick start (local)

**Requirements:** Node.js 20+, MongoDB (local Docker, local install, or a free MongoDB Atlas cluster).

### 1. Database

```bash
docker compose up -d        # starts MongoDB on localhost:27017
```
Or use a MongoDB Atlas connection string instead.

### 2. API

```bash
cd server
npm install
cp .env.example .env
```

Fill in `server/.env`:

```bash
# a long random secret
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # → JWT_SECRET

# hash for the admin password you want to log in with
npm run hash-password -- "ChooseAStrongPassword"                          # → ADMIN_PASSWORD_HASH
```

Set `ADMIN_EMAIL`, and optionally `GEMINI_API_KEY` and the Telegram values (see below). Then:

```bash
npm run dev            # http://localhost:5000/api/health
```

### 3. Web app

```bash
cd client
npm install
cp .env.example .env
npm run dev            # http://localhost:5173
```

Sign in with `ADMIN_EMAIL` and the password you hashed. The public form is at http://localhost:5173/contact.

### 4. Tests

```bash
cd server
npm test               # unit + API integration tests (in-memory MongoDB, downloaded on first run)
npm run typecheck
```

The tests need no API keys: Gemini and Telegram are mocked in unit tests, and integration tests run through the rule based fallback.

---

## Environment variables

### `server/.env`

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `MONGODB_URI` | yes | | MongoDB connection string |
| `JWT_SECRET` | yes | | At least 32 characters, signs session tokens |
| `ADMIN_EMAIL` | yes | | Login email |
| `ADMIN_PASSWORD_HASH` | yes | | bcrypt hash from `npm run hash-password` |
| `PORT` | no | `5000` | API port |
| `NODE_ENV` | no | `development` | `development`, `test` or `production` |
| `CLIENT_ORIGIN` | no | `http://localhost:5173` | CORS allow list, comma separated |
| `APP_BASE_URL` | no | `http://localhost:5173` | Used for the "Open lead" link in Telegram |
| `JWT_EXPIRES_IN` | no | `8h` | Session length |
| `COOKIE_SAMESITE` | no | `lax` | Set `none` when web and API are on different domains (HTTPS only) |
| `GEMINI_API_KEY` | no | | Google AI Studio key. Empty = rule based scoring only |
| `GEMINI_MODEL` | no | `gemini-3.8-flash` | Any Gemini model that supports structured output |
| `AI_TIMEOUT_MS` | no | `20000` | Max time per AI call |
| `ANALYSIS_CONCURRENCY` | no | `2` | Parallel AI jobs |
| `TELEGRAM_BOT_TOKEN` | no | | From @BotFather. Empty = alerts skipped |
| `TELEGRAM_CHAT_ID` | no | | Group or user chat id that receives alerts |
| `TELEGRAM_TIMEOUT_MS` | no | `8000` | Max time per Telegram call |
| `LOG_LEVEL` | no | `info` | pino log level |

The server validates all of this at startup and refuses to boot with a clear message if something is missing or malformed.

### `client/.env`

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | `/api` | `/api` uses the Vite dev proxy. In production set the full API URL. |

### Getting the optional keys

* **Gemini:** create a free key at https://aistudio.google.com/apikey and set `GEMINI_API_KEY`.
* **Telegram:** message `@BotFather`, run `/newbot`, copy the token. Add the bot to your sales group, send any message in the group, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id` (group ids start with `-`).

---

## Architecture

```
client (React)                          server (Express, TypeScript)
┌──────────────────────┐   /api   ┌─────────────────────────────────────────────┐
│ Login, Leads list,   │ ───────▶ │ routes → validate (Zod) → controller        │
│ Lead detail, Add,    │  cookie  │            → service (business rules)       │
│ Public /contact form │ ◀─────── │            → repository (Mongoose) → MongoDB│
└──────────────────────┘   JSON   │                                             │
                                  │ service ──enqueue──▶ AnalysisQueue          │
                                  │                       │                     │
                                  │                       ▼                     │
                                  │   Gemini (retry) ──fail──▶ Rules fallback   │
                                  │                       │                     │
                                  │      save result + history (MongoDB)        │
                                  │                       │ if Hot, first time  │
                                  │                       ▼                     │
                                  │            Telegram Bot API alert           │
                                  └─────────────────────────────────────────────┘
```

```
server/src
├── app.ts / server.ts          Express setup / boot, graceful shutdown, job recovery
├── config/                     env validation (Zod), logger with PII redaction, database
├── middlewares/                auth (JWT), validate (Zod), rate limits, error handler
├── shared/                     AppError + IntegrationError, retry with backoff, timeouts
├── modules/
│   ├── auth/                   login / logout / me
│   ├── leads/                  model, schema, repository, service, controller, routes
│   └── analysis/               prompt, output schema, queue, service, providers/{gemini,rules}
└── integrations/telegram/      HTTP client + notifier
client/src
├── app/                        router, providers, layout + auth guard
├── shared/                     fetch client, UI primitives
└── features/{auth,leads,public}
```

More detail: [docs/architecture.md](docs/architecture.md) · API reference: [docs/api.md](docs/api.md)

### Key technical decisions

1. **Layered modules (routes → controller → service → repository).** Business rules (status transitions, duplicates, when to re-analyse) live in services and are unit tested without a database. Only repositories know about Mongoose.
2. **AI runs in the background.** An AI call takes seconds and can fail. Creating a lead returns `201` immediately with `analysis.status = "pending"`; an in-process queue (concurrency limit, no double processing of one lead) does the work and the UI polls until it is done. Unfinished jobs are re-queued from the database on restart.
3. **Never trust model output.** Gemini is called with structured output (`responseMimeType: application/json` + a JSON schema), and the answer is still parsed and validated with Zod. Code fences are stripped, long text is trimmed, and a category that contradicts the score band (Hot ≥ 70, Warm 40 to 69, Cold < 40) is corrected so the data stays consistent.
4. **Graceful degradation.** Retryable errors (timeouts, 429, 5xx, invalid JSON) are retried with exponential backoff. Non retryable ones (bad key, unknown model) fail fast. If the AI still fails, the rule based scorer rates the lead and stores `fallbackReason`, so no lead is ever left unscored and the reason is visible.
5. **Race safety.** Each analysis request carries a `requestedAt` token. If the lead is edited while Gemini is thinking, the old result is discarded instead of overwriting the newer analysis.
6. **MongoDB document model.** A lead is read and written as one unit, so the latest analysis, a capped analysis history (10), status history and notification state are embedded. The latest category and score sit on the lead itself so list filters and "sort by score" use indexes.
7. **Single admin from env.** The brief does not require user management, so one admin is configured via `ADMIN_EMAIL` + a bcrypt hash. The JWT is stored in an httpOnly cookie, so JavaScript (and any XSS) cannot read it.

---

## Third party integration: Telegram Bot API

When a lead is rated **Hot** for the first time, the sales group gets a message with the name, company, score, AI summary, next action and a link to the lead.

* **Authentication:** bot token from env only, never logged or put in error messages (it is part of the URL path in Telegram's design).
* **Data handling:** the alert contains no email, phone or raw message (data minimisation). Reps click through to the dashboard, which is behind login. Customer text is HTML escaped because the message uses Telegram's HTML mode, so a lead named `<b>` cannot break or inject markup. Messages are capped at Telegram's 4096 character limit.
* **Errors and edge cases:**
  * `429` → waits the `retry_after` seconds Telegram returns, then retries
  * `5xx`, timeouts, network errors → retried with exponential backoff and jitter
  * `401/404` (bad token), `400` (wrong chat id), `403` (bot removed from group) → not retried, logged as a configuration problem
  * Non JSON error bodies are handled
  * Not configured → status `skipped`, nothing breaks
  * A failed alert never fails the lead: the result (`sent`, `failed` + reason, `skipped`) is stored on the lead and shown in the UI
  * Idempotent: one alert per lead, re-analysis does not spam the group

## AI implementation

* **Provider:** Google Gemini through the official `@google/genai` SDK, behind an `AnalysisProvider` interface so another model (OpenAI, Claude) can be added as one new class.
* **Input:** company, message (max 2000 chars), email domain and type (business, free, disposable), whether a phone was given, and source. **The name, full email address and phone number are not sent to the AI provider.**
* **Prompt injection:** the message is wrapped in `<lead_message>` tags and the system instruction tells the model to treat it as data only. Even if a message manipulates the model, the output still has to pass the schema and enum validation.
* **Output (stored and shown in the UI, with a "Show structured JSON" toggle):**

```json
{
  "category": "Hot",
  "score": 86,
  "summary": "Retail buyer at Acme with approved budget wants a quote for 500 units delivered this month.",
  "nextAction": "Call within the hour, confirm specs and send volume pricing today.",
  "signals": ["quote for 500 units", "budget approved", "delivery this month", "business email domain"],
  "provider": "gemini",
  "model": "gemini-3.8-flash"
}
```

* **When it runs:** on create, on public form submission, automatically when the email, phone, company or message is edited, and on demand with **Re-analyze** (rate limited because it costs quota).

---

## Security and customer data

* Secrets only in `.env` (git ignored); `.env.example` documents them without values. Config validated at boot.
* Admin password stored as a bcrypt hash; the bcrypt check always runs and returns the same error for wrong email or password; login is rate limited (10 per 15 min).
* JWT in an httpOnly, SameSite cookie (Secure in production). Bearer header also accepted for API tools.
* Every body, query and param is validated with Zod. Unknown fields are rejected (`strict`), which blocks mass assignment (for example sending `analysis.category` yourself) and NoSQL operator injection (`{"$gt": ""}` is not a string).
* Search input is regex escaped. Request bodies are capped at 100 KB.
* Helmet security headers, CORS allow list, `x-powered-by` disabled.
* Logs never contain email, phone, message, passwords, cookies or auth headers (pino redaction). 500 errors return a generic message.
* Public form: 5 submissions per hour per IP, honeypot field, same response for spam and real submissions.
* AI and Telegram receive only the minimum data they need.

---

## AI tools used

> Edit this section so it matches exactly how you worked.

* **Claude (Anthropic)**: used as a pair programmer to review my initial project structure, generate the module code, write unit and integration tests, and draft this README and the docs.
* **How I used it:** I defined the stack, folder structure and requirements, then reviewed every generated file, ran the type checker and test suite, tested the flows manually in the browser and Postman, and adjusted the code where needed. I can explain every part of the implementation.

---

## Known limitations

* **Single admin user.** No user management or roles beyond one admin. Next step: a `users` collection with roles (admin, sales rep) and lead assignment.
* **In-process queue.** Jobs live in memory (recovered from the database on restart). Running several API instances would need a shared queue such as BullMQ + Redis.
* **Search** uses an escaped case-insensitive regex, fine for thousands of leads. At larger scale use a MongoDB text index or Atlas Search.
* **Telegram alerts** are one-way. No email/Slack channel and no retry of a failed alert after the job ends (the failure is visible on the lead).
* **Rule based fallback** is a simple keyword scorer, less accurate than the model by design.
* **No CSRF token.** Mitigated by a SameSite cookie and a JSON-only API (cross-site forms cannot send `application/json` without a CORS preflight that is rejected).
* AI scores are suggestions for prioritisation, not decisions, and can be wrong.
