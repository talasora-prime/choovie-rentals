// People who don't use a mouse: the focus stays where the work is, and what changed is said. docs/evidence/accessibility.md
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionForm } from "@/components/staff/ActionForm";
import { ScanForm } from "@/components/staff/ScanForm";
import { Button, ChangeNews, Dialog, ToastProvider, useToast } from "@/components/ui";
import type { FormAnswer } from "@/lib/staff/form";

const nav = vi.hoisted(() => ({ path: "/movie-que" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };

const button = (name: string) => screen.getByRole("button", { name });
const heading = () => screen.getByRole("heading", { level: 1 });

describe("a dialog", () => {
  it("opens again for somebody who presses Enter right after Escape", () => {
    const Page = () => {
      const [open, setOpen] = useState(false);
      return <><Button onClick={() => setOpen(true)}>Cancel plan</Button><Dialog open={open} onClose={() => setOpen(false)} title="Cancel your plan?">Yes?</Dialog></>;
    };
    render(<Page />);
    fireEvent.click(button("Cancel plan"));
    const dialog = screen.getByRole("dialog") as HTMLDialogElement;
    expect(fireEvent(dialog, new Event("cancel", { cancelable: true }))).toBe(false);
    expect(dialog.open).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel plan" }));
    // The browser tells about the first closing only now.
    fireEvent(dialog, new Event("close"));
    expect(dialog.open).toBe(true);
    expect(screen.getByRole("heading", { name: "Cancel your plan?" })).toBeVisible();
  });
});

describe("a busy button", () => {
  it("keeps the focus, says that it is busy, and does nothing", () => {
    const click = vi.fn();
    const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const view = (busy: boolean) => <form onSubmit={submit}><input aria-label="Name" /><Button type="submit" busy={busy} onClick={click}>Save</Button></form>;
    const { rerender } = render(view(false));
    button("Save").focus();
    rerender(view(true));
    expect(button("Save")).toHaveFocus();
    expect(button("Save")).toBeEnabled();
    expect(button("Save")).toHaveAttribute("aria-disabled", "true");
    expect(button("Save")).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button("Save"));
    expect(click).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    rerender(view(false));
    fireEvent.click(button("Save"));
    expect(submit).toHaveBeenCalledTimes(1);
  });
});

describe("a message with Undo", () => {
  const undo = vi.fn();
  function Page() {
    const toast = useToast();
    return (
      <main id="main">
        <h1>Queue</h1>
        <input aria-label="Search" />
        <button onClick={() => toast({ text: "Heat is out of your queue", action: { label: "Undo", run: undo } })}>Remove Heat</button>
        <button onClick={() => toast({ text: "Saved" })}>Save</button>
      </main>
    );
  }
  const show = () => render(<ToastProvider><Page /></ToastProvider>);
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); undo.mockReset(); nav.path = "/movie-que"; });
  afterEach(() => { vi.useRealTimers(); });
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it("stays until it is used or closed; one without a button goes after 6 seconds", () => {
    show();
    fireEvent.click(button("Remove Heat"));
    wait(60_000);
    expect(screen.getByRole("status")).toHaveTextContent("Heat is out of your queue");
    fireEvent.click(button("Hide message"));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(button("Save"));
    wait(6100);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("goes 6 seconds after the page changed", () => {
    const { rerender } = show();
    fireEvent.click(button("Remove Heat"));
    nav.path = "/faq";
    rerender(<ToastProvider><Page /></ToastProvider>);
    wait(6100);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("gives the focus back to the button that was pressed", () => {
    show();
    button("Remove Heat").focus();
    fireEvent.click(button("Remove Heat"));
    button("Undo").focus();
    fireEvent.click(button("Undo"));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(button("Remove Heat")).toHaveFocus();
  });

  it("listens to Ctrl+Z, but not while somebody types", () => {
    show();
    fireEvent.click(button("Remove Heat"));
    expect(button("Undo")).toHaveAttribute("aria-keyshortcuts", "Control+Z Meta+Z");
    fireEvent.keyDown(screen.getByLabelText("Search"), { key: "z", ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
  });
});

it("a dialog adds no landmarks to the page", () => {
  render(<Dialog open onClose={() => {}} title="Filters" footer={<Button>Show</Button>}>…</Dialog>);
  expect(document.querySelector("dialog header, dialog footer")).toBeNull();
});

it("a price the server changed is said, and the lost focus goes to the next control", async () => {
  function Page() {
    const [code, setCode] = useState("");
    return (
      <main id="main">
        <h1>Start</h1>
        {code ? <a href="/" className="remove">Remove code</a> : <button onClick={() => setCode("20OFF")}>Apply code</button>}
        <ChangeNews watch={code} text="You pay $39.99 today." focus={[".remove"]} />
      </main>
    );
  }
  render(<Page />);
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  button("Apply code").focus();
  fireEvent.click(button("Apply code"));
  expect(screen.getByRole("status")).toHaveTextContent("You pay $39.99 today.");
  await waitFor(() => expect(screen.getByRole("link", { name: "Remove code" })).toHaveFocus());
});

describe("staff forms", () => {
  const form = (action: (state: FormAnswer, form: FormData) => Promise<FormAnswer>, confirm?: string) => <ActionForm action={action} button="Mark as shipped" confirm={confirm} />;

  it("say their answer also when the finished step takes them away", async () => {
    function Page() {
      const [done, setDone] = useState(false);
      return <ToastProvider><main id="main"><h1>Box 7</h1><div className="st-step">{done ? <a href="/">Pack box 8 next</a> : form(async () => { setDone(true); return { ok: true, message: "Box 7 is shipped." }; })}</div></main></ToastProvider>;
    }
    render(<Page />);
    button("Mark as shipped").focus();
    fireEvent.click(button("Mark as shipped"));
    expect(await screen.findByText("Box 7 is shipped.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("link", { name: "Pack box 8 next" })).toHaveFocus());
  });

  it("go back to their button after No", () => {
    render(form(async () => null, "This cannot be undone."));
    fireEvent.click(button("Mark as shipped"));
    expect(screen.getByRole("alert")).toHaveTextContent("This cannot be undone.");
    button("No").focus();
    fireEvent.click(button("No"));
    expect(button("Mark as shipped")).toHaveFocus();
  });

  it("let the arrow keys choose a condition; a tap goes on to the scan field", () => {
    render(<ScanForm scan={async () => ({ ok: true, message: "" })} conditions={[{ value: "ok", label: "Good" }, { value: "damaged", label: "Damaged" }]} />);
    const damaged = screen.getByRole("radio", { name: "Damaged" });
    damaged.focus();
    fireEvent.click(damaged, { detail: 0 });
    expect(damaged).toBeChecked();
    expect(damaged).toHaveFocus();
    fireEvent.click(screen.getByRole("radio", { name: "Good" }), { detail: 1 });
    expect(screen.getByLabelText("Scan a disc code")).toHaveFocus();
  });
});

it("a page keeps its heading in the outline when nothing else is left", async () => {
  function Page() {
    const [there, setThere] = useState(true);
    return <main id="main"><h1>Fees</h1><ToastProvider>{there ? <ActionForm action={async () => { setThere(false); return { ok: true, message: "Waived." }; }} button="Waive" /> : null}</ToastProvider></main>;
  }
  render(<Page />);
  button("Waive").focus();
  fireEvent.click(button("Waive"));
  await waitFor(() => expect(heading()).toHaveFocus());
});
