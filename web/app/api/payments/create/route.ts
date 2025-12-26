import type { NextRequest } from "next/server";
import { requireAuthedUser } from "../../../../server/auth/requirePaidUser";
import { getUserRepo } from "../../../../server/db/tursoUserRepository";
import { getAllowedDodoPlans, resolveDodoProductId } from "../../../../server/payments/dodoProducts";

const DEFAULT_PAYMENT_METHODS = ["credit", "debit"];

export async function POST(req: NextRequest) {
    let userId = "";
    let authedEmail = "";
    try {
        ({ userId, email: authedEmail } = await requireAuthedUser());
    } catch (err: any) {
        const status = Number(err?.status || 500);
        if (status === 401) return new Response("Unauthorized", { status: 401 });
        return new Response("Internal error", { status: 500 });
    }

    const body = await req.json();
    const {
        plan,
        planProductId,
        quantity = 1,
        successUrl,
        cancelUrl,
        customerEmail,
        currency,
        metadata
    } = body ?? {};

    const resolvedProductId = typeof plan === "string" ? resolveDodoProductId(plan) : undefined;
    const effectiveProductId = resolvedProductId ?? (planProductId ? String(planProductId) : "");

    if (!effectiveProductId) {
        const allowedPlans = getAllowedDodoPlans();
        if (typeof plan === "string" && plan.trim()) {
            return new Response(
                allowedPlans.length
                    ? `Invalid plan. Allowed: ${allowedPlans.join(", ")}`
                    : "Invalid plan",
                { status: 400 }
            );
        }
        return new Response("plan is required", { status: 400 });
    }

    const apiBase = process.env.DODO_API_BASE;
    const apiKey = process.env.DODO_API_KEY;

    if (!apiBase || !apiKey) {
        return new Response("DoDo Payments not configured", { status: 500 });
    }

    const payload = {
        product_cart: [
            {
                product_id: String(effectiveProductId),
                quantity: Number(quantity) || 1
            }
        ],
        allowed_payment_method_types: DEFAULT_PAYMENT_METHODS,
        confirm: false,
        return_url: successUrl ?? cancelUrl,
        billing_currency: currency,
        customer: undefined as any,
        metadata
    };

    const repo = getUserRepo();
    const dbUser = !authedEmail ? await repo.getById(userId).catch(() => null) : null;
    const effectiveCustomerEmail = String(customerEmail || authedEmail || dbUser?.email || "").trim();
    if (!effectiveCustomerEmail) {
        return new Response(
            "Customer email is required to start checkout",
            { status: 400 }
        );
    }

    const nameFromEmail = effectiveCustomerEmail.split("@")[0] || "Customer";
    payload.customer = { email: effectiveCustomerEmail, name: nameFromEmail };

    const base = apiBase.replace(/\/+$/, "");
    const res = await fetch(`${base}/checkouts`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload)
    });

    if (!res.ok) {
        const text = await res.text();
        return new Response(text || "Failed to create checkout session", { status: res.status });
    }

    const data = await res.json();

    try {
        const checkoutId = String(data.session_id ?? data.id ?? "");
        if (checkoutId) {
            await repo.setLastCheckoutId({ userId, checkoutId });
        }
    } catch {
        // If persisting fails, still allow checkout to proceed.
    }

    return new Response(
        JSON.stringify({
            sessionId: data.session_id ?? data.id,
            checkoutUrl: data.checkout_url ?? data.url
        }),
        { status: 200 }
    );
}
