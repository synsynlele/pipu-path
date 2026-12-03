import { pathwayQuests } from "./pathway-quests";

export const questSettings = [
  {
    id: "home",
    label: "Home",
    hint: "Make an everyday routine or shared space easier.",
  },
  {
    id: "neighbourhood",
    label: "Neighbourhood",
    hint: "Try a small change in a familiar place with people you know.",
  },
  {
    id: "workspace",
    label: "Shop & Workspace",
    hint: "Improve how someone finds, uses or looks after a thing they work with.",
  },
] as const;
export type QuestSettingId = (typeof questSettings)[number]["id"];

// Tags are editorial suggestions, not geolocation or eligibility rules.
// A quest always keeps the same ID and action, however it is discovered.
export const questSettingIds = {
  home: [
    "finance-check-first",
    "finance-data-choice",
    "finance-pack-once",
    "finance-repair-or-reuse",
    "finance-family-visit",
    "finance-refill-cue",
    "leadership-one-promise",
    "leadership-share-job",
    "leadership-take-turns",
    "leadership-shared-space",
    "entrepreneurship-find-tools",
    "entrepreneurship-carry-better",
    "entrepreneurship-reuse-maker",
    "entrepreneurship-access-cue",
    "entrepreneurship-use-again",
    "entrepreneurship-trial-compare",
  ],
  neighbourhood: [
    "finance-shared-supplies",
    "finance-refill-cue",
    "finance-keep-available",
    "leadership-listen-once",
    "leadership-share-space",
    "leadership-share-job",
    "leadership-hear-more",
    "leadership-take-turns",
    "leadership-inclusion-cue",
    "leadership-shared-space",
    "entrepreneurship-two-users",
    "entrepreneurship-access-cue",
    "entrepreneurship-trial-compare",
  ],
  workspace: [
    "finance-check-first",
    "finance-repair-or-reuse",
    "finance-waste-count",
    "finance-refill-cue",
    "finance-stock-signal",
    "leadership-one-promise",
    "leadership-ask-for-help",
    "leadership-handover",
    "entrepreneurship-find-tools",
    "entrepreneurship-easy-guide",
    "entrepreneurship-reuse-maker",
    "entrepreneurship-family-shop",
    "entrepreneurship-use-again",
    "entrepreneurship-maintainable",
  ],
} satisfies Record<QuestSettingId, string[]>;

export function findQuestSetting(value: unknown) {
  return questSettings.find((setting) => setting.id === value) ?? null;
}

export function questsForSetting(id: QuestSettingId) {
  const relevant = new Set(questSettingIds[id]);
  return pathwayQuests.filter((quest) => relevant.has(quest.id));
}
