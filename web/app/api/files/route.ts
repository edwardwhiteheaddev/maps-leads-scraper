import fs from "fs";
import path from "path";
import { requirePaidUser } from "../../../server/auth/requirePaidUser";

export async function GET(req: Request) {
    const url = new URL(req.url);
    const fileParam = url.searchParams.get("path");
    if (!fileParam) return new Response("Missing path", { status: 400 });

    let ownerKey: string;
    try {
        ({ ownerKey } = await requirePaidUser());
    } catch (err: any) {
        const status = Number(err?.status || 500);
        if (status === 401) return new Response("Unauthorized", { status: 401 });
        if (status === 402) return new Response("Payment required", { status: 402 });
        return new Response("Internal error", { status: 500 });
    }

    // Runs are stored under the Next.js project folder.
    // We accept either "<runId>/file" or "runs/<ownerKey>/<runId>/file".
    // Scraper emits Windows paths ("runs\\...") so normalize to forward slashes first.
    const runsRoot = path.resolve(process.cwd(), "runs");
    const normalizedInput = fileParam
        .replace(/\\/g, "/")
        .replace(/^\/+/, "")
        .replace(/^\.\/+/, "")
        .replace(/^runs\//, "");

    // Enforce per-user isolation: file must live under runs/<ownerKey>/...
    // Back-compat: if the caller passed "<runId>/file", automatically scope it to this user.
    const scopedPosix = normalizedInput.startsWith(`${ownerKey}/`) ? normalizedInput : `${ownerKey}/${normalizedInput}`;
    const scopedParts = scopedPosix.split("/").filter(Boolean);
    const filePath = path.resolve(runsRoot, ...scopedParts);

    const rel = path.relative(runsRoot, filePath);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
        return new Response("Forbidden", { status: 403 });
    }
    if (!fs.existsSync(filePath)) {
        return new Response("Not found", { status: 404 });
    }
    const stat = fs.statSync(filePath);
    const stream = fs.createReadStream(filePath);

    const ext = path.extname(filePath).toLowerCase();
    const contentType =
        ext === ".csv"
            ? "text/csv; charset=utf-8"
            : ext === ".json"
                ? "application/json; charset=utf-8"
                : ext === ".xlsx"
                    ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    : ext === ".zip"
                        ? "application/zip"
                        : "application/octet-stream";

    return new Response(stream as any, {
        status: 200,
        headers: {
            "Content-Length": String(stat.size),
            "Content-Type": contentType
        }
    });
}
