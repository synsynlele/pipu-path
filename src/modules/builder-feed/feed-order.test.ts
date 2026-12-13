import { expect, it } from "vitest";
import {
  discoveryWindow,
  mixDiscoveryCycle,
  mixDiscoveryPage,
} from "./feed-order";

const posts = ["a", "a", "b", "b", "c", "c"].map((creator, i) => ({
  id: "post-" + i,
  creator,
}));
const key = (post: (typeof posts)[number]) => post;

it("keeps the same bounded batch and gives a stable order for the same seed", () => {
  const mixed = mixDiscoveryPage(posts, "reader:20800", key);
  expect(mixed).toEqual(mixDiscoveryPage(posts, "reader:20800", key));
  expect(mixed).not.toEqual(posts);
  expect(mixed.map((post) => post.id).sort()).toEqual(
    posts.map((post) => post.id),
  );
  expect(
    mixed.slice(1).every((post, i) => post.creator !== mixed[i].creator),
  ).toBe(true);
  expect(mixDiscoveryPage(posts, "reader:20801", key)).not.toEqual(mixed);
});

it("carries the day window across midnight without allowing arbitrary seeds", () => {
  const time = 87 * 86_400_000;
  expect(discoveryWindow(undefined, time)).toBe("87");
  expect(discoveryWindow("86", time)).toBe("86");
  expect(discoveryWindow("000086", time)).toBe("86");
  expect(discoveryWindow("88", time)).toBe("87");
  expect(discoveryWindow("79", time)).toBe("87");
  expect(discoveryWindow("somebody", time)).toBe("87");
});

it("changes the lead on every new cycle without changing the authorized set", () => {
  for (const items of [posts.slice(0, 2), posts]) {
    const mixes = Array.from({ length: items.length + 1 }, (_, cycle) =>
      mixDiscoveryCycle(items, "private-reader:20800", cycle, key),
    );
    for (const [cycle, mix] of mixes.entries()) {
      expect(mix).toEqual(
        mixDiscoveryCycle(items, "private-reader:20800", cycle, key),
      );
      expect(new Set(mix.map((item) => item.id))).toEqual(
        new Set(items.map((item) => item.id)),
      );
      if (cycle > 0) expect(mix[0].id).not.toEqual(mixes[cycle - 1][0].id);
    }
  }
});
