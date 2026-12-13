// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { FreshFeedLink } from "./fresh-feed-link";
import { rememberDiscoverCycle } from "./return-cycle";

const navigation = vi.hoisted(() => ({ push: vi.fn(), prevent: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onNavigate,
  }: {
    href: string;
    children: ReactNode;
    onNavigate: (event: { preventDefault: () => void }) => void;
  }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onNavigate({ preventDefault: navigation.prevent });
      }}
    >
      {children}
    </a>
  ),
}));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
});
it("does not shuffle the active Discover tab, but does on a real return", () => {
  rememberDiscoverCycle(4);
  const { rerender } = render(
    <FreshFeedLink fresh={false}>Feed</FreshFeedLink>,
  );
  fireEvent.click(screen.getByRole("link", { name: "Feed" }));
  expect(navigation.push).not.toHaveBeenCalled();
  rerender(<FreshFeedLink>Feed</FreshFeedLink>);
  fireEvent.click(screen.getByRole("link", { name: "Feed" }));
  expect(navigation.prevent).toHaveBeenCalledTimes(2);
  expect(navigation.push).toHaveBeenCalledExactlyOnceWith(
    "/builder-feed?cycle=5",
  );
  expect(sessionStorage.getItem("pipupath.discover.cycle")).toBe("5");
});
