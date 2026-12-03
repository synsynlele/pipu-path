import { expect, it } from "vitest";
import { pathwayQuests } from "./pathway-quests";
import {
  findQuestSetting,
  questSettingIds,
  questSettings,
  questsForSetting,
} from "./quest-settings";

it("uses different meaningful collections from the same thirty quests", () => {
  const catalog = Object.fromEntries(
    pathwayQuests.map((quest) => [quest.id, quest]),
  );
  const shown = new Set<string>();
  for (const { id } of questSettings) {
    const tags = questSettingIds[id];
    expect(new Set(tags).size).toBe(tags.length);
    const matches = questsForSetting(id);
    expect(matches).toHaveLength(tags.length);
    expect(matches.length).toBeLessThan(pathwayQuests.length);
    expect(new Set(matches.map((quest) => quest.pathway)).size).toBe(3);
    expect(new Set(matches.map((quest) => quest.level)).size).toBe(3);
    for (const quest of matches) {
      expect(quest).toBe(catalog[quest.id]);
      shown.add(quest.id);
    }
  }
  expect(shown.size).toBe(30);
  expect(
    questsForSetting("home").some(
      (q) => q.id === "entrepreneurship-family-shop",
    ),
  ).toBe(false);
  expect(
    questsForSetting("workspace").some(
      (q) => q.id === "entrepreneurship-family-shop",
    ),
  ).toBe(true);
});

it("treats a setting as an allowlisted suggestion, not a location or unlocked credential", () => {
  expect(findQuestSetting("neighbourhood")?.label).toBe("Neighbourhood");
  for (const input of [
    undefined,
    "__proto__",
    "city",
    "12 Street Name",
    ["home", "workspace"],
  ]) {
    expect(findQuestSetting(input)).toBeNull();
  }
});
