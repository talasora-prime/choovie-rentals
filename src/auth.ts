import NextAuth, { type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { decode as defaultDecode, encode as defaultEncode } from "next-auth/jwt";
import { authenticate } from "@/lib/auth/users";
import { jwtMaxAgeSeconds, REMEMBER_MAX_AGE_SECONDS } from "@/lib/auth/session-duration";

declare module "next-auth" {
  interface Session {
    user: { id: string; username: string } & DefaultSession["user"];
  }
  interface User {
    username?: string;
    remember?: boolean;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    username?: string;
    remember?: boolean;
  }
}

if (process.env.NODE_ENV === "development" && !process.env.AUTH_SECRET) {
  process.env.AUTH_SECRET = "choovie-local-development-secret";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt", maxAge: REMEMBER_MAX_AGE_SECONDS },
  jwt: {
    maxAge: REMEMBER_MAX_AGE_SECONDS,
    async encode(params) {
      const remember = Boolean(params.token?.remember);
      return defaultEncode({ ...params, maxAge: jwtMaxAgeSeconds(remember) });
    },
    async decode(params) {
      return defaultDecode(params);
    },
  },
  providers: [
    Credentials({
      credentials: {
        identifier: { label: "Username or email" },
        password: { label: "Password", type: "password" },
        remember: { label: "Remember me" },
      },
      authorize: async (credentials) => {
        const identifier = String(credentials?.identifier ?? "");
        const password = String(credentials?.password ?? "");
        const user = await authenticate(identifier, password);
        if (!user) return null;
        return {
          id: user.id,
          email: user.email,
          name: user.name ?? user.username,
          username: user.username,
          remember: credentials?.remember === "1",
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.username = user.username;
        token.remember = Boolean(user.remember);
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.sub ?? "";
      session.user.username = typeof token.username === "string" ? token.username : "";
      return session;
    },
  },
  pages: { signIn: "/my-account" },
});
