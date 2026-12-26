import NextAuth, { CredentialsSignin, type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { decode as defaultDecode, encode as defaultEncode } from "next-auth/jwt";
import { allowLogin, forgetLoginTries, rememberHome } from "@/lib/auth/limits";
import { authenticate } from "@/lib/auth/users";
import { jwtMaxAgeSeconds, REMEMBER_MAX_AGE_SECONDS } from "@/lib/auth/session-duration";

declare module "next-auth" {
  interface Session {
    /**
     * `version` must match users.session_version, and `loginId` must not be in ended_logins. src/lib/account/member.ts checks both.
     * `loginEnds` is when the cookie expires, in seconds.
     */
    user: { id: string; username: string; version: number; loginId: string; loginEnds: number; remember: boolean } & DefaultSession["user"];
  }
  interface User {
    username?: string;
    remember?: boolean;
    version?: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    username?: string;
    remember?: boolean;
    version?: number;
    loginId?: string;
  }
}

if (process.env.NODE_ENV === "development" && !process.env.AUTH_SECRET) {
  process.env.AUTH_SECRET = "choovie-local-development-secret";
}

class TooManyTries extends CredentialsSignin {
  code = "too_many";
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
      authorize: async (credentials, request) => {
        const identifier = String(credentials?.identifier ?? "");
        const password = String(credentials?.password ?? "");
        if (!(await allowLogin(identifier, request.headers))) throw new TooManyTries();
        const user = await authenticate(identifier, password);
        if (!user) return null;
        await forgetLoginTries(identifier, request.headers);
        await rememberHome(user, request.headers);
        return {
          id: user.id,
          email: user.email,
          name: user.name ?? user.username,
          username: user.username,
          version: user.sessionVersion,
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
        token.version = user.version;
        token.loginId = crypto.randomUUID();
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.sub ?? "";
      session.user.username = typeof token.username === "string" ? token.username : "";
      session.user.version = typeof token.version === "number" ? token.version : -1;
      session.user.loginId = typeof token.loginId === "string" ? token.loginId : "";
      session.user.loginEnds = token.exp ?? 0;
      session.user.remember = Boolean(token.remember);
      return session;
    },
  },
  pages: { signIn: "/my-account" },
});
