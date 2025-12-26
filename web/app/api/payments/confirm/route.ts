import { NextResponse } from "next/server";
import { requireAuthedUser } from "../../../../server/auth/requirePaidUser";
import { getUserRepo } from "../../../../server/db/tursoUserRepository";

function looksPaid(status: unknown): boolean {
    const s = String(status || "").toLowerCase();
    return ["paid", "succeeded", "success", "completed", "complete", "confirmed"].includes(s);
}

export async function POST(req: Request) {
    try {
        const { userId } = await requireAuthedUser();

        const url = new URL(req.url);
        const sessionId = url.searchParams.get("sessionId") || undefined;

        const apiBase = process.env.DODO_API_BASE;
        const apiKey = process.env.DODO_API_KEY;
        if (!apiBase || !apiKey) {
            return new Response("DoDo Payments not configured", { status: 500 });
        }

        const base = apiBase.replace(/\/+$/, "");

        const repo = getUserRepo();
        const user = await repo.getById(userId);
        if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

        const checkoutId = sessionId || user.lastCheckoutId;
        if (!checkoutId) {
            return new Response("Missing checkout id", { status: 400 });
        }

        const res = await fetch(`${base}/checkouts/${encodeURIComponent(checkoutId)}`, {
            method: "GET",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`
            }
        });

        if (!res.ok) {
            const text = await res.text();
            return new Response(text || "Failed to verify checkout", { status: 502 });
        }

        const data = await res.json();
        const status = data.status ?? data.payment_status ?? data.checkout_status;

        if (!looksPaid(status)) {
            return new Response("Payment not completed", { status: 402 });
        }

        await repo.markPaid({ userId: user.id });
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        const status = Number(err?.status || 500);
        if (status === 401) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        console.error("Payment confirm error", err);
        return NextResponse.json({ error: "Failed to confirm payment" }, { status: 500 });
    }
}
