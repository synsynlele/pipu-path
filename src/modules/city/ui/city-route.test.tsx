import { beforeEach, expect, it, vi } from "vitest";
const { identity, enabled, access } = vi.hoisted(() => ({
  identity: vi.fn(),
  enabled: vi.fn(),
  access: vi.fn(),
}));
vi.mock("@/modules/builder-feed/contract", () => ({ feedEnabled: enabled }));
vi.mock("@/modules/builder-feed/dal", () => ({ hasBuilderAccess: access }));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  requireAuthenticatedIdentity: identity,
}));
import CityPage from "@/app/build/play/page";
beforeEach(() => {
  identity.mockReset();
  enabled.mockReset();
  access.mockReset();
});
it("opens the signed-in city with the current Real Quests handoff and account backup", async () => {
  identity.mockResolvedValue({ user: { id: "owner" } });
  const page = await CityPage();
  expect(identity).toHaveBeenCalledOnce();
  expect(page.props.questHref).toBe("/real-quests");
  expect(page.props.cloudEligible).toBe(true);
  expect(page.props.questTitle).toBeUndefined();
});
it("requires identity before exposing signed-in game controls", async () => {
  identity.mockRejectedValue(new Error("AUTH_REQUIRED"));
  await expect(CityPage()).rejects.toThrow("AUTH_REQUIRED");
});

it("exposes Back to Feed only for accounts with Builder Feed access", async () => {
  identity.mockResolvedValue({ user: { id: "owner" } });
  enabled.mockReturnValue(true);
  access
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false)
    .mockRejectedValueOnce(new Error("unavailable"));
  expect((await CityPage()).props.feedHref).toBe("/builder-feed");
  expect((await CityPage()).props.feedHref).toBeUndefined();
  expect((await CityPage()).props.feedHref).toBeUndefined();
});
