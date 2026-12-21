# API reference

Base URL: `http://localhost:5000/api`

Authenticated routes accept the `lms_token` httpOnly cookie (set by login) or `Authorization: Bearer <token>`.

Errors always look like:

```json
{ "error": { "code": "BAD_REQUEST", "message": "Validation failed", "details": [{ "field": "email", "message": "Enter a valid email" }] } }
```

| Status | When |
| --- | --- |
| 400 | Validation failed, malformed JSON, invalid id |
| 401 | Not signed in, bad or expired token, wrong credentials |
| 404 | Lead or route not found |
| 409 | Analysis already running |
| 413 | Body over 100 KB |
| 422 | Status move not allowed (`details.allowed` lists valid moves) |
| 429 | Rate limited |
| 500 | Unexpected error (details hidden) |

## Health

`GET /health` → `200 { status: "ok", database: "up", integrations: { gemini: true, telegram: false } }` (503 if the database is down)

## Auth

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| POST | `/auth/login` | `{ email, password }` | `200 { user, token }` + cookie |
| POST | `/auth/logout` | | `204`, cookie cleared |
| GET | `/auth/me` | | `200 { user }` |

## Leads (login required)

### List
`GET /leads?page=1&limit=20&status=New&category=Hot&q=acme&sort=newest|oldest|score`

```json
{ "items": [Lead], "page": 1, "limit": 20, "total": 42, "totalPages": 3 }
```

### Stats
`GET /leads/stats` → `{ "total": 42, "byStatus": { "New": 20 }, "byCategory": { "Hot": 8, "Warm": 15, "Cold": 19 } }`

### Create
`POST /leads`

```json
{ "name": "Rahim Uddin", "email": "rahim@acme.com", "phone": "+880 1711-000000", "company": "Acme", "message": "Need a quote for 500 units" }
```
`201 { lead }` with `analysis.status: "pending"`. Only these five fields are accepted; anything else is a 400.

### Get one
`GET /leads/:id` → `200 { lead }` including `analysisHistory` and `statusHistory`.

### Update
`PATCH /leads/:id` with any of `name, email, phone, company, message, status`. Send `null` or `""` to clear an optional field.

`200 { lead }`. Changing email, phone, company or message re-runs the analysis.

### Delete
`DELETE /leads/:id` → `204`

### Re-analyze
`POST /leads/:id/analyze` → `202 { lead }` (analysis pending). 409 if one is already running. 10 per minute.

## Public (no login)

`POST /public/leads` with `{ name, email, phone?, company?, message, website? }`

* `message` is required here (min 10 chars).
* `website` is a honeypot. If filled, the submission is dropped but the response is identical.
* 5 per hour per IP.

`201 { "message": "Thanks! Our team will get back to you soon." }`

## Lead object

```json
{
  "id": "6765f1c2a9e4b1d2c3f4a5b6",
  "name": "Rahim Uddin",
  "email": "rahim@acme.com",
  "phone": "+880 1711-000000",
  "company": "Acme",
  "message": "Need a quote for 500 units, budget approved",
  "source": "manual",
  "status": "Contacted",
  "analysis": {
    "status": "completed",
    "category": "Hot",
    "score": 86,
    "summary": "Buyer at Acme with approved budget wants a quote for 500 units.",
    "nextAction": "Call within the hour and send volume pricing.",
    "signals": ["quote for 500 units", "budget approved"],
    "provider": "gemini",
    "model": "gemini-3.8-flash",
    "attempts": 1,
    "requestedAt": "2026-12-21T10:00:00.000Z",
    "analyzedAt": "2026-12-21T10:00:03.000Z"
  },
  "telegramNotification": { "status": "sent", "at": "2026-12-21T10:00:04.000Z" },
  "statusHistory": [
    { "to": "New", "changedBy": "admin@example.com", "changedAt": "2026-12-21T10:00:00.000Z" },
    { "from": "New", "to": "Contacted", "changedBy": "admin@example.com", "changedAt": "2026-12-21T11:00:00.000Z" }
  ],
  "createdAt": "2026-12-21T10:00:00.000Z",
  "updatedAt": "2026-12-21T11:00:00.000Z"
}
```

## Quick test with curl

```bash
# login and keep the cookie
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"YourPassword"}' http://localhost:5000/api/auth/login

# create a lead
curl -b cookies.txt -H "Content-Type: application/json" \
  -d '{"name":"Rahim Uddin","email":"rahim@acme.com","company":"Acme","message":"Please send a quote for 500 units, budget approved, needed this month"}' \
  http://localhost:5000/api/leads

# a few seconds later, list Hot leads
curl -b cookies.txt "http://localhost:5000/api/leads?category=Hot"
```
