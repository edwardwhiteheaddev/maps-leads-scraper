import type { Client } from "@libsql/client";
import { randomUUID } from "crypto";
import type { StorageMode, User } from "../domain/user";
import type { UserRepository } from "./repositories";
import { getTursoClient } from "./tursoClient";

type DbUserRow = {
    id: string;
    email: string;
    password_hash: string;
    created_at: number;
    paid_at: number | null;
    last_checkout_id: string | null;
    storage_mode?: string | null;
};

function rowToUser(row: DbUserRow): User {
    return {
        id: row.id,
        email: row.email,
        createdAt: row.created_at,
        paidAt: row.paid_at,
        lastCheckoutId: row.last_checkout_id,
        storageMode: (row.storage_mode === "download" ? "download" : "cloud") as StorageMode
    };
}

export class TursoUserRepository implements UserRepository {
    private client: Client;
    private schemaEnsured = false;

    constructor(client?: Client) {
        this.client = client ?? getTursoClient();
    }

    async ensureSchema(): Promise<void> {
        if (this.schemaEnsured) return;

        await this.client.execute(
            `CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                paid_at INTEGER,
                last_checkout_id TEXT,
                storage_mode TEXT NOT NULL DEFAULT 'cloud'
            )`
        );

        // Back-compat for existing DBs created before storage_mode existed.
        try {
            await this.client.execute(`ALTER TABLE users ADD COLUMN storage_mode TEXT NOT NULL DEFAULT 'cloud'`);
        } catch {
            // ignore (already exists)
        }

        await this.client.execute(`CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`);

        await this.client.execute(
            `CREATE TABLE IF NOT EXISTS password_reset_tokens (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                token_hash TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                expires_at INTEGER NOT NULL,
                used_at INTEGER
            )`
        );
        await this.client.execute(`CREATE INDEX IF NOT EXISTS idx_prt_token_hash ON password_reset_tokens(token_hash)`);
        await this.client.execute(`CREATE INDEX IF NOT EXISTS idx_prt_user_id ON password_reset_tokens(user_id)`);
        await this.client.execute(`CREATE INDEX IF NOT EXISTS idx_prt_expires_at ON password_reset_tokens(expires_at)`);

        this.schemaEnsured = true;
    }

    async getByEmail(email: string): Promise<User | null> {
        await this.ensureSchema();
        const res = await this.client.execute({
            sql: `SELECT id, email, password_hash, created_at, paid_at, last_checkout_id, storage_mode FROM users WHERE email = ? LIMIT 1`,
            args: [email]
        });
        const row = res.rows?.[0] as any;
        if (!row) return null;
        return rowToUser({
            id: String(row.id),
            email: String(row.email),
            password_hash: String(row.password_hash),
            created_at: Number(row.created_at),
            paid_at: row.paid_at === null || row.paid_at === undefined ? null : Number(row.paid_at),
            last_checkout_id: row.last_checkout_id === null || row.last_checkout_id === undefined ? null : String(row.last_checkout_id),
            storage_mode: row.storage_mode === null || row.storage_mode === undefined ? "cloud" : String(row.storage_mode)
        });
    }

    async getPasswordHashByEmail(email: string): Promise<string | null> {
        await this.ensureSchema();
        const res = await this.client.execute({
            sql: `SELECT password_hash FROM users WHERE email = ? LIMIT 1`,
            args: [email]
        });
        const row = res.rows?.[0] as any;
        return row?.password_hash ? String(row.password_hash) : null;
    }

    async setPasswordHashByUserId(params: { userId: string; passwordHash: string }): Promise<void> {
        await this.ensureSchema();
        await this.client.execute({
            sql: `UPDATE users SET password_hash = ? WHERE id = ?`,
            args: [params.passwordHash, params.userId]
        });
    }

