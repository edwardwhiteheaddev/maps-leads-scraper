import { getServerSession } from "next-auth";
import { authOptions } from "../../app/api/auth/[...nextauth]/route";
import { getUserRepo } from "../db/tursoUserRepository";
import { userIsPaid } from "../domain/user";
import { computeOwnerKey } from "./ownerKey";

export type PaidUserContext = {
    session: any;
    user: { id: string; email: string; paidAt: number | null; storageMode: "cloud" | "download" };
    ownerKey: string;
};

export async function requirePaidUser(): Promise<PaidUserContext> {
    const session = (await getServerSession(authOptions as any)) as any;
    const email = session?.user?.email;

    if (!email) {
        throw Object.assign(new Error("Unauthorized"), { status: 401 });
    }

    const repo = getUserRepo();
    const user = await repo.getByEmail(String(email));

    if (!user) {
        throw Object.assign(new Error("Unauthorized"), { status: 401 });
    }

    if (!userIsPaid(user)) {
        throw Object.assign(new Error("Payment required"), { status: 402 });
    }

    return {
        session,
        user: { id: user.id, email: user.email, paidAt: user.paidAt, storageMode: user.storageMode },
        ownerKey: computeOwnerKey(user.id)
    };
}

export async function requireAuthedUser(): Promise<{ session: any; userId: string; email: string; ownerKey: string }> {
    const session = (await getServerSession(authOptions as any)) as any;
    const email = session?.user?.email;
    const userIdFromToken = session?.user?.id;

    if (!email && !userIdFromToken) {
        throw Object.assign(new Error("Unauthorized"), { status: 401 });
    }

    const repo = getUserRepo();
    const user = email ? await repo.getByEmail(String(email)) : null;

    const stableId = user?.id || String(userIdFromToken || email);

    return {
        session,
        userId: stableId,
        email: String(email || user?.email || ""),
        ownerKey: computeOwnerKey(stableId)
    };
}
