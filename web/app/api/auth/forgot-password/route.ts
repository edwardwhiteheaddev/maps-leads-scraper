import { createHash, randomBytes } from "crypto";
import nodemailer from "nodemailer";
import { z } from "zod";
import { getUserRepo } from "../../../../server/db/tursoUserRepository";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
    email: z.string().email().transform((s) => s.toLowerCase().trim())
});

function sha256Hex(input: string): string {
    return createHash("sha256").update(input).digest("hex");
}

function getOrigin(req: Request): string {
    const env = process.env.NEXTAUTH_URL;
    if (env && env.startsWith("http")) return env.replace(/\/$/, "");

    const hdr = req.headers.get("origin");
    if (hdr && hdr.startsWith("http")) return hdr.replace(/\/$/, "");

    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3000";
    const proto = req.headers.get("x-forwarded-proto") || "http";
    return `${proto}://${host}`.replace(/\/$/, "");
}

function getResetMailConfig(): {
    host: string;
    user: string;
    pass: string;
    from: string;
    port: number;
} | null {
    const providerId = (process.env.PASSWORD_RESET_PROVIDER_ID || "").trim();
    if (providerId) {
        const prefix = providerId.toUpperCase();
        const host = process.env[`${prefix}_SMTP_HOST`];
        const user = process.env[`${prefix}_SMTP_USER`];
        const pass = process.env[`${prefix}_SMTP_PASS`] ?? process.env[`${prefix}_SMTP_PASSWORD`];
        const from = process.env[`${prefix}_SMTP_FROM`];
        const port = Number(process.env[`${prefix}_SMTP_PORT`] || 587);
        if (host && user && pass && from) return { host, user, pass, from, port };
        return null;
    }

    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS ?? process.env.SMTP_PASSWORD;
    const from = process.env.SMTP_FROM;
    const port = Number(process.env.SMTP_PORT || 587);
    if (host && user && pass && from) return { host, user, pass, from, port };
    return null;
}

export async function POST(req: Request) {
    // Always return 200 so we don't leak whether an email exists.
    let email = "";
    try {
        const parsed = BodySchema.safeParse(await req.json());
        if (!parsed.success) return new Response(JSON.stringify({ ok: true }), { status: 200 });
        email = parsed.data.email;

        const repo = getUserRepo();
        const rawToken = randomBytes(32).toString("hex");
        const tokenHash = sha256Hex(rawToken);
        const expiresAt = Date.now() + 30 * 60 * 1000; // 30 minutes

        const created = await repo.createPasswordResetToken({ email, tokenHash, expiresAt });
        if (!created) return new Response(JSON.stringify({ ok: true }), { status: 200 });

        const mailCfg = getResetMailConfig();
        if (!mailCfg) {
            console.warn("[api/auth/forgot-password] SMTP not configured; password reset email not sent");
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }

        const origin = getOrigin(req);
        const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}`;

        const transport = nodemailer.createTransport({
            host: mailCfg.host,
            port: mailCfg.port,
            secure: mailCfg.port === 465,
            auth: { user: mailCfg.user, pass: mailCfg.pass },
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 20_000
        });

        const subject = "Reset your password";
        const html = `
            <p>You requested a password reset.</p>
            <p><a href="${resetUrl}">Click here to set a new password</a></p>
            <p>This link expires in 30 minutes. If you did not request this, you can ignore this email.</p>
        `.trim();

        try {
            await transport.sendMail({
                from: mailCfg.from,
                to: email,
                subject,
                html
            });
            console.info("[api/auth/forgot-password] Password reset email sent");
        } finally {
            try {
                transport.close();
            } catch {
                // ignore
            }
        }
    } catch {
        console.error("[api/auth/forgot-password] Failed to process request");
        // swallow errors to avoid email enumeration
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
}
