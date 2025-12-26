export type UserId = string;

export type StorageMode = "cloud" | "download";

export type User = {
    id: UserId;
    email: string;
    createdAt: number;
    paidAt: number | null;
    lastCheckoutId: string | null;
    storageMode: StorageMode;
};

export type NewUserInput = {
    email: string;
    passwordHash: string;
};

export function userIsPaid(user: Pick<User, "paidAt">): boolean {
    return Boolean(user.paidAt);
}
