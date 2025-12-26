import type { NextRequest } from "next/server";
import nodemailer from "nodemailer";
import type { EmailSendRequest } from "../../../../types";

export async function POST(req: NextRequest) {
    const body = (await req.json()) as EmailSendRequest;
    const { providerId, subject, body: html, recipients, attachments } = body;

    // Placeholder provider registry; in production back with DB/NextAuth user
    const providerEnvPrefix = providerId.toUpperCase();
    const host = process.env[`${providerEnvPrefix}_SMTP_HOST`];
    const user = process.env[`${providerEnvPrefix}_SMTP_USER`];
    const pass = process.env[`${providerEnvPrefix}_SMTP_PASS`] ?? process.env[`${providerEnvPrefix}_SMTP_PASSWORD`];
    const from = process.env[`${providerEnvPrefix}_SMTP_FROM`];
    const port = Number(process.env[`${providerEnvPrefix}_SMTP_PORT`] || 587);

    if (!host || !user || !pass || !from) {
        const missing = [] as string[];
        if (!host) missing.push(`${providerEnvPrefix}_SMTP_HOST`);
        if (!user) missing.push(`${providerEnvPrefix}_SMTP_USER`);
        if (!pass) missing.push(`${providerEnvPrefix}_SMTP_PASS`);
        if (!from) missing.push(`${providerEnvPrefix}_SMTP_FROM`);
        console.warn(`[api/email/send] Provider not configured (${providerId}). Missing: ${missing.join(", ")}`);
        return new Response("Provider not configured", { status: 400 });
    }

    const transport = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000
    });

    const results = [] as { to: string; success: boolean; error?: string }[];
    try {
        for (const to of recipients) {
            try {
                await transport.sendMail({ from, to, subject, html, attachments });
                results.push({ to, success: true });
            } catch (err) {
                const message = (err as Error).message;
                console.error(`[api/email/send] Send failed (provider=${providerId}, to=${to}): ${message}`);
                results.push({ to, success: false, error: message });
            }
        }
    } finally {
        // Prevent open sockets (important for Jest / short-lived serverless runs)
        try {
            transport.close();
        } catch {
            // ignore
        }
    }

    return new Response(JSON.stringify({ results }), { status: 200 });
}
