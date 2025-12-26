import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserRepo } from "../../../../server/db/tursoUserRepository";

const RegisterSchema = z.object({
    email: z.string().email(),
    password: z.string().min(8).max(128)
});

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { email, password } = RegisterSchema.parse(body);

        const repo = getUserRepo();
        const existing = await repo.getByEmail(email);
        if (existing) {
            return NextResponse.json({ error: "Email already registered" }, { status: 409 });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const user = await repo.create({ email, passwordHash });

        return NextResponse.json({ id: user.id, email: user.email }, { status: 201 });
    } catch (err) {
        if (err instanceof z.ZodError) {
            return NextResponse.json({ error: "Invalid input", details: err.flatten() }, { status: 400 });
        }
        console.error("Register error", err);
        return NextResponse.json({ error: "Failed to register" }, { status: 500 });
    }
}
