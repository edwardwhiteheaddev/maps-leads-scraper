jest.mock("nodemailer", () => ({
    __esModule: true,
    default: {
        createTransport: jest.fn()
    }
}));

import nodemailer from "nodemailer";

describe("/api/email/send", () => {
    const createTransportMock = nodemailer.createTransport as unknown as jest.Mock;
    const originalEnv = process.env;

    beforeEach(() => {
        jest.clearAllMocks();
        process.env = { ...originalEnv };
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    it("returns 400 if provider is not configured", async () => {
        const { POST } = await import("../app/api/email/send/route");

        const req = new Request("http://localhost:30003/api/email/send", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                providerId: "provider1",
                subject: "Hello",
                body: "<p>Hi</p>",
                recipients: ["a@example.com"],
                attachments: []
            })
        });

        const res = await POST(req as any);
        expect(res.status).toBe(400);
        expect(createTransportMock).not.toHaveBeenCalled();
    });

    it("sends to each recipient when provider is configured", async () => {
        process.env.PROVIDER1_SMTP_HOST = "smtp.example.com";
        process.env.PROVIDER1_SMTP_PORT = "465";
        process.env.PROVIDER1_SMTP_USER = "user@example.com";
        process.env.PROVIDER1_SMTP_PASS = "password";
        process.env.PROVIDER1_SMTP_FROM = "Sender <sender@example.com>";

        const sendMail = jest.fn().mockResolvedValue(undefined);
        createTransportMock.mockReturnValue({ sendMail });

        const { POST } = await import("../app/api/email/send/route");

        const req = new Request("http://localhost:30003/api/email/send", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                providerId: "provider1",
                subject: "Hello",
                body: "<p>Hi</p>",
                recipients: ["a@example.com", "b@example.com"],
                attachments: [{ filename: "x.txt", content: "dGVzdA==", encoding: "base64" }]
            })
        });

        const res = await POST(req as any);
        expect(res.status).toBe(200);

        expect(createTransportMock).toHaveBeenCalledTimes(1);
        expect(createTransportMock).toHaveBeenCalledWith(
            expect.objectContaining({
                host: "smtp.example.com",
                port: 465,
                secure: true,
                auth: { user: "user@example.com", pass: "password" },
                connectionTimeout: 10_000,
                greetingTimeout: 10_000,
                socketTimeout: 20_000
            })
        );
        expect(sendMail).toHaveBeenCalledTimes(2);
        expect(sendMail.mock.calls[0][0]).toMatchObject({
            from: "Sender <sender@example.com>",
            to: "a@example.com",
            subject: "Hello",
            html: "<p>Hi</p>"
        });

        expect(sendMail.mock.calls[1][0]).toMatchObject({
            to: "b@example.com"
        });
    });
});
