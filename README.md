# Bait Ul Kham API

Express + Node backend for the Bait Ul Kham shop ERP.

- **Database:** Supabase Postgres via **Prisma**
- **Auth:** custom `users` table + PIN + JWT. Supabase Auth is not used.
- **RBAC:** admin-controlled roles, menu permissions, and feature permissions
- **Cache / rate limit:** Upstash Redis REST
- **Push:** Firebase Cloud Messaging
- **Host:** Vercel (one Fluid function for the whole Express app)

## Setup

1. Create a Supabase project and copy the Prisma connection strings into `.env`.
2. Fill Upstash Redis REST values.
3. Apply schema and seed roles:

```bash
npm install
npx prisma migrate deploy
npm run seed
npm run dev
```

API listens on `http://localhost:5000`. Liveness: `GET /healthz`.

`npm run seed` writes roles and permissions. If the users table is empty, it creates `u-admin` from `ADMIN_PIN`. It does not load products, customers, vendors, or demo staff.

`npm run seed:erp` only ensures the cash account and the walk-in customer.

## Auth

```http
GET  /v1/auth/users
POST /v1/auth/login     { "userId": "u-admin", "pin": "<pin>" }
GET  /v1/auth/me        Authorization: Bearer <token>
POST /v1/auth/logout
```

Login returns `permissions`. Admin receives every permission. Other roles receive only the keys assigned by admin.

## Roles

| Role | Default access |
|---|---|
| **admin** | Full access, including Users and Roles. Cannot be stripped. |
| **manager** | Shop operations. No Users / Roles. |
| **salesman** | Dashboard, Sales, Customers. Own sales only. |

Admin can create extra roles and tick menu/feature access:

```http
GET    /v1/roles/permissions
GET    /v1/roles
POST   /v1/roles
PATCH  /v1/roles/:id
DELETE /v1/roles/:id
```

All other `/v1/*` routes need the bearer token.

`GET /v1/bootstrap` returns the catalogs the signed-in role needs in **one** round trip (use this on app load to save Vercel invocations and Supabase reads).

## Main routes

| Method | Path | Notes |
|---|---|---|
| GET | `/v1/dashboard` | Role-aware, cached ~12s |
| GET/POST/PATCH/DELETE | `/v1/products` | Salesman sees sellable items only |
| GET | `/v1/products/:id` | Product + last 50 stock moves |
| GET | `/v1/inventory` | Segment filter + stock value |
| CRUD | `/v1/customers`, `/v1/vendors` | Walk-in `c1` cannot be deleted |
| GET/POST | `/v1/sales`, `/v1/purchases` | Cursor: `?limit=20&before=<iso>` |
| CRUD | `/v1/recipes` | |
| GET/POST | `/v1/production` | Fails if raw stock is short |
| GET/POST | `/v1/expenses` | |
| GET | `/v1/reports/customers/:id/ledger` | |
| CRUD | `/v1/users` | Owner only |
| POST | `/v1/devices` | `{ token, platform }` for FCM |

Sales, purchases, and production run as **single Postgres transactions** (`create_sale`, `create_purchase`, `run_production`) with row locks. That keeps stock and party balances correct under concurrent counter use and uses one Supabase round trip per mutation.

## Vercel

1. Import the `API-Baitulkham` GitHub repo.
2. Set the same env vars as `.env.example`. Also set `CORS_ORIGINS` to the deployed POS URL.
3. Framework Preset must be **Express**. `vercel.json` sets `"framework": "express"`. Do not set Output Directory to `public`.
4. Deploy. The Express entry is `src/index.ts` (`export default app`).
5. Fluid compute is enabled in `vercel.json`.
5. Prefer the same region for Vercel, Supabase, and Upstash (Mumbai `bom1` / `ap-south-1` is closest to Pakistan).

Do **not** open a raw Postgres TCP pool from this API. Serverless freeze/thaw makes pooled sockets go stale. `supabase-js` uses HTTPS and Supabase’s own pooler, which is the supported serverless path.

Cron `GET /v1/cron/low-stock` needs `Authorization: Bearer $CRON_SECRET`.

## Performance notes

- Catalogs and dashboard metrics are cached in Redis with generation keys. Writes bump the generation instead of scanning keys.
- Auth loads the user from Redis for 45s, so most requests skip a Supabase user lookup.
- Login is rate-limited. PINs are stored as scrypt hashes, never returned.
- Firebase Admin is loaded only when a push is sent.
- FCM and other follow-up work uses `waitUntil` so the counter response is not held.
- `/healthz` does not touch Supabase or Redis.
- Request bodies are capped at 64kb. List endpoints are paginated and select only needed columns.

## Regions and quotas

Keep an eye on:

- Vercel: function invocations, Active CPU, Fluid duration
- Supabase: connections (this API uses the Data API, not a per-instance PG pool), slow queries, egress
- Upstash: commands per cache hit/miss and rate-limit INCRs
- Firebase: FCM send volume

If dashboard traffic grows, raise the dashboard cache TTL slightly before adding more indexes.
