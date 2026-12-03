import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock("../application/finance-starter", () => ({
  startFinanceStarter: m.start,
}));
import { FinanceStarterExperience } from "./finance-starter-experience";
afterEach(cleanup);

beforeEach(() => {
  m.start.mockReset();
  m.start.mockResolvedValue({ message: "Your existing quest is safe." });
});

it("lets learners compare both outcomes before deciding whether to start", async () => {
  render(<FinanceStarterExperience />);
  const user = userEvent.setup();
  const materials = screen.getByRole("button", {
    name: /Keep the new materials/,
  });
  const sign = screen.getByRole("button", { name: /Keep the new sign/ });
  await user.click(materials);
  expect(screen.getByText("₦0 left")).toBeVisible();
  expect(materials).toHaveAttribute("aria-pressed", "true");
  await user.click(sign);
  expect(screen.getByText("₦250 left")).toBeVisible();
  expect(sign).toHaveAttribute("aria-pressed", "true");
  expect(m.start).not.toHaveBeenCalled();
});

it("allows the real-life challenge without requiring the pretend budget test", async () => {
  render(<FinanceStarterExperience />);
  await userEvent.click(
    screen.getByRole("button", { name: /Try this real challenge/ }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Your existing quest is safe.",
  );
  expect(m.start).toHaveBeenCalledOnce();
});
