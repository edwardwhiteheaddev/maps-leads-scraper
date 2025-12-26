import fs from "fs";
import path from "path";

function parseEnvValue(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return "";

    // Strip surrounding single/double quotes.
    if (
        (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
        return trimmed.slice(1, -1);
    }

    return trimmed;
}

export function loadEnvFile(filePath: string): void {
    if (!fs.existsSync(filePath)) return;

    const content = fs.readFileSync(filePath, "utf8");
    for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;

        const eqIdx = trimmed.indexOf("=");
        if (eqIdx <= 0) continue;

        const key = trimmed.slice(0, eqIdx).trim();
        const value = parseEnvValue(trimmed.slice(eqIdx + 1));

        if (!key) continue;
        // Do not overwrite env vars already set by the runner.
        if (process.env[key] === undefined) process.env[key] = value;
    }
}

export function loadEnvLocal(): void {
    loadEnvFile(path.join(process.cwd(), ".env.local"));
}
