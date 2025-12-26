# Enhancements (Future Releases)

## Hosting on Vercel (Serverless) considerations

Vercel serverless/edge environments are not a good fit for long-running Playwright scrapes and long-lived SSE connections. For production, prefer this architecture:

- **Vercel = UI + lightweight APIs only**
  - Auth, billing, configuration, read-only data access, job submission.

- **Dedicated scraper worker**
  - Run Playwright in a long-lived environment (e.g., VM, Docker on a VPS, Azure Container Apps, AWS ECS, Google Cloud Run with CPU always-on, etc.).
  - Worker receives jobs from a queue and posts back status/results.

- **Job queue + durable event transport**
  - Use a queue (e.g., Redis/BullMQ, SQS, Cloud Tasks) for job scheduling and retries.
  - Use WebSocket (or polling) for live updates; SSE from serverless is often unreliable.

- **Artifacts / large outputs**
  - Store large artifacts in object storage (S3/R2/Azure Blob) and keep only URLs/metadata in DB.
  - Prefer generating CSV/XLSX on-demand from DB.

- **Live visual preview**
  - For production: stream low-frequency preview frames via WebSocket, throttle heavily, and cap frame size.
  - Avoid writing any screenshots to the server filesystem in serverless environments.

## Local development feature: Live preview screenshots (base64)

- Stream in-memory screenshots (JPEG) from the scraper to the UI over SSE via stdout events.
- No files are written; frames exist only in memory and are replaced as new frames arrive.
- Config:
  - `SCRAPER_LIVE_PREVIEW=1`
  - `SCRAPER_PREVIEW_INTERVAL_MS=5000`
  - `SCRAPER_PREVIEW_JPEG_QUALITY=40`

## Docker

- Docker does not work properly and needs to be fixed

## Scrapers

- Add more scrapers, like web scrapers, etc.
