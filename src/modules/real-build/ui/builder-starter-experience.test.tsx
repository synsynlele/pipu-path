import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock("../application/finance-starter", () => ({
  startBuilderStarter: m.start,
}));
import { BuilderStarterExperience } from "./builder-starter-experience";

afterEach(cleanup);
beforeEach(() => {
  m.start.mockReset();
  m.start.mockResolvedValue({ message: "Your existing quest is safe." });
});

it("lets a learner compare leadership outcomes without writing a quest", async () => {
  render(<BuilderStarterExperience kind="leadership" />);
  const user = userEvent.setup();
  const choice = screen.getByRole("button", {
    name: /Give everyone a quiet minute/,
  });
  await user.click(choice);
  expect(choice).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(/quieter member offers/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: /Take a quick vote/ }));
  expect(screen.getByText(/none of their ideas made it/)).toBeVisible();
  expect(m.start).not.toHaveBeenCalled();
});
it("can go straight to the real Entrepreneurship Quest, with no quiz gate", async () => {
  render(<BuilderStarterExperience kind="entrepreneurship" />);
  await userEvent.click(
    screen.getByRole("button", { name: /Try this real challenge/ }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Your existing quest is safe.",
  );
  expect(m.start.mock.calls[0]?.[0]).toBe("entrepreneurship");
});
