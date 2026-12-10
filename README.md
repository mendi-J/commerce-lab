# CommerceLab

CommerceLab is a full-stack e-commerce application for the Nigerian market (NGN). It includes:

- a storefront, cart, multi-step checkout and simulated payments by card, bank transfer, USSD and wallet;
- order management, refunds, reviews and a support centre;
- an administration portal with a dashboard, reports, a support desk and a **Test Lab**. The Test Lab reproduces failures on demand: API errors, payment failures, slow pages and complete customer journeys.

The web app and its REST API (`/api/v1`) are built so the planned Android and iOS clients can use the same API.

> All payments are simulated. No real money moves and no card data is stored.

---

## Contents

1. [Quick start (Docker)](#quick-start-docker)
2. [Local development](#local-development)
3. [Demo accounts](#demo-accounts)
4. [Testing payments](#testing-payments)
5. [Test Lab](#test-lab)
6. [Automated tests](#automated-tests)
7. [Configuration](#configuration)
8. [Deployment](#deployment)
9. [Architecture](#architecture)
10. [API](#api)

---

## Quick start (Docker)

Requirements: Docker with Compose.

```bash
docker compose up --build
```

Open <http://localhost:3300>. On first start the container:

1. applies the database migrations;
2. seeds the demo data, because `SEED_ON_START=true`.

On later starts, the seed sees existing data and skips.

Health check: <http://localhost:3300/api/health>

## Local development

Requirements: Node.js 22+ and Docker (for Postgres).

```bash
cp .env.example .env               # then set SESSION_SECRET to a long random string
docker compose up -d db            # Postgres 16 on localhost:5544
npm install
npm run db:deploy                  # apply migrations
npm run db:seed                    # demo data (skips if data exists; use `npm run db:reset` to wipe and reseed)
npm run dev                        # http://localhost:3300
```

Useful scripts:

| Script | Purpose |
|---|---|
| `npm run dev` | Development server on port 3300 |
| `npm run build` and `npm start` | Production build and server |
| `npm run typecheck` / `npm run lint` | Type checking and linting |
| `npm run db:migrate` | Create a new migration after editing `prisma/schema.prisma` |
| `npm run db:deploy` | Apply migrations (production) |
| `npm run db:seed` | Seed demo data (idempotent) |
| `npm run db:reset` | Drop everything, re-migrate and reseed |
| `npm test` | Unit and API tests (Vitest) |
| `npm run test:e2e` | Browser tests (Playwright) |

Simulated emails and SMS (verification codes, password resets, order updates) are stored, not sent. Read them at <http://localhost:3300/dev/mailbox>. In development the API also returns verification codes and reset links in its responses (`devCode`, `devResetUrl`), so you can complete those flows without opening the mailbox.

## Demo accounts

All demo accounts use the password **`Demo@12345`**.

| Role | Email | Sign in at | Notes |
|---|---|---|---|
| Customer | `customer@commercelab.demo` | `/login` | Amaka Nwosu: orders in every status, wallet balance, addresses, tickets, reviews |
| Administrator | `admin@commercelab.demo` | `/admin/login` | Full access, including Test Lab, reports and settings |
| Support agent | `support@commercelab.demo` | `/admin/login` | Support desk, plus read-only customers, orders, payments and refunds |
| Support agent | `support2@commercelab.demo` | `/admin/login` | Second agent, for testing ticket assignment |

The seed also creates:

- 13 more customers;
- 74 products across 9 categories, 4 of them out of stock;
- about 120 orders spread over 90 days, with their payments, refunds, reviews, tickets, notifications and inventory movements.

The ledgers are consistent with each other.

**Discount codes**

| Code | Rule |
|---|---|
| `WELCOME10` | 10% off, ₦20,000 minimum, max ₦15,000, once per customer |
| `FLAT5000` | ₦5,000 off orders over ₦50,000 |
| `PHONES15` | 15% off mobile phones, max ₦100,000 |
| `GROCERY2K` | ₦2,000 off groceries over ₦10,000 |
| `AIRPODS20` | 20% off Apple AirPods |
| `BLACKFRIDAY` | Expired, for testing error handling |

Production safeguard: when `NODE_ENV=production` and `ENABLE_DEMO_ACCOUNTS` is not `true`, the seed creates no demo accounts. Instead it requires `ADMIN_EMAIL` and `ADMIN_PASSWORD`. It also refuses to wipe a production database unless `ALLOW_PRODUCTION_RESEED=true`.

## Testing payments

Every payment method has deterministic test values. These are also shown in the checkout UI and at `GET /api/v1/payments/test-values`.

**Cards** (any future expiry such as `12/30`, any CVV):

| Number | Result |
|---|---|
| `4111 1111 1111 1111` (Visa) | Success |
| `5555 5555 5555 4444` (Mastercard) | Success |
| `5060 9905 8000 0006` (Verve) | Success |
| `4000 0000 0000 0002` | Declined |
| `4000 0000 0000 9995` | Insufficient funds |
| `4000 0000 0000 0069` | Expired card |
| `4000 0000 0000 0101` | Network timeout (about 4 s) |
| `4000 0000 0000 0119` | Gateway unavailable |
| `4000 0000 0000 0127` | Processing timeout. Stays *Processing*, then reconciliation settles it after about 15 s |
| Any other valid number | Card not recognised |

**Bank transfer**: checkout issues a virtual account. The *Sandbox* panel then simulates the bank's notification:

- **received**: the transfer arrives;
- **pending**: the transfer is still in progress;
- **delayed**: the transfer is confirmed after about 20 s;
- **failed**: the transfer fails;
- **expired**: the virtual account expires;
- **duplicate**: the bank sends the same notification twice. The duplicate is ignored.

**USSD**: choose GTBank, Access, Zenith, UBA or First Bank, then "dial" the code. The PIN decides the outcome:

| PIN | Result |
|---|---|
| `1234` | Success |
| `0000` | Declined |
| `1111` | Timeout |
| `2222` | Insufficient funds |

**Wallet**:

- Paying debits the wallet immediately.
- If the balance is too low, the attempt is recorded as a failed transaction.
- You can top up the wallet by card or transfer from **Account › Wallet**.

How payments behave:

- **Retries:** a new attempt after a failure is linked to the failed one.
- **Duplicate requests:** repeated or concurrent submissions return the original payment and never charge twice. A duplicate success is reversed automatically.
- **Payment window:** unpaid orders are cancelled after 30 minutes, and their stock is released.
- **Audit trail:** every state change is recorded as a payment attempt and an audit log entry.

## Test Lab

**Admin › Test Lab** (`/admin/test-lab`) is for administrators only. Each run is stored with a status, a timestamp, its duration and a reference (`TLAB-…`). It covers four kinds of scenario:

- **API scenarios**: real HTTP responses of 400, 401, 403, 404, 422, 429, 500, 502, 503 and 504 (timeout), plus a slow response.
- **Application scenarios**:
  - failed login, expired session, failed checkout;
  - declined payment and payment timeout;
  - insufficient stock, duplicate transaction and unavailable product;
  - a JavaScript exception, a network interruption and a failed resource load in the browser.
- **Performance scenarios**: temporary delays on the homepage, search, product pages, cart, checkout or API, which expire on their own; and a timing run over the large catalogue.
- **Customer journeys**: end-to-end runs that create real records through the same code customers use. Each run uses a fresh synthetic customer (`testlab+…@commercelab.test`). Journeys:
  - registration, login, completed onboarding and abandoned onboarding;
  - browsing and an abandoned cart;
  - a purchase, a failed payment and a payment retry;
  - a cancellation and a refund;
  - opening and resolving a support ticket.

The Test Lab is disabled when `NODE_ENV=production` unless `TEST_LAB_ENABLED=true`. Synthetic customers are counted in dashboard figures.

## Automated tests

```bash
npm run test:unit        # pure logic: pricing, VAT, discounts, refunds, validation, RBAC, payment state machine
npm run dev              # in another terminal, for the suites below
npm run test:api         # REST API integration tests against the running app
npm run test:e2e         # Playwright browser journeys against the running app
```

- **Server address:** the API and browser suites expect the app at `http://localhost:3300`. Point them elsewhere with `TEST_BASE_URL` (API suite) and `E2E_BASE_URL` (browser suite).
- **Test data:** they register their own throwaway customers (`apitest+…@example.ng`), so you can run them against seeded data.
- **Reports:** results are written to `test-results/` as JUnit XML. The Playwright HTML report goes to `playwright-report/`.
- **Rate limits:** each test client sends its own `x-forwarded-for` address, so IP-based limits don't collide between tests.

## Configuration

All settings are environment variables; see [`.env.example`](.env.example).

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | yes | | PostgreSQL connection string. On Neon, the pooled (`-pooler`) endpoint |
| `DATABASE_URL_UNPOOLED` | yes (Prisma CLI) | `DATABASE_URL` in the Docker image | Direct connection used by Prisma Migrate. Same as `DATABASE_URL` for a plain PostgreSQL server; the non-pooled endpoint on Neon |
| `SESSION_SECRET` | yes (prod) | | 32+ random characters. Used to hash session tokens and one-time codes |
| `APP_URL` | yes | `http://localhost:3300` | Public URL, used in email links and CSRF origin checks |
| `SESSION_TTL_HOURS` | | `12` | Session lifetime |
| `SESSION_REMEMBER_TTL_HOURS` | | `720` | Lifetime with "Remember me" |
| `ENABLE_DEMO_ACCOUNTS` | | `true` outside prod | Seed the demo accounts |
| `DEV_MAILBOX_ENABLED` | | `true` outside prod | `/dev/mailbox`, and returning dev codes in API responses |
| `TEST_LAB_ENABLED` | | `true` outside prod | Enable the Test Lab |
| `SEED_ON_START` | | `false` | Docker only: seed on container start |
| `RATE_LIMIT_DISABLED` | | `false` | Turn off rate limiting (load testing only) |
| `PAYMENT_SIM_FAST` | | `false` | Shorten simulated gateway delays |
| `APP_ENV` | | `production`/`development` from `NODE_ENV` | Environment label reported by `/api/health` (`staging`, `production`, `preview`) |
| `GIT_COMMIT_SHA` | | | Build-time only: the commit `/api/health` reports |

Admins change business settings at runtime, under **Admin › Settings**:

- delivery fees and timelines;
- the free-delivery threshold;
- the VAT rate;
- the payment window;
- the refund window;
- quantity limits.

## Deployment

The app is a standard Next.js server (`output: "standalone"`) backed by PostgreSQL. It runs on Cloudflare Workers or on any Node.js host, from the same code.

**Cloudflare Workers** (primary target): built with the OpenNext adapter and connected to Neon PostgreSQL through Hyperdrive. Setup, environments, secrets, the CI/CD pipeline and rollback are in [docs/cloudflare-deployment.md](docs/cloudflare-deployment.md). To run the Workers build locally against the Docker database:

```bash
cp .dev.vars.example .dev.vars   # then set SESSION_SECRET
npm run cf:preview               # builds, then serves on http://localhost:8787 in workerd
```

**Docker image** (any container host, such as Fly.io, Render, Railway, ECS or Cloud Run):

```bash
docker build -t commercelab .
docker run -p 3000:3000 \
  -e DATABASE_URL=postgresql://… \
  -e SESSION_SECRET=$(openssl rand -hex 32) \
  -e APP_URL=https://shop.example.com \
  -e SEED_ON_START=true -e ENABLE_DEMO_ACCOUNTS=true \
  commercelab
```

The entrypoint runs `prisma migrate deploy`, then the idempotent seed (if `SEED_ON_START=true`), then the server. Set `SKIP_MIGRATIONS=true` to manage migrations separately. The image has a `HEALTHCHECK` on `/api/health`.

**Vercel or another Node host**:

1. Set the environment variables above.
2. Use `npm run build` as the build command.
3. Run `npm run db:deploy && npm run db:seed` once against the production database.

Rate limits and audit logs use the client IP from `cf-connecting-ip` on Cloudflare. Elsewhere they use `x-forwarded-for`, so behind a proxy make sure it sets `x-forwarded-for` and `x-forwarded-proto`.

**Scheduled reconciliation.** Payments are also reconciled whenever someone views them and from the admin Transactions page. For unattended deployments, call **Reconcile all** (`POST /api/v1/admin/payments/reconcile`) on a schedule.

## Architecture

```
src/
  app/                  Next.js App Router
    (store)/            storefront, cart, checkout, customer account
    (auth)/             sign in, registration, password recovery, onboarding
    admin/              admin portal (login + RBAC-guarded portal)
    api/v1/             REST API route handlers (thin wrappers over services)
  server/               domain services: auth, catalog, cart, orders, payments, refunds,
                        inventory, reviews, support, notifications, reports, test-lab, admin/*
  lib/                  shared infrastructure: db, route wrapper, errors, validation, RBAC,
                        sessions, rate limiting, audit/app logging, settings
  components/           UI kit (ui/), storefront, account, checkout, admin, reports, test-lab
prisma/
  schema.prisma         data model (Postgres)
  migrations/           SQL migrations
  seed.ts               deterministic demo data
tests/                  unit/, api/ (Vitest) and e2e/ (Playwright)
```

Key design points:

- **Money** is stored as whole Naira integers. VAT (7.5% by default) applies to goods after discounts; delivery is not taxed. Totals are always recomputed on the server, and checkout rejects a stale total with `PRICE_CHANGED`.
- **Inventory**:
  - Stock is reserved atomically when an order is placed. A conditional SQL update prevents overselling.
  - Stock is committed on payment, and released on cancellation or expiry.
  - It is restocked for refunds where the goods come back.
  - Every change is written to the movement ledger.
- **Payments** follow an explicit state machine. Each transition uses an optimistic, compare-and-set update, and records a payment attempt and an audit entry. Checkout and payment creation are idempotent by key.
- **Security**:
  - bcrypt passwords;
  - database-backed sessions, with only HMAC hashes of the tokens stored;
  - account lockout;
  - role-based access per permission, with record ownership checks that return 404 for other users' data;
  - origin-checked mutations (CSRF);
  - Postgres-backed rate limiting;
  - strict security headers (CSP, HSTS, frame denial).
- **Observability**:
  - Every API request gets a request ID.
  - Mutations and errors go to the application log.
  - Business events go to the audit log.
  - Both logs are searchable in the admin portal.

## API

- Human-readable reference: [`/api-docs`](http://localhost:3300/api-docs)
- OpenAPI 3.1 document: [`/api/openapi.json`](http://localhost:3300/api/openapi.json)

Example:

```bash
curl -s -c jar -H 'content-type: application/json' -H 'origin: http://localhost:3300' \
  -d '{"email":"customer@commercelab.demo","password":"Demo@12345"}' \
  http://localhost:3300/api/v1/auth/login
curl -s -b jar 'http://localhost:3300/api/v1/orders?pageSize=5'
```

Mobile clients: send `x-client-type: mobile` with login or registration to receive `token`. Then send `Authorization: Bearer <token>`.
