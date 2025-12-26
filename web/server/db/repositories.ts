import type { User, UserId } from "../domain/user";

export interface UserRepository {
    ensureSchema(): Promise<void>;

    getByEmail(email: string): Promise<User | null>;
    getById(id: UserId): Promise<User | null>;

    getPasswordHashByEmail(email: string): Promise<string | null>;

    setPasswordHashByUserId(params: { userId: UserId; passwordHash: string }): Promise<void>;

    createPasswordResetToken(params: {
        email: string;
        tokenHash: string;
        expiresAt: number;
        createdAt?: number;
    }): Promise<{ userId: UserId } | null>;

    consumePasswordResetToken(params: {
        tokenHash: string;
        usedAt?: number;
        now?: number;
    }): Promise<{ userId: UserId } | null>;

    create(params: { email: string; passwordHash: string }): Promise<User>;

    setStorageMode(params: { userId: UserId; storageMode: "cloud" | "download" }): Promise<void>;

    setLastCheckoutId(params: { userId: UserId; checkoutId: string }): Promise<void>;
    markPaid(params: { userId: UserId; paidAt?: number }): Promise<void>;
}
