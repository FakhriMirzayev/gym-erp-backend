# Gym ERP

Commercial gym management system. Backend: NestJS + Prisma + MySQL. Frontend: Next.js (not yet built).

**Current state: Phase 0 Lite — backend foundation.** Database foundation, authentication,
users, roles, tenant plumbing and permissions. No frontend yet. No domain modules yet
(members, memberships, attendance, products, inventory, sales, reports).

---

## Requirements

- Node.js 20.11+
- pnpm 9+
- MySQL 8.0+ (5.7 works; 8.0 preferred)

## Setup

```bash
pnpm install
cp .env.example .env
```

Edit `.env`. `DATABASE_URL` and `SESSION_SECRET` are required — the API refuses to start
without them. Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Build the shared package (the API imports its compiled output), then create the schema:

```bash
pnpm --filter @gym-erp/shared build
pnpm db:generate
pnpm db:migrate          # development: creates and applies the first migration
```

## Create the first account

There is no default administrator and no seeded password. The owner account is created
by an interactive command that masks input, so credentials never reach shell history
or a file on disk:

```bash
pnpm cli bootstrap
```

This creates the tenant, three system roles, default settings, and one owner user.
It creates no members, products, sales or statistics — the database is empty of
business data by design, and the UI will show empty states until real data is entered.

Locked out later? With shell access on the server:

```bash
pnpm cli reset-password <username>
```

This revokes every existing session for that account.

## Run

```bash
pnpm dev:api        # http://localhost:4000/api/v1
```

Health check (the only unauthenticated endpoint besides login):

```bash
curl http://localhost:4000/api/v1/system/health
```

## Calling the API

Every state-changing request needs the CSRF header. Sessions are cookies, so use a cookie jar:

```bash
curl -c jar.txt -X POST http://localhost:4000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -H 'X-Requested-With: XMLHttpRequest' \
  -d '{"username":"<owner>","password":"<password>"}'

curl -b jar.txt http://localhost:4000/api/v1/auth/me
```

## Endpoints in this phase

| Method | Path | Permission |
|---|---|---|
| GET | `/system/health` | public |
| POST | `/auth/login` | public |
| POST | `/auth/logout` | session |
| GET | `/auth/me` | session |
| POST | `/auth/change-password` | session |
| GET | `/auth/sessions` | session |
| DELETE | `/auth/sessions/:id` | session |
| GET | `/users` | `users.read` |
| GET | `/users/:id` | `users.read` |
| POST | `/users` | `users.write` |
| PATCH | `/users/:id` | `users.write` |
| POST | `/users/:id/status` | `users.write` |
| POST | `/users/:id/reset-password` | `users.reset_password` |
| DELETE | `/users/:id` (archive) | `users.archive` |
| POST | `/users/:id/restore` | `users.archive` |
| GET | `/roles` | `roles.read` |
| GET | `/roles/permissions` | `roles.read` |
| GET | `/roles/:id` | `roles.read` |

## Conventions that apply to every module built from here

- **Prisma is never touched outside a service.** Controllers validate, authorise, delegate.
- **`findUnique` on tenant-scoped models needs Prisma 5+** (extended where-unique), because
  the tenant extension adds `tenantId` to the selector.
- **Hard deletes are blocked** on `User` and `Role`. Set `deletedAt` via `update()`.
- **To include archived rows**, mention `deletedAt` explicitly in `where` — that disables
  the default filter, and the intent stays visible at the call site.
- **Authentication is on by default.** A new controller is protected unless it is
  explicitly marked `@Public()`.
- **New model?** Add it to `TENANT_SCOPED_MODELS` or `GLOBAL_MODELS` in
  `core/prisma/model-registry.ts`. The app refuses to start otherwise.
- **New enum?** Add it to both the Prisma schema and `packages/shared/src/enums`.
  `types/enum-parity.ts` fails the build if they drift.

## Before the first production deploy

Set `binaryTargets` in `prisma/schema.prisma` to match the Fornex host OS and OpenSSL
version. A mismatch fails at runtime in production, not at build time — it is the most
common Prisma-on-shared-hosting failure. This is part of open item **D1**.
