jest.mock("nodemailer", () => ({
    __esModule: true,
    default: {
        createTransport: jest.fn()
    }
}));

jest.mock("../server/db/tursoUserRepository", () => ({
    __esModule: true,
    getUserRepo: jest.fn()
}));

import nodemailer from "nodemailer";
import { getUserRepo } from "../server/db/tursoUserRepository";

describe("/api/auth/forgot-password email behavior", () => {
    const createTransportMock = nodemailer.createTransport as unknown as jest.Mock;
    const getUserRepoMock = getUserRepo as unknown as jest.Mock;

    const originalEnv = process.env;

    beforeEach(() => {
        jest.clearAllMocks();
        process.env = { ...originalEnv };
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    it("sends reset email when provider SMTP env is configured", async () => {
        process.env.NEXTAUTH_URL = "http://localhost:30003";
        process.env.PASSWORD_RESET_PROVIDER_ID = "provider1";
        process.env.PROVIDER1_SMTP_HOST = "smtp.example.com";
        process.env.PROVIDER1_SMTP_PORT = "587";
        process.env.PROVIDER1_SMTP_USER = "user@example.com";
        process.env.PROVIDER1_SMTP_PASS = "password";
        process.env.PROVIDER1_SMTP_FROM = "Sender <sender@example.com>";

        const repo = {
            createPasswordResetToken: jest.fn().mockResolvedValue(true)
        };
        getUserRepoMock.mockReturnValue(repo);

        const sendMail = jest.fn().mockResolvedValue(undefined);
        createTransportMock.mockReturnValue({ sendMail });

        const { POST } = await import("../app/api/auth/forgot-password/route");

        const req = new Request("http://localhost:30003/api/auth/forgot-password", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                origin: "http://localhost:30003"
            },
            body: JSON.stringify({ email: "Test@Example.com" })
        });

        const res = await POST(req);
        expect(res.status).toBe(200);

        expect(repo.createPasswordResetToken).toHaveBeenCalledTimes(1);
        const args = repo.createPasswordResetToken.mock.calls[0][0];
        expect(args.email).toBe("test@example.com");
        expect(typeof args.tokenHash).toBe("string");
        expect(args.tokenHash).toHaveLength(64);
        expect(typeof args.expiresAt).toBe("number");

        expect(createTransportMock).toHaveBeenCalledTimes(1);
        expect(createTransportMock).toHaveBeenCalledWith(
            expect.objectContaining({
                host: "smtp.example.com",
                port: 587,
                secure: false,
                auth: { user: "user@example.com", pass: "password" },
                connectionTimeout: 10_000,
                greetingTimeout: 10_000,
                socketTimeout: 20_000
            })
        );

        expect(sendMail).toHaveBeenCalledTimes(1);
        const mailArgs = sendMail.mock.calls[0][0];
        expect(mailArgs.from).toBe("Sender <sender@example.com>");
        expect(mailArgs.to).toBe("test@example.com");
        expect(mailArgs.subject).toBe("Reset your password");
        expect(mailArgs.html).toContain("/reset-password?token=");
        expect(mailArgs.html).toContain("http://localhost:30003/reset-password?token=");
    });

    it("does not attempt to send when SMTP env is missing (still returns 200)", async () => {
        process.env.NEXTAUTH_URL = "http://localhost:30003";

        const repo = {
            createPasswordResetToken: jest.fn().mockResolvedValue(true)
        };
        getUserRepoMock.mockReturnValue(repo);

        const { POST } = await import("../app/api/auth/forgot-password/route");

        const req = new Request("http://localhost:30003/api/auth/forgot-password", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: "test@example.com" })
        });

        const res = await POST(req);
        expect(res.status).toBe(200);

        expect(repo.createPasswordResetToken).toHaveBeenCalledTimes(1);
        expect(createTransportMock).not.toHaveBeenCalled();
    });

    it("does not attempt to send when user email is not found (token not created)", async () => {
        process.env.NEXTAUTH_URL = "http://localhost:30003";
        process.env.PASSWORD_RESET_PROVIDER_ID = "provider1";
        process.env.PROVIDER1_SMTP_HOST = "smtp.example.com";
        process.env.PROVIDER1_SMTP_USER = "user@example.com";
        process.env.PROVIDER1_SMTP_PASS = "password";
        process.env.PROVIDER1_SMTP_FROM = "Sender <sender@example.com>";

        const repo = {
            createPasswordResetToken: jest.fn().mockResolvedValue(false)
        };
        getUserRepoMock.mockReturnValue(repo);

        const { POST } = await import("../app/api/auth/forgot-password/route");

        const req = new Request("http://localhost:30003/api/auth/forgot-password", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: "test@example.com" })
        });

        const res = await POST(req);
        expect(res.status).toBe(200);

        expect(repo.createPasswordResetToken).toHaveBeenCalledTimes(1);
        expect(createTransportMock).not.toHaveBeenCalled();
    });
});
