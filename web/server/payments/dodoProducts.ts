let cached: Record<string, string> | null = null;

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function getDodoProducts(): Record<string, string> {
    if (cached) return cached;

    const raw = process.env.DODO_PRODUCTS_JSON;
    if (!raw) {
        cached = {};
        return cached;
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new Error("DODO_PRODUCTS_JSON must be valid JSON");
    }

    if (!isPlainObject(parsed)) {
        throw new Error("DODO_PRODUCTS_JSON must be a JSON object mapping plan -> productId");
    }

    const out: Record<string, string> = {};
    for (const [plan, productId] of Object.entries(parsed)) {
        if (typeof productId !== "string" || !productId.trim()) continue;
        out[String(plan)] = productId.trim();
    }

    cached = out;
    return cached;
}

export function resolveDodoProductId(plan: string): string | undefined {
    const products = getDodoProducts();
    return products[plan];
}

export function getAllowedDodoPlans(): string[] {
    return Object.keys(getDodoProducts()).sort();
}
