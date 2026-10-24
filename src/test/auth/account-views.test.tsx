import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AccountDashboard } from "@/lib/account/dashboard";
import { idleForm } from "@/lib/account/form-state";

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "font-auth-inter", className: "font-auth-inter" }),
  Libre_Franklin: () => ({ variable: "font-auth-libre", className: "font-auth-libre" }),
  Sora: () => ({ variable: "font-sora", className: "font-sora" }),
}));

import { AddPaymentForm, AddressForm, DetailsForm } from "../../app/my-account/account-forms";
import { addressSavedNotice, AddressesView } from "../../app/my-account/addresses-view";
import { DashboardView } from "../../app/my-account/dashboard-view";
import { LoginScreen } from "../../app/my-account/login-screen";
import { PaymentMethodsView } from "../../app/my-account/payment-methods-view";
import { RegisterForm } from "../../app/my-account/register-form";
import { SubscriptionsView } from "../../app/my-account/subscriptions-view";

const noop = async () => idleForm;

const emptyDashboard: AccountDashboard = {
  member: { id: "member-1", email: "ada@example.com", name: "Ada", username: "ada", selectedPlanSlug: "cinematic-gold" },
  orders: [],
  planStatus: {
    memberId: "member-1",
    selectedPlan: {
      slug: "cinematic-gold",
      name: "Cinematic Gold",
      priceCents: 4999,
      firstMonthCents: 3999,
      discsPerMonth: 12,
      atATime: 6,
      ordersPerMonth: 2,
      stripePriceEnv: "STRIPE_PRICE_CINEMATIC_GOLD",
    },
    subscription: null,
  },
  addresses: [],
  paymentMethods: [],
};

