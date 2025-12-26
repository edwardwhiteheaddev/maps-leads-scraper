import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthedUser } from "../../../../server/auth/requirePaidUser";
import { getUserRepo } from "../../../../server/db/tursoUserRepository";

export const dynamic = "force-dynamic";

const UpdateSchema = z.object({
    storageMode: z.enum(["cloud", "download"])
});

export async function GET() {
    try {
        const { userId } = await requireAuthedUser();
        const repo = getUserRepo();
        const user = await repo.getById(userId);
        if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        return NextResponse.json({ storageMode: user.storageMode });
    } catch (err: any) {
        const status = Number(err?.status || 500);
        if (status === 401) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const { userId } = await requireAuthedUser();
        const body = await req.json();
        const { storageMode } = UpdateSchema.parse(body);

        const repo = getUserRepo();
        await repo.setStorageMode({ userId, storageMode });

        return NextResponse.json({ ok: true, storageMode });
    } catch (err: any) {
        if (err?.name === "ZodError") {
            return NextResponse.json({ error: "Invalid input" }, { status: 400 });
        }
        const status = Number(err?.status || 500);
        if (status === 401) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
}
