import type { Client } from "@libsql/client";
import { randomUUID } from "crypto";
import { getTursoClient } from "./tursoClient";

let schemaEnsuredGlobal = false;

export type RunStatus = "pending" | "running" | "completed" | "failed" | "cancelled";

export type DbRun = {
    id: string;
    userId: string;
    createdAt: number;
    startedAt: number | null;
    finishedAt: number | null;
    status: RunStatus;
    configJson: string;
    statsJson: string | null;
    error: string | null;
};

export type DbLead = {
    id: string;
    runId: string;
    userId: string;
    businessName: string;
    businessCategory: string;
    address: string;
    city: string;
    phone: string;
    email: string;
    websiteUrl: string;
    hoursOfOperation: string;
    crmStatus: "new" | "contacted" | "qualified" | "unqualified" | "converted";
    crmNotes: string;
    createdAt: number;
};

export type NewLeadInput = {
    businessName: string;
    businessCategory: string;
    address: string;
    city: string;
    phone: string;
    email: string;
    websiteUrl: string;
    hoursOfOperation: string;
};

export class TursoRunRepository {
    private client: Client;
    private schemaEnsured = false;

    constructor(client?: Client) {
        this.client = client ?? getTursoClient();
    }

    async ensureSchema(): Promise<void> {
        if (this.schemaEnsured || schemaEnsuredGlobal) return;

        await this.client.execute(
            `CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                started_at INTEGER,
                finished_at INTEGER,
                status TEXT NOT NULL,
                config_json TEXT NOT NULL,
                stats_json TEXT,
                error TEXT
            )`
        );
        await this.client.execute(`CREATE INDEX IF NOT EXISTS idx_runs_user_created ON runs(user_id, created_at DESC)`);

        await this.client.execute(
            `CREATE TABLE IF NOT EXISTS leads (
                id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                business_name TEXT NOT NULL,
                business_category TEXT,
                address TEXT,
                city TEXT,
                phone TEXT,
                email TEXT,
                website_url TEXT,
                hours_of_operation TEXT,
                crm_status TEXT NOT NULL DEFAULT 'new',
                crm_notes TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL
            )`
        );

        // Migrate existing DBs (older schema) to include email.
        try {
            await this.client.execute(`ALTER TABLE leads ADD COLUMN email TEXT`);
        } catch {
            // Column likely already exists; ignore.
        }
        await this.client.execute(`CREATE INDEX IF NOT EXISTS idx_leads_user_created ON leads(user_id, created_at DESC)`);
        await this.client.execute(`CREATE INDEX IF NOT EXISTS idx_leads_run ON leads(run_id)`);

        // Existing DBs may already contain duplicates. Clean them up before adding the unique index.
        // Keep the earliest row per (user_id, phone) and delete the rest.
        // NOTE: relies on SQLite rowid being available (default for normal tables).
        try {
            await this.client.execute(
                `DELETE FROM leads
                                 WHERE phone IS NOT NULL AND phone != ''
                                     AND rowid NOT IN (
                                         SELECT MIN(rowid)
                                         FROM leads
                                         WHERE phone IS NOT NULL AND phone != ''
                                         GROUP BY user_id, phone
                                     )`
            );
        } catch {
            // If this fails for any reason, don't block the app; the unique index creation below may still succeed.
        }

        // Prevent duplicates per user by phone (when phone is present).
        await this.client.execute(
            `CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_user_phone_unique
             ON leads(user_id, phone)
             WHERE phone IS NOT NULL AND phone != ''`
        );

        this.schemaEnsured = true;
        schemaEnsuredGlobal = true;
    }

    async createRun(params: { id: string; userId: string; createdAt: number; configJson: string }): Promise<void> {
        await this.ensureSchema();
        await this.client.execute({
            sql: `INSERT INTO runs (id, user_id, created_at, started_at, finished_at, status, config_json, stats_json, error)
                  VALUES (?, ?, ?, NULL, NULL, 'running', ?, NULL, NULL)`,
            args: [params.id, params.userId, params.createdAt, params.configJson]
        });
    }

