import bcrypt from "bcryptjs";
import { createHash } from "crypto";
import { z } from "zod";
import { getUserRepo } from "../../../../server/db/tursoUserRepository";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
    token: z.string().min(10),
    password: z.string().min(8)
});

function sha256Hex(input: string): string {
    return createHash("sha256").update(input).digest("hex");
}

export async function POST(req: Request) {
    try {
        const body = BodySchema.parse(await req.json());
        const tokenHash = sha256Hex(body.token);

        const repo = getUserRepo();
        const consumed = await repo.consumePasswordResetToken({ tokenHash });
        if (!consumed) {
            return new Response("Invalid or expired reset link", { status: 400 });
        }

        const passwordHash = await bcrypt.hash(body.password, 12);
        await repo.setPasswordHashByUserId({ userId: consumed.userId, passwordHash });

        return new Response(JSON.stringify({ ok: true }), { status: 200 });
    } catch (err: any) {
        if (err?.name === "ZodError") {
            return new Response("Invalid input", { status: 400 });
        }
        return new Response("Failed to reset password", { status: 500 });
    }
}
