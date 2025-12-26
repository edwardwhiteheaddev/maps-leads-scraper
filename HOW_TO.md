# HOW TO

## Install

1. `pip install -r requirements.txt`
2. `python -m playwright install chromium`
3. `cd web && npm install`
4. Copy `web/.env.local.example` to `web/.env.local` and fill values.

## Run dev

```bash
cd web
npm run dev
```

## Start a scrape

1. Open <http://localhost:30003>
2. Enter queries (one per line) and adjust filters/delays.
3. Toggle headless/trace as needed.
4. Click **Start run**; watch logs; cancel if needed.
5. Download CSV/XLSX/JSON once completed.

## Email sending

- Configure SMTP vars in `.env` (e.g., `PROVIDER1_SMTP_HOST`, `PROVIDER1_SMTP_USER`, `PROVIDER1_SMTP_PASS`, `PROVIDER1_SMTP_FROM`).
- Call `POST /api/email/send` with `providerId: "provider1"`, recipients, subject, and HTML body.

## Payments (DoDo)

- Set `DODO_API_BASE` and `DODO_API_KEY` in `.env`.
- Call `POST /api/payments/create` with `{ planProductId, quantity?, successUrl?, cancelUrl?, customerEmail?, currency? }`.
- The route creates a DoDo `/checkouts` session and returns `{ sessionId, checkoutUrl }`.

## Dynamic phone regex

- Server fetches the Wikipedia mobile prefix table, builds regex per `dynamic_country`, and passes it to the Python runner.
- Phones are normalized to E.164 when possible.

## Testing

- Python: `python -m pytest`
- Web/Jest: `cd web && npm test`

## Outputs

- Run artifacts live under `runs/<runId>/` (csv/json/xlsx, optional trace.zip) and are served via `/api/files?path=...`.
