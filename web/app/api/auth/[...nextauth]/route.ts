import bcrypt from "bcryptjs";
import NextAuth, { type NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getUserRepo } from "../../../../server/db/tursoUserRepository";

export const authOptions: NextAuthOptions = {
    pages: {
        signIn: "/login"
    },
    providers: [
        Credentials({
            name: "Credentials",
            credentials: {
                email: { label: "Email", type: "text" },
                password: { label: "Password", type: "password" }
            },
            authorize: async (credentials) => {
                const email = credentials?.email?.toLowerCase().trim();
                const password = credentials?.password;
                if (!email || !password) return null;

                const repo = getUserRepo();
                const user = await repo.getByEmail(email);
                if (!user) return null;

                const hash = await repo.getPasswordHashByEmail(email);
                if (!hash) return null;

                const ok = await bcrypt.compare(password, hash);
                if (!ok) return null;

                return {
                    id: user.id,
                    email: user.email,
                    paid: Boolean(user.paidAt),
                    storageMode: user.storageMode
                } as any;
            }
        })
    ],
    session: { strategy: "jwt" as const },
    callbacks: {
        async jwt({ token, user }) {
            if (user) {
                (token as any).uid = (user as any).id;
                (token as any).paid = Boolean((user as any).paid);
                (token as any).storageMode = (user as any).storageMode === "download" ? "download" : "cloud";
            }

            // Keep `paid` in sync with the DB so payment confirmation immediately unlocks the app
            // without requiring the user to sign out/in.
            try {
                const uid = String((token as any).uid || token.sub || "");
                if (uid) {
                    (token as any).uid = uid;
                    const repo = getUserRepo();
                    const dbUser = await repo.getById(uid);
                    if (dbUser) {
                        (token as any).paid = Boolean(dbUser.paidAt);
                        (token as any).storageMode = dbUser.storageMode === "download" ? "download" : "cloud";
                    }
                }
            } catch {
                // If the DB is unavailable, fall back to existing token state.
            }

            return token;
        },
        async session({ session, token }) {
            if (session?.user) {
                (session.user as any).id = (token as any).uid;
                (session.user as any).paid = Boolean((token as any).paid);
                (session.user as any).storageMode = (token as any).storageMode === "download" ? "download" : "cloud";
            }
            return session;
        }
    }
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };

