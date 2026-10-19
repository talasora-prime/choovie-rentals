import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

// Auth.js with email and password. The Login and account card fills in authorize():
// look the user up in Postgres and check the password hash.
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: { email: { label: "Email" }, password: { label: "Password", type: "password" } },
      authorize: async () => null,
    }),
  ],
  pages: { signIn: "/my-account" },
});
