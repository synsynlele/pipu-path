import { expect, test, vi } from "vitest";
import { resolvePostAuthPath } from "./progress-dal";

vi.mock("server-only", () => ({}));
vi.mock("./identity-dal", () => ({}));
vi.mock("./progress-client", () => ({}));

test.each([
  ["completed", "/builder-feed", "/builder-feed"],
  ["completed", "/real-quests", "/real-quests"],
  ["pending", "/builder-feed", "/onboarding/identity"],
  ["pending", "/onboarding/identity", "/onboarding/identity"],
])(
  "uses only account setup for %s identity going to %s",
  async (status, next, expected) => {
    const getUser = vi.fn();
    const from = vi.fn((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: table === "profiles" ? { id: "builder" } : { status },
            error: null,
          }),
        }),
      }),
    }));
    const client = { from, auth: { getUser } } as unknown as Parameters<
      typeof resolvePostAuthPath
    >[0];
    expect(await resolvePostAuthPath(client, "builder", next)).toBe(expected);
    expect(from.mock.calls).toEqual([["profiles"], ["onboarding_checkpoints"]]);
    expect(getUser).not.toHaveBeenCalled();
  },
);
