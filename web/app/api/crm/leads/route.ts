import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePaidUser } from "../../../../server/auth/requirePaidUser";
import { getRunRepo } from "../../../../server/db/tursoRunRepository";

export const dynamic = "force-dynamic";

const UpdateSchema = z.object({
    leadId: z.string().min(1),
    crmStatus: z.enum(["new", "contacted", "qualified", "unqualified", "converted"]),
    crmNotes: z.string().max(4000).optional().default("")
});

export async function GET(req: Request) {
    const url = new URL(req.url);
    const limit = Math.max(1, Math.min(5000, Number(url.searchParams.get("limit") || "500")));

    let userId: string;
    let storageMode: "cloud" | "download";
    try {
        const ctx = await requirePaidUser();
        userId = ctx.user.id;
        storageMode = ctx.user.storageMode;
    } catch (err: any) {
        const status = Number(err?.status || 500);
        if (status === 401) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        if (status === 402) return NextResponse.json({ error: "Payment required" }, { status: 402 });
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }

    if (storageMode !== "cloud") {
        return NextResponse.json({ error: "CRM is only available when Cloud storage is enabled" }, { status: 403 });
    }

    const repo = getRunRepo();
    const leads = await repo.listLeadsForUser({ userId, limit });

    return NextResponse.json({ leads });
}

export async function PATCH(req: Request) {
    let userId: string;
    let storageMode: "cloud" | "download";
    try {
        const ctx = await requirePaidUser();
        userId = ctx.user.id;
        storageMode = ctx.user.storageMode;
    } catch (err: any) {
        const status = Number(err?.status || 500);
        if (status === 401) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        if (status === 402) return NextResponse.json({ error: "Payment required" }, { status: 402 });
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }

    if (storageMode !== "cloud") {
        return NextResponse.json({ error: "CRM is only available when Cloud storage is enabled" }, { status: 403 });
    }

    const body = await req.json();
    const parsed = UpdateSchema.parse(body);

    const repo = getRunRepo();
    await repo.updateLeadCrm({
        leadId: parsed.leadId,
        userId,
        crmStatus: parsed.crmStatus,
        crmNotes: parsed.crmNotes || ""
    });

    return NextResponse.json({ ok: true });
}
