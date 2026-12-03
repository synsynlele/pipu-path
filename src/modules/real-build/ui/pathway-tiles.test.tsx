import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PathwayTiles } from "./pathway-tiles";

afterEach(cleanup);

it("offers three optional tiles with the existing links and accurate quest counts", () => {
  render(<PathwayTiles />);
  expect(screen.getByText("Optional pathways")).toBeVisible();
  expect(screen.getAllByRole("link")).toHaveLength(3);
  expect(
    screen.getByRole("link", { name: "Financial Intelligence, 10 quests" }),
  ).toHaveAttribute("href", "/real-quests/finance");
  expect(
    screen.getByRole("link", { name: "Leadership Intelligence, 10 quests" }),
  ).toHaveAttribute("href", "/real-quests/leadership");
  expect(
    screen.getByRole("link", {
      name: "Entrepreneurial Intelligence, 10 quests",
    }),
  ).toHaveAttribute("href", "/real-quests/entrepreneurship");
});
