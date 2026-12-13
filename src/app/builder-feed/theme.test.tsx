// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FeedTheme } from "./theme";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

test("uses the system by default and restores the selected Feed appearance", async () => {
  const mount = () =>
    render(
      <main>
        <FeedTheme editable />
      </main>,
    );
  const first = mount();
  const control = screen.getByRole("combobox", { name: "Feed appearance" });
  expect(control).toHaveValue("system");
  const user = userEvent.setup();
  await user.selectOptions(control, "light");
  expect(screen.getByRole("main")).toHaveAttribute("data-feed-theme", "light");
  first.unmount();
  mount();
  const persisted = screen.getByRole("combobox", { name: "Feed appearance" });
  expect(persisted).toHaveValue("light");
  await user.selectOptions(persisted, "system");
  expect(screen.getByRole("main")).toHaveAttribute("data-feed-theme", "system");
});

test("the feed honors a stored theme without rendering a control", () => {
  localStorage.setItem("pipupath:feed-appearance", "dark");
  render(
    <main>
      <FeedTheme />
    </main>,
  );
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveAttribute("data-feed-theme", "dark");
});
