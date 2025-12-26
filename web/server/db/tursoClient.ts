import { createClient, type Client } from "@libsql/client";

declare global {
    // eslint-disable-next-line no-var
    var __mapsLeadsTursoClient: Client | undefined;
}

export function getTursoClient(): Client {
    if (globalThis.__mapsLeadsTursoClient) return globalThis.__mapsLeadsTursoClient;

    const url = process.env.TURSO_DATABASE_URL;
    const authToken = process.env.TURSO_AUTH_TOKEN;

    if (!url) {
        throw new Error("Missing TURSO_DATABASE_URL env var");
    }

    globalThis.__mapsLeadsTursoClient = createClient({
        url,
        authToken
    });

    return globalThis.__mapsLeadsTursoClient;
}
