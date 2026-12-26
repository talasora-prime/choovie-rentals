import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActionDialog } from "@/components/account/ActionDialog";
import { LoginForm, NewPasswordForm, RegisterForm } from "@/components/account/AuthForms";
import { DamageDialog } from "@/components/account/DamageDialog";
import { bad, badFields, done, type FormAction, type FormState } from "@/components/account/form-state";
import { ToastProvider } from "@/components/ui";

const confirmWithBank = vi.hoisted(() => vi.fn());
vi.mock("@/components/commerce/stripe-browser", () => ({ confirmWithBank }));

const answers = (...list: FormState[]) => vi.fn<FormAction>(async () => list.length > 1 ? list.shift()! : list[0]!);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const login = (action: FormAction) => render(<LoginForm action={action} next="/movie-que" resetHref="/my-account/lost-password" />);
const sent = (action: ReturnType<typeof answers>, call = 0) => Object.fromEntries(action.mock.calls[call]![1]);

beforeEach(() => {
  confirmWithBank.mockReset();
  // jsdom has dialogs, but not the way to open them.
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
});

describe("account forms", () => {
  it("keep what was typed and go to the first field to fix", async () => {
    const action = answers(badFields({ password: "Enter your password." }));
    login(action);
    type("Email or username", "ada@example.com");
    press("Log in");
    await waitFor(() => expect(screen.getByLabelText("Password")).toHaveFocus());
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Enter your password.");
    expect(screen.getByLabelText("Password")).toBeInvalid();
    expect(screen.getByLabelText("Email or username")).toHaveValue("ada@example.com");
    expect(sent(action)).toMatchObject({ identifier: "ada@example.com", next: "/movie-que" });
    expect(sent(action)).not.toHaveProperty("remember");
  });

  it("go to the message when no single field is wrong", async () => {
    login(answers(bad("That email and password don't match. Try again or reset your password.")));
    type("Password", "not the one");
    press("Log in");
    const message = await screen.findByText(/don't match/);
    await waitFor(() => expect(message.closest("[data-form-message]")).toHaveFocus());
    expect(screen.getByLabelText("Password")).toHaveValue("not the one");
  });

  it("say so when the connection drops, and nothing typed is lost", async () => {
    login(vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    type("Email or username", "ada@example.com");
    press("Log in");
    expect(await screen.findByText(/Check your connection and try again/)).toBeInTheDocument();
    expect(screen.getByLabelText("Email or username")).toHaveValue("ada@example.com");
  });

  it("send only once while the first try is on its way", async () => {
    let answer = (_: FormState) => {};
    const action = vi.fn<FormAction>(() => new Promise((resolve) => { answer = resolve; }));
    const { container } = login(action);
    press("Log in");
    await waitFor(() => expect(screen.getByRole("button", { name: "Log in" })).toHaveAttribute("aria-disabled", "true"));
    fireEvent.submit(container.querySelector("form")!);
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => answer(bad("No.")));
    expect(screen.getByRole("button", { name: "Log in" })).not.toHaveAttribute("aria-disabled");
  });

  it("show the password on request", () => {
    login(answers(done("")));
    const show = screen.getByRole("button", { name: "Show password" });
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    fireEvent.click(show);
    expect(show).toHaveAccessibleName("Hide password");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
  });

  it("tell password managers what each field is", () => {
    login(answers(done("")));
    expect(screen.getByLabelText("Email or username")).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    render(<RegisterForm action={answers(done(""))} next="/my-account" />);
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email");
    expect(screen.getAllByLabelText("Password")[1]).toHaveAttribute("autocomplete", "new-password");
  });

  it("offer the login after a new password", async () => {
    const action = answers(done("Your new password is saved. Log in with it."));
    render(<NewPasswordForm action={action} token="abc" />);
    type("New password", "a longer one");
    press("Save new password");
    expect(await screen.findByRole("link", { name: "Log in" })).toHaveAttribute("href", "/my-account");
    expect(sent(action)).toEqual({ token: "abc", password: "a longer one" });
  });
});

describe("a change that is confirmed first", () => {
  const dialog = (action: FormAction) => (
    <ToastProvider>
      <ActionDialog label="Cancel plan" title="Cancel Cinematic Gold?" action={action} values={{ id: "7" }} confirm="Yes, cancel" close="Keep my plan"><p>Your plan ends March 26, 2027.</p></ActionDialog>
    </ToastProvider>
  );

  it("does nothing until it is confirmed", () => {
    const action = answers(done("Done."));
    render(dialog(action));
    press("Cancel plan");
    expect(screen.getByRole("dialog", { name: "Cancel Cinematic Gold?" })).toHaveTextContent("Your plan ends March 26, 2027.");
    press("Keep my plan");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(action).not.toHaveBeenCalled();
  });

  it("says what changed, also when the fresh page takes the button away", async () => {
    function Page() {
      const [there, setThere] = useState(true);
      return <ToastProvider><main id="main"><h1>Your plan</h1>{there ? <ActionDialog label="Cancel plan" title="Sure?" action={async () => { setThere(false); return done("Your plan ends March 26, 2027."); }} confirm="Yes, cancel"><p>…</p></ActionDialog> : null}</main></ToastProvider>;
    }
    render(<Page />);
    press("Cancel plan");
    press("Yes, cancel");
    expect(await screen.findByRole("status")).toHaveTextContent("Your plan ends March 26, 2027.");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Your plan" })).toHaveFocus());
  });

  it("stays open with the reason when it is refused", async () => {
    render(dialog(answers(bad("Your plan is already ending."))));
    press("Cancel plan");
    press("Yes, cancel");
    expect(await screen.findByText("Your plan is already ending.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("lets the bank ask, then sends the same form again", async () => {
    confirmWithBank.mockResolvedValue({ ok: true });
    const action = answers({ ...bad("Your bank wants you to confirm."), clientSecret: "pi_1_secret" }, done("Your month is paid."));
    render(dialog(action));
    press("Cancel plan");
    press("Yes, cancel");
    expect(await screen.findByRole("status")).toHaveTextContent("Your month is paid.");
    expect(confirmWithBank).toHaveBeenCalledExactlyOnceWith("pi_1_secret");
    expect([sent(action, 0), sent(action, 1)]).toEqual([{ id: "7" }, { id: "7" }]);
  });

  it("does not try again when the bank says no", async () => {
    confirmWithBank.mockResolvedValue({ ok: false, error: "Your bank didn't confirm the payment." });
    const action = answers({ ...bad("Your bank wants you to confirm."), clientSecret: "pi_1_secret" });
    render(dialog(action));
    press("Cancel plan");
    press("Yes, cancel");
    expect(await screen.findByText("Your bank didn't confirm the payment.")).toBeInTheDocument();
    expect(action).toHaveBeenCalledTimes(1);
  });
});

it("a damage report names one disc", async () => {
  const action = answers(badFields({ lineId: "Choose the disc that is damaged." }), done("Damage reported."));
  render(<ToastProvider><DamageDialog discs={[{ lineId: "a", name: "Made", format: "Blu-Ray" }, { lineId: "b", name: "Hoppers", format: "4K UHD" }]} action={action} /></ToastProvider>);
  press("Report a damaged disc");
  press("Report damage");
  await waitFor(() => expect(screen.getByRole("radio", { name: /Made/ })).toHaveFocus());
  fireEvent.click(screen.getByRole("radio", { name: /Hoppers/ }));
  type("What is wrong? (optional)", "Deep scratch");
  press("Report damage");
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Damage reported."));
  expect(sent(action, 1)).toEqual({ lineId: "b", note: "Deep scratch" });
});
