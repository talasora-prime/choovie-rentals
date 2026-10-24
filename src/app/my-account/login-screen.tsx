import { planBySlug, dollars } from "@/lib/plans";
import type { FormState } from "@/lib/account/form-state";
import { authHref } from "./auth-links";
import { CompactAuth } from "./compact-auth";
import { LoginForm } from "./login-form";

export function LoginScreen({
  plan,
  nextPath,
  action,
}: {
  plan: string | null;
  nextPath: string;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const selected = planBySlug(plan);
  const slug = selected?.slug ?? null;
  const registerHref = authHref("/my-account/register", slug, nextPath);
  return (
    <CompactAuth
      mode="login"
      plan={slug}
      nextPath={nextPath}
      heading="Welcome back"
      lede="Log in to your Choovie account."
      notice={
        selected ? (
          <p>
            Selected plan: {selected.name} ({dollars(selected.priceCents)}/month). It stays with this account after you sign in.
          </p>
        ) : null
      }
      footer={
        <>
          <p className="hidden whitespace-nowrap lg:block">
            By continuing, you agree to Choovie&apos;s{" "}
            <a href="/terms-and-conditions" className="text-[#d5c4af] underline underline-offset-2 transition-colors duration-200 ease-out hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] motion-reduce:transition-none">
              Terms of Service
            </a>{" "}
            and{" "}
            <a href="/privacy-policy" className="text-[#d5c4af] underline underline-offset-2 transition-colors duration-200 ease-out hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] motion-reduce:transition-none">
              Privacy Policy
            </a>
          </p>
          <p className="text-xs tracking-[0.12px] text-[#d5c4af] lg:hidden [font-family:var(--font-inter),ui-sans-serif,sans-serif]">
            Don&apos;t have an account yet?{" "}
            <a href={registerHref} className="font-semibold tracking-[0.48px] text-[#feba55]">
              Create one now
            </a>
          </p>
        </>
      }
    >
      <LoginForm plan={slug} nextPath={nextPath} action={action} />
    </CompactAuth>
  );
}