    async createPasswordResetToken(params: {
        email: string;
        tokenHash: string;
        expiresAt: number;
        createdAt?: number;
    }): Promise<{ userId: string } | null> {
        await this.ensureSchema();

        const email = params.email.toLowerCase().trim();
        const user = await this.getByEmail(email);
        if (!user) return null;

        const now = params.createdAt ?? Date.now();
        // Best-effort cleanup to keep the table small.
        try {
            await this.client.execute({
                sql: `DELETE FROM password_reset_tokens WHERE user_id = ? AND (used_at IS NOT NULL OR expires_at <= ?)`,
                args: [user.id, now]
            });
        } catch {
            // ignore
        }

        const id = randomUUID();
        await this.client.execute({
            sql: `INSERT INTO password_reset_tokens (id, user_id, token_hash, created_at, expires_at, used_at)
                  VALUES (?, ?, ?, ?, ?, NULL)`,
            args: [id, user.id, params.tokenHash, now, params.expiresAt]
        });
        return { userId: user.id };
    }

    async consumePasswordResetToken(params: {
        tokenHash: string;
        usedAt?: number;
        now?: number;
    }): Promise<{ userId: string } | null> {
        await this.ensureSchema();
        const usedAt = params.usedAt ?? Date.now();
        const now = params.now ?? usedAt;

        const res = await this.client.execute({
            sql: `UPDATE password_reset_tokens
                  SET used_at = ?
                  WHERE token_hash = ?
                    AND used_at IS NULL
                    AND expires_at > ?
                  RETURNING user_id`,
            args: [usedAt, params.tokenHash, now]
        });

        const row = res.rows?.[0] as any;
        if (!row?.user_id) return null;
        const userId = String(row.user_id);

        // Best-effort: invalidate other outstanding tokens for the same user.
        try {
            await this.client.execute({
                sql: `DELETE FROM password_reset_tokens WHERE user_id = ? AND (used_at IS NULL OR used_at <= ?)`,
                args: [userId, usedAt]
            });
        } catch {
            // ignore
        }

        return { userId };
    }

    async getById(id: string): Promise<User | null> {
        await this.ensureSchema();
        const res = await this.client.execute({
            sql: `SELECT id, email, password_hash, created_at, paid_at, last_checkout_id, storage_mode FROM users WHERE id = ? LIMIT 1`,
            args: [id]
        });
        const row = res.rows?.[0] as any;
        if (!row) return null;
        return rowToUser({
            id: String(row.id),
            email: String(row.email),
            password_hash: String(row.password_hash),
            created_at: Number(row.created_at),
            paid_at: row.paid_at === null || row.paid_at === undefined ? null : Number(row.paid_at),
            last_checkout_id: row.last_checkout_id === null || row.last_checkout_id === undefined ? null : String(row.last_checkout_id),
            storage_mode: row.storage_mode === null || row.storage_mode === undefined ? "cloud" : String(row.storage_mode)
        });
    }

    async create(params: { email: string; passwordHash: string }): Promise<User> {
        await this.ensureSchema();
        const id = randomUUID();
        const createdAt = Date.now();

        const storageMode: StorageMode = "cloud";

        await this.client.execute({
            sql: `INSERT INTO users (id, email, password_hash, created_at, paid_at, last_checkout_id, storage_mode) VALUES (?, ?, ?, ?, NULL, NULL, ?)`,
            args: [id, params.email, params.passwordHash, createdAt, storageMode]
        });

        return { id, email: params.email, createdAt, paidAt: null, lastCheckoutId: null, storageMode };
    }

    async setStorageMode(params: { userId: string; storageMode: StorageMode }): Promise<void> {
        await this.ensureSchema();
        await this.client.execute({
            sql: `UPDATE users SET storage_mode = ? WHERE id = ?`,
            args: [params.storageMode, params.userId]
        });
    }

    async setLastCheckoutId(params: { userId: string; checkoutId: string }): Promise<void> {
        await this.ensureSchema();
        await this.client.execute({
            sql: `UPDATE users SET last_checkout_id = ? WHERE id = ?`,
            args: [params.checkoutId, params.userId]
        });
    }

    async markPaid(params: { userId: string; paidAt?: number }): Promise<void> {
        await this.ensureSchema();
        await this.client.execute({
            sql: `UPDATE users SET paid_at = ? WHERE id = ?`,
            args: [params.paidAt ?? Date.now(), params.userId]
        });
    }
}

export function getUserRepo(): UserRepository {
    return new TursoUserRepository();
}
