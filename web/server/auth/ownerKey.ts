import { createHash } from "crypto";

export function computeOwnerKey(userIdOrEmail: string): string {
    return createHash("sha256").update(String(userIdOrEmail)).digest("hex").slice(0, 24);
}