    async markRunCompleted(params: { id: string; userId: string; finishedAt: number; statsJson: string | null }): Promise<void> {
        await this.ensureSchema();
        await this.client.execute({
            sql: `UPDATE runs SET status = 'completed', finished_at = ?, stats_json = ? WHERE id = ? AND user_id = ?`,
            args: [params.finishedAt, params.statsJson, params.id, params.userId]
        });
    }

    async markRunFailed(params: { id: string; userId: string; finishedAt: number; error: string }): Promise<void> {
        await this.ensureSchema();
        await this.client.execute({
            sql: `UPDATE runs SET status = 'failed', finished_at = ?, error = ? WHERE id = ? AND user_id = ?`,
            args: [params.finishedAt, params.error, params.id, params.userId]
        });
    }

    async replaceLeadsForRun(params: { runId: string; userId: string; leads: NewLeadInput[] }): Promise<void> {
        await this.ensureSchema();

        await this.client.execute({
            sql: `DELETE FROM leads WHERE run_id = ? AND user_id = ?`,
            args: [params.runId, params.userId]
        });

        const createdAt = Date.now();

        // Avoid duplicates within the same batch.
        const seenPhones = new Set<string>();
        const seenComposite = new Set<string>();

        for (const lead of params.leads) {
            const phone = String(lead.phone || "").trim();
            if (phone) {
                if (seenPhones.has(phone)) continue;
                seenPhones.add(phone);

                const id = randomUUID();
                // Use OR IGNORE so the unique index on (user_id, phone) prevents duplicates across runs.
                await this.client.execute({
                    sql: `INSERT OR IGNORE INTO leads (
                            id, run_id, user_id, business_name, business_category, address, city, phone, email, website_url, hours_of_operation,
                            crm_status, crm_notes, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', '', ?)` ,
                    args: [
                        id,
                        params.runId,
                        params.userId,
                        lead.businessName,
                        lead.businessCategory,
                        lead.address,
                        lead.city,
                        phone,
                        String(lead.email || "").trim(),
                        lead.websiteUrl,
                        lead.hoursOfOperation,
                        createdAt
                    ]
                });
                continue;
            }

            // If no phone is available, fall back to a looser dedupe using name+address+city.
            const nameKey = String(lead.businessName || "").trim().toLowerCase();
            const addrKey = String(lead.address || "").trim().toLowerCase();
            const cityKey = String(lead.city || "").trim().toLowerCase();
            const composite = `${nameKey}|${addrKey}|${cityKey}`;
            if (composite === "||") continue;
            if (seenComposite.has(composite)) continue;
            seenComposite.add(composite);

            const existing = await this.client.execute({
                sql: `SELECT 1 FROM leads
                      WHERE user_id = ?
                        AND lower(business_name) = ?
                        AND lower(address) = ?
                        AND lower(city) = ?
                      LIMIT 1`,
                args: [params.userId, nameKey, addrKey, cityKey]
            });
            if ((existing.rows || []).length > 0) continue;

            const id = randomUUID();
            await this.client.execute({
                sql: `INSERT INTO leads (
                        id, run_id, user_id, business_name, business_category, address, city, phone, email, website_url, hours_of_operation,
                        crm_status, crm_notes, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 'new', '', ?)` ,
                args: [
                    id,
                    params.runId,
                    params.userId,
                    lead.businessName,
                    lead.businessCategory,
                    lead.address,
                    lead.city,
                    String(lead.email || "").trim(),
                    lead.websiteUrl,
                    lead.hoursOfOperation,
                    createdAt
                ]
            });
        }
    }

