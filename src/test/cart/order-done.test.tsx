import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OrderDone } from "@/components/cart/OrderDone";
import { ToastProvider, useToast } from "@/components/ui/Toast";

const { router, refresh } = vi.hoisted(() => ({ router: { refresh: vi.fn() }, refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/checkout/placed/1", useRouter: () => router }));
vi.mock("@/components/queue/QueueProvider", () => ({ useQueue: () => ({ refresh }) }));

function PutBack() {
  const toast = useToast();
  return <button onClick={() => toast({ text: "Made is back in your queue", action: { label: "Undo", run: vi.fn() } })}>Back to queue</button>;
}

it("takes an old Undo away when the order is placed, and refreshes the numbers once", () => {
  const page = (placed: boolean) => <ToastProvider><PutBack />{placed ? <OrderDone /> : null}</ToastProvider>;
  const { rerender } = render(page(false));
  fireEvent.click(screen.getByText("Back to queue"));
  expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  rerender(page(true));
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(router.refresh).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Back to queue"));
  expect(screen.getByRole("button", { name: "Undo" }), "later messages still show").toBeTruthy();
});