describe("login screen", () => {
  it("shows the split login, the plan, and a way to register", () => {
    render(<LoginScreen plan="cinematic-gold" nextPath="/my-account" action={noop} />);
    expect(screen.getByRole("heading", { level: 1, name: "Your next movie night starts here." })).toBeInTheDocument();
    expect(screen.getByLabelText("Username or email address")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Show password" })).toBeInTheDocument();
    expect(screen.getByLabelText("Remember me")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/my-account/lost-password?plan=cinematic-gold");
    expect(screen.getByRole("button", { name: "Login" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create Account" })).toHaveAttribute("href", "/my-account/register?plan=cinematic-gold");
    expect(screen.getByText(/Selected plan: Cinematic Gold/)).toBeInTheDocument();
    expect(screen.queryByText(/demo@choovie.example/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sample prototype/i)).not.toBeInTheDocument();
  });

  it("toggles the password with the keyboard control", () => {
    render(<LoginScreen plan={null} nextPath="/my-account" action={noop} />);
    const password = screen.getByLabelText("Password");
    password.focus();
    expect(password).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("registration", () => {
  it("asks for email and password, keeps the plan, and links to the privacy policy", () => {
    render(<RegisterForm plan="masterpiece" nextPath="/cart" action={noop} />);
    expect(screen.getByLabelText("Email address")).toHaveAttribute("type", "email");
    expect(screen.getByLabelText("Password")).toHaveAttribute("minLength", "8");
    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/display name/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/not your display name/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show password" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy-policy");
    expect(screen.getByDisplayValue("masterpiece")).toHaveAttribute("type", "hidden");
    expect(screen.getByDisplayValue("/cart")).toHaveAttribute("name", "next");
  });

  it("rejects a malformed email on the field and keeps a plus-tag address for submit", () => {
    const action = vi.fn(async () => idleForm);
    render(<RegisterForm plan={null} nextPath="/my-account" action={action} />);
    const email = screen.getByLabelText("Email address");
    fireEvent.change(email, { target: { value: "dhan@" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password-1" } });
    fireEvent.submit(email.closest("form") as HTMLFormElement);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address.");
    expect(email).toHaveValue("dhan@");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(action).not.toHaveBeenCalled();

    fireEvent.change(email, { target: { value: "dhan+qa@mail.example.com" } });
    fireEvent.submit(email.closest("form") as HTMLFormElement);
    expect(action).toHaveBeenCalled();
  });
});

describe("account dashboard", () => {
  it("shows empty orders, subscriptions, addresses, and payment methods", () => {
    render(<DashboardView dashboard={emptyDashboard} />);
    expect(screen.getByRole("heading", { name: "Hello, Ada." })).toBeInTheDocument();
    expect(screen.queryByText("Not Ada?")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    expect(screen.getByText("No orders have been made yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse products" })).toHaveAttribute("href", "/product-type/movies");
    expect(screen.getByText("You have no subscriptions.")).toBeInTheDocument();
    expect(screen.getByText(/Selected plan: Cinematic Gold/)).toBeInTheDocument();
    expect(screen.getAllByText("You have not set up this type of address yet.")).toHaveLength(2);
    expect(screen.getByText("Add a credit or debit card for future payments.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add billing address" })).toHaveAttribute("href", "/my-account/addresses/billing");
    expect(screen.getByRole("link", { name: "Add shipping address" })).toHaveAttribute("href", "/my-account/addresses/shipping");
    expect(screen.getByRole("link", { name: "Edit details & password" })).toHaveAttribute("href", "/my-account/account-details");
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(screen.queryByText(/demo@choovie.example/)).not.toBeInTheDocument();
    expect(screen.queryByText(/prototype/i)).not.toBeInTheDocument();
  });

  it("keeps saved orders, addresses, and payment methods", () => {
    const plan = emptyDashboard.planStatus.selectedPlan;
    if (!plan) throw new Error("fixture plan missing");
    render(
      <DashboardView
        dashboard={{
          ...emptyDashboard,
          orders: [{ id: "order-1", kind: "rental", status: "placed", shipped: false, totalCents: 0, createdAt: "2026-10-21T00:00:00.000Z" }],
          addresses: [
            {
              id: "address-1",
              kind: "billing",
              fullName: "Ada Lovelace",
              line1: "1 Analytical Engine",
              line2: null,
              city: "London",
              region: "LDN",
              postalCode: "W1",
              country: "UK",
              phone: null,
            },
          ],
          paymentMethods: [{ id: "pm-1", brand: "Visa", last4: "4242", expMonth: 12, expYear: 2028, isDefault: true }],
          planStatus: {
            ...emptyDashboard.planStatus,
            subscription: { status: "active", plan, currentPeriodEnd: null, stripeSubscriptionId: null },
          },
        }}
      />,
    );
    expect(screen.getByText(/2026-10-21 · Placed · not shipped/)).toBeInTheDocument();
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
    expect(screen.getByText(/1 Analytical Engine/)).toBeInTheDocument();
    expect(screen.getByText(/Visa ending 4242/)).toBeInTheDocument();
    expect(screen.getByText(/Cinematic Gold is active/)).toBeInTheDocument();
    expect(screen.queryByText("No orders have been made yet.")).not.toBeInTheDocument();
    expect(screen.queryByText(/demo@choovie.example/)).not.toBeInTheDocument();
  });
});

const masterpiece = {
  slug: "masterpiece" as const,
  name: "The Masterpiece Collection",
  priceCents: 6299,
  firstMonthCents: 5039,
  discsPerMonth: 16,
  atATime: 8,
  ordersPerMonth: 2,
  popular: true,
  stripePriceEnv: "STRIPE_PRICE_MASTERPIECE",
};

describe("account sections", () => {
  it("shows the empty subscription, address, and payment screens", () => {
    render(<SubscriptionsView status={emptyDashboard.planStatus} changeAction={noop} pauseAction={noop} cancelAction={noop} />);
    expect(screen.getByText("You don't have an active subscription.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore Plans" })).toHaveAttribute("href", "/subscribe");
    expect(screen.getByRole("link", { name: "Browse Plans" })).toHaveAttribute("href", "/subscribe");
    expect(screen.getByText(/Selected plan: Cinematic Gold/)).toBeInTheDocument();
    expect(screen.queryByText(/design sample/i)).not.toBeInTheDocument();
    cleanup();

    render(<AddressesView addresses={[]} />);
    expect(screen.getByText("No billing address yet")).toBeInTheDocument();
    expect(screen.getByText("No shipping address yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add billing address" })).toHaveAttribute("href", "/my-account/addresses/billing");
    expect(screen.getByRole("link", { name: "Add shipping address" })).toHaveAttribute("href", "/my-account/addresses/shipping");
    expect(screen.queryByText(/prototype/i)).not.toBeInTheDocument();
    cleanup();

    render(<PaymentMethodsView methods={[]} />);
    expect(screen.getByText("No saved methods found.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add payment method" })).toHaveAttribute("href", "/my-account/payment-methods/add");
    cleanup();

    render(<AddPaymentForm action={noop} cardReady={false} />);
    expect(screen.getByRole("heading", { name: "Add payment method" })).toBeInTheDocument();
    expect(screen.getByText(/No card was sent/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to payment methods" })).toHaveAttribute("href", "/my-account/payment-methods");
    expect(screen.queryByLabelText(/card number/i)).not.toBeInTheDocument();
  });

  it("keeps a saved plan, address, and card on the member", () => {
    render(
      <SubscriptionsView
        changeAction={noop}
        pauseAction={noop}
        cancelAction={noop}
        status={{
          ...emptyDashboard.planStatus,
          subscription: { status: "active", plan: masterpiece, currentPeriodEnd: null, stripeSubscriptionId: null },
        }}
      />,
    );
    expect(screen.getByText("The Masterpiece Collection")).toBeInTheDocument();
    expect(screen.getByText("Cinematic Gold")).toBeInTheDocument();
    expect(screen.getByText("Infinite Cinema Pass")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Downgrade" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upgrade" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel subscription" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Get This Plan/ })).toHaveLength(2);
    expect(screen.queryByText(/design sample/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\$120\.99/)).toBeInTheDocument();
  });

  it("edits the signed-in member and a saved address", () => {
    render(<DetailsForm member={emptyDashboard.member} action={noop} />);
    expect(screen.getByLabelText("Display name")).toBeInTheDocument();
    expect(screen.getByLabelText("Username *")).toHaveValue("ada");
    expect(screen.getByLabelText("Email address *")).toHaveValue("ada@example.com");
    expect(screen.getByLabelText("Current password")).not.toBeRequired();
    expect(screen.getByLabelText("Current password")).toHaveAttribute("aria-describedby", "details-password-help");
    expect(screen.getByText(/Enter your current password when you change your email or password/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show current password" })).toBeInTheDocument();
    expect(screen.queryByText(/demo@choovie.example/)).not.toBeInTheDocument();

    render(
      <AddressForm
        kind="billing"
        action={noop}
        address={{
          id: "address-1",
          kind: "billing",
          fullName: "Ada Lovelace",
          line1: "1 Analytical Engine",
          line2: null,
          city: "London",
          region: "LDN",
          postalCode: "W1",
          country: "UK",
          phone: null,
        }}
      />,
    );
    expect(screen.getByLabelText("First name *")).toHaveValue("Ada");
    expect(screen.getByLabelText("Last name *")).toHaveValue("Lovelace");
    expect(screen.getByLabelText("Street Address *")).toHaveValue("1 Analytical Engine");
    expect(screen.getByLabelText("Country / Region *")).toHaveValue("UK");
    expect(screen.queryByLabelText(/company/i)).not.toBeInTheDocument();
  });

  it("keeps a rejected email in the account details form", () => {
    render(<DetailsForm member={emptyDashboard.member} action={noop} />);
    const email = screen.getByLabelText("Email address *");
    fireEvent.change(email, { target: { value: "dhan@" } });
    fireEvent.change(screen.getByLabelText("Current password *"), { target: { value: "password-1" } });
    fireEvent.submit(email.closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address.");
    expect(email).toHaveValue("dhan@");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAttribute("aria-describedby", "details-email-error");
  });

  it("saves a username without asking for the current password", async () => {
    const action = vi.fn(async () => ({ status: "success" as const, message: "Account details saved." }));
    render(<DetailsForm member={emptyDashboard.member} action={action} />);
    fireEvent.change(screen.getByLabelText("Username *"), { target: { value: "ada2" } });
    expect(screen.getByLabelText("Current password")).not.toBeRequired();
    fireEvent.submit(screen.getByRole("button", { name: "Save changes" }).closest("form")!);
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(screen.queryByText("Enter your current password.")).not.toBeInTheDocument();
  });

  it("announces saved account details and ignores other query values", async () => {
    render(<DetailsForm member={emptyDashboard.member} action={noop} notice="Account details saved." />);
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent("Account details saved.");
    expect(notice).toHaveAttribute("id", "details-saved");
    expect(notice).toHaveAttribute("tabindex", "-1");
    await waitFor(() => expect(notice).toHaveFocus());
    expect(screen.getByLabelText("Username *")).toHaveValue("ada");
    cleanup();
    render(<DetailsForm member={emptyDashboard.member} action={noop} notice={null} />);
    expect(screen.queryByText("Account details saved.")).not.toBeInTheDocument();
  });

  it("requires the current password for an email or password change", () => {
    const action = vi.fn(async () => idleForm);
    render(<DetailsForm member={emptyDashboard.member} action={action} />);
    fireEvent.change(screen.getByLabelText("Email address *"), { target: { value: "ada2@example.com" } });
    const current = screen.getByLabelText("Current password *");
    expect(current).toBeRequired();
    fireEvent.submit(current.closest("form")!);
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your current password.");

    fireEvent.change(screen.getByLabelText("Current password *"), { target: { value: "password-1" } });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "password-2" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "password-3" } });
    fireEvent.submit(screen.getByLabelText("New password").closest("form")!);
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the same new password in both fields.");
  });

  it("keeps a failed address in the editor", async () => {
    const action = vi.fn(async () => ({ status: "error" as const, message: "The address could not be saved. Try again." }));
    render(<AddressForm kind="shipping" address={null} action={action} />);
    fireEvent.change(screen.getByLabelText("First name *"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByLabelText("Last name *"), { target: { value: "Lovelace" } });
    fireEvent.change(screen.getByLabelText("Street Address *"), { target: { value: "1 Analytical Way" } });
    fireEvent.change(screen.getByLabelText("Town / City *"), { target: { value: "London" } });
    fireEvent.change(screen.getByLabelText("State *"), { target: { value: "LDN" } });
    fireEvent.change(screen.getByLabelText("Zip Code *"), { target: { value: "W1" } });
    fireEvent.submit(screen.getByRole("button", { name: "Save changes" }).closest("form")!);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The address could not be saved. Try again."));
    expect(screen.getByLabelText("Street Address *")).toHaveValue("1 Analytical Way");
    expect(screen.getByRole("heading", { name: "Shipping Details" })).toBeInTheDocument();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("announces a saved address on the summary and ignores other query values", async () => {
    render(<AddressesView addresses={[]} notice={addressSavedNotice("shipping")} />);
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent("Shipping address saved.");
    expect(notice).toHaveAttribute("tabindex", "-1");
    await waitFor(() => expect(notice).toHaveFocus());
    expect(addressSavedNotice("billing")).toBe("Billing address saved.");
    expect(addressSavedNotice("shipping")).toBe("Shipping address saved.");
    expect(addressSavedNotice("other")).toBeNull();
    expect(addressSavedNotice(undefined)).toBeNull();
  });
});
