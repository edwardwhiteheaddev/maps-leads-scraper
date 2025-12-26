import { loadEnvLocal } from "./helpers/env";

loadEnvLocal();

const shouldRun = process.env.RUN_EMAIL_INTEGRATION_TESTS === "1";
const itIf = shouldRun ? it : it.skip;

describe("SendPulse SMTP integration (real send)", () => {
    itIf("sends email using PROVIDER1_* from .env.local", async () => {
        const providerId = process.env.EMAIL_TEST_PROVIDER_ID || "provider1";
        const prefix = providerId.toUpperCase();

        const host = process.env[`${prefix}_SMTP_HOST`];
        const user = process.env[`${prefix}_SMTP_USER`];
        const pass = process.env[`${prefix}_SMTP_PASS`] ?? process.env[`${prefix}_SMTP_PASSWORD`];
        const from = process.env[`${prefix}_SMTP_FROM`];

        const to =
            process.env.EMAIL_TEST_TO ||
            process.env.EMAIL_TEST_RECIPIENT ||
            process.env.EMAIL_TEST_RECIPIENTS;

        if (!host || !user || !pass || !from) {
            throw new Error(
                `Missing SMTP env for ${prefix}. Set ${prefix}_SMTP_HOST/USER/PASS/FROM in web/.env.local (or export them in your shell).`
            );
        }
        if (!to) {
            throw new Error(
                "Missing recipient env. Set EMAIL_TEST_TO in web/.env.local to a real inbox you control."
            );
        }

        const { POST } = await import("../app/api/email/send/route");

        const req = new Request("http://localhost:30003/api/email/send", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                providerId,
                subject: "Maps Leads Scraper - SMTP test",
                body: "<p>If you received this, SendPulse SMTP works.</p>",
                recipients: [to],
                attachments: []
            })
        });

        const res = await POST(req as any);
        const text = await res.text();

        expect(res.status).toBe(200);

        const parsed = JSON.parse(text) as { results: { to: string; success: boolean; error?: string }[] };
        expect(Array.isArray(parsed.results)).toBe(true);
        expect(parsed.results).toHaveLength(1);
        expect(parsed.results[0].to).toBe(to);

        if (!parsed.results[0].success) {
            const err = parsed.results[0].error || "unknown error";
            if (err.includes("Sender domain is not valid")) {
                throw new Error(
                    [
                        `SMTP send failed: ${err}`,
                        "SendPulse is rejecting your FROM address.",
                        "Fix: set PROVIDER1_SMTP_FROM to a sender address/domain verified in SendPulse (not a placeholder like example.com).",
                        "Also ensure your authenticated SMTP user is allowed to send from that domain."
                    ].join("\n")
                );
            }
            throw new Error(`SMTP send failed: ${err}`);
        }
    }, 30_000);
});
