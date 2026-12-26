"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { logInForPlan, registerForPlan, type AccountState } from "@/app/subscribe/actions";
import { Button, Choice, Notice, TextField } from "@/components/ui";
import { startHref } from "./words";

type Mode = AccountState["mode"];

/** What somebody typed before this script arrived. Without it React would empty the field at the next key. */
const typed = (name: string) => (typeof document === "undefined" ? "" : (document.querySelector<HTMLInputElement>(`.su-form [name="${name}"]`)?.value ?? ""));

/** Make an account or log in, without leaving the sign-up. The email stays when you switch between the two. */
export function AccountStep({ plan, code, mode: first }: { plan: string; code: string | null; mode: Mode }) {
  const start: AccountState = { mode: first, email: "" };
  const [mode, setMode] = useState<Mode>(first);
  const [made, register, registering] = useActionState(registerForPlan, start);
  const [entered, logIn, loggingIn] = useActionState(logInForPlan, start);
  const answer = mode === "register" ? made : entered;
  const [email, setEmail] = useState(() => typed("email") || answer.email);
  const [password, setPassword] = useState(() => typed("password"));
  const [shown, setShown] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const busy = registering || loggingIn;

  // An account was made, but the login right after it failed.
  useEffect(() => {
    if (made.mode === "login") setMode("login");
  }, [made]);
  useEffect(() => {
    setQuiet(false);
    form.current?.querySelector<HTMLInputElement>("[aria-invalid]")?.focus();
  }, [made, entered]);

  function change(to: Mode) {
    setMode(to);
    setQuiet(true);
    setPassword("");
    form.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
  }

  const fields = quiet ? undefined : answer.fields;
  const error = quiet ? undefined : (answer.error ?? (mode === "login" && made.mode === "login" ? made.error : undefined));
  const other = (to: Mode, label: string) => (
    <a href={startHref(plan, code, to === "login" ? { login: "1" } : {})} onClick={(event) => { event.preventDefault(); change(to); }}>{label}</a>
  );

  return (
    <form ref={form} action={mode === "register" ? register : logIn} className="su-form" noValidate>
      <input type="hidden" name="plan" value={plan} />
      <input type="hidden" name="code" value={code ?? ""} />
      <p className="su-lead">
        {mode === "register" ? <>You pay in the next step. Have an account already? {other("login", "Log in")}</> : <>New here? {other("register", "Create an account")}</>}
      </p>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <TextField
        label={mode === "register" ? "Email address" : "Email address or username"}
        name="email"
        type={mode === "register" ? "email" : "text"}
        autoComplete={mode === "register" ? "email" : "username"}
        autoCapitalize="none"
        spellCheck={false}
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={fields?.email ? <>{fields.email}{mode === "register" && made.taken ? <> {other("login", "Log in with this email")}</> : null}</> : undefined}
      />
      <TextField
        label="Password"
        name="password"
        type={shown ? "text" : "password"}
        autoComplete={mode === "register" ? "new-password" : "current-password"}
        hint={mode === "register" ? "At least 8 characters." : undefined}
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={fields?.password}
        trailing={<button type="button" className="su-show" onClick={() => setShown(!shown)}>{shown ? "Hide" : "Show"}<span className="sr-only"> password</span></button>}
      />
      {mode === "login" ? (
        <div className="su-login">
          <Choice label="Remember me" name="remember" value="1" />
          <a href={`/my-account/lost-password?next=${encodeURIComponent(startHref(plan, code))}`}>Forgot your password?</a>
        </div>
      ) : null}
      <Button type="submit" look="primary" block busy={busy}>{mode === "register" ? "Create account and go to payment" : "Log in and go to payment"}</Button>
      {mode === "register" ? <p className="pl-small">We use your email for your orders and your account. <a href="/privacy-policy">Privacy policy</a></p> : null}
    </form>
  );
}
