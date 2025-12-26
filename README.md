# Maps Leads Scraper

Next.js + Python Playwright stack to scrape Google Maps leads, stream live logs, normalize phones, and export CSV/JSON/XLSX with optional tracing, email outreach, and DoDo Payments integration.

## Prerequisites

- Python 3.10+ with `playwright`, `phonenumbers`, `openpyxl` (install via `pip install -r requirements.txt`).
- Node.js 18+.
- Browser binaries for Playwright Python: `python -m playwright install chromium`.
- Fill `web/.env.local` from `web/.env.local.example`.

## Setup

```bash
# backend deps
pip install -r requirements.txt
python -m playwright install chromium

# frontend deps
cd web
npm install
```

## Running dev

```bash
# in repo root, ensure .venv or python on PATH
cd web
npm run dev
```

The Next.js app proxies to the Python runner via child process. The UI lives at <http://localhost:30003>.

## Running with Docker (Option 2: web + worker)

This repo supports a split deployment where:

- `web` runs Next.js (UI + API + Turso persistence)
- `worker` runs Python Playwright scraping and calls back into `web`

From repo root:

```bash
docker compose build
docker compose build -d --build web
docker compose up
```

The web UI will be at <http://localhost:3000>.

Required env vars for real runs:

- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`
- `WORKER_SHARED_SECRET` (must match between web + worker)

Notes:

- When `WORKER_URL` is set (remote worker mode), `storage_mode=download` is rejected; use cloud mode.

## Running scrapes

- Open the UI, configure queries and options, start run.
- Live logs stream via SSE; cancel button sends SIGTERM to runner.
- Outputs are written under `runs/<runId>/` and downloadable via the UI.

## Environment variables (summary)

See `web/.env.local.example` for a full list. Key ones:

- `PYTHON_BIN`: python executable (default `python`).
- `NEXTAUTH_SECRET`, `NEXTAUTH_URL`: NextAuth.
- `DODO_API_BASE`, `DODO_API_KEY`: DoDo Payments API.
- `<PROVIDER>_SMTP_HOST|USER|PASS|FROM`: SMTP providers for email sending.

## Testing

- Python: `python -m pytest`
- Web/Jest: from `web/` run `npm test`

## Payments

`POST /api/payments/create` forwards to DoDo Payments `/checkouts` using `DODO_API_BASE` and `DODO_API_KEY`.

Body fields:

- `planProductId` (required): DoDo product ID to charge.
- `quantity` (default 1): units for the product cart line.
- `successUrl` / `cancelUrl` (optional): used for `return_url`.
- `customerEmail` (optional): prefill customer email.
- `currency` (optional): billing currency override.

Response: `{ sessionId, checkoutUrl }`.

## Email

`POST /api/email/send` uses SMTP provider credentials from env (prefix by provider id in the request).

## Notes

- Dynamic phone regex is built from Wikipedia mobile prefix table; phones are normalized via `phonenumbers`.
- Tracing can be enabled per run; trace zips stored with outputs.

## Certicates

<https://certifier.io/pricing>