    async getLeadsByRun(params: { runId: string; userId: string }): Promise<DbLead[]> {
        await this.ensureSchema();
        const res = await this.client.execute({
            sql: `SELECT id, run_id, user_id, business_name, business_category, address, city, phone, email, website_url, hours_of_operation, crm_status, crm_notes, created_at
                  FROM leads WHERE run_id = ? AND user_id = ? ORDER BY created_at ASC`,
            args: [params.runId, params.userId]
        });

        return (res.rows || []).map((r: any) => ({
            id: String(r.id),
            runId: String(r.run_id),
            userId: String(r.user_id),
            businessName: String(r.business_name),
            businessCategory: r.business_category == null ? "" : String(r.business_category),
            address: r.address == null ? "" : String(r.address),
            city: r.city == null ? "" : String(r.city),
            phone: r.phone == null ? "" : String(r.phone),
            email: r.email == null ? "" : String(r.email),
            websiteUrl: r.website_url == null ? "" : String(r.website_url),
            hoursOfOperation: r.hours_of_operation == null ? "" : String(r.hours_of_operation),
            crmStatus: (r.crm_status === "contacted" || r.crm_status === "qualified" || r.crm_status === "unqualified" || r.crm_status === "converted" ? r.crm_status : "new") as any,
            crmNotes: r.crm_notes == null ? "" : String(r.crm_notes),
            createdAt: Number(r.created_at)
        }));
    }

    async listLeadsForUser(params: { userId: string; limit: number }): Promise<DbLead[]> {
        await this.ensureSchema();
        const res = await this.client.execute({
            sql: `SELECT id, run_id, user_id, business_name, business_category, address, city, phone, email, website_url, hours_of_operation, crm_status, crm_notes, created_at
                  FROM leads WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
            args: [params.userId, params.limit]
        });

        return (res.rows || []).map((r: any) => ({
            id: String(r.id),
            runId: String(r.run_id),
            userId: String(r.user_id),
            businessName: String(r.business_name),
            businessCategory: r.business_category == null ? "" : String(r.business_category),
            address: r.address == null ? "" : String(r.address),
            city: r.city == null ? "" : String(r.city),
            phone: r.phone == null ? "" : String(r.phone),
            email: r.email == null ? "" : String(r.email),
            websiteUrl: r.website_url == null ? "" : String(r.website_url),
            hoursOfOperation: r.hours_of_operation == null ? "" : String(r.hours_of_operation),
            crmStatus: (r.crm_status === "contacted" || r.crm_status === "qualified" || r.crm_status === "unqualified" || r.crm_status === "converted" ? r.crm_status : "new") as any,
            crmNotes: r.crm_notes == null ? "" : String(r.crm_notes),
            createdAt: Number(r.created_at)
        }));
    }

    async updateLeadCrm(params: {
        leadId: string;
        userId: string;
        crmStatus: DbLead["crmStatus"];
        crmNotes: string;
    }): Promise<void> {
        await this.ensureSchema();
        await this.client.execute({
            sql: `UPDATE leads SET crm_status = ?, crm_notes = ? WHERE id = ? AND user_id = ?`,
            args: [params.crmStatus, params.crmNotes, params.leadId, params.userId]
        });
    }

    async getLatestRunForUser(params: { userId: string }): Promise<DbRun | null> {
        await this.ensureSchema();
        const res = await this.client.execute({
            sql: `SELECT id, user_id, created_at, started_at, finished_at, status, config_json, stats_json, error
                  FROM runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`,
            args: [params.userId]
        });
        const row = res.rows?.[0] as any;
        if (!row) return null;
        return {
            id: String(row.id),
            userId: String(row.user_id),
            createdAt: Number(row.created_at),
            startedAt: row.started_at == null ? null : Number(row.started_at),
            finishedAt: row.finished_at == null ? null : Number(row.finished_at),
            status: String(row.status) as RunStatus,
            configJson: String(row.config_json),
            statsJson: row.stats_json == null ? null : String(row.stats_json),
            error: row.error == null ? null : String(row.error)
        };
    }

    async deleteRunForUser(params: { runId: string; userId: string }): Promise<void> {
        await this.ensureSchema();
        await this.client.execute({
            sql: `DELETE FROM leads WHERE run_id = ? AND user_id = ?`,
            args: [params.runId, params.userId]
        });
        await this.client.execute({
            sql: `DELETE FROM runs WHERE id = ? AND user_id = ?`,
            args: [params.runId, params.userId]
        });
    }
}

export function getRunRepo(): TursoRunRepository {
    return new TursoRunRepository();
}
