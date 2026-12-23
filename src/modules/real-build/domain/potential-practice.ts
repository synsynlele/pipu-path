import {
  canRecordAttempt,
  draftSchema,
  isRetiredPaperworkChallenge,
  type SavedBuild,
} from "./build";
import { pathwayNames, pathwayQuests, type PathwayId } from "./pathway-quests";
import { findCuratedStarter } from "./builder-starters";

export type PracticeArea =
  PathwayId | "personal" | "community" | "creation" | "problem-solving";
export const practiceAreas: Record<
  PracticeArea,
  { label: string; action: string }
> = {
  finance: {
    label: pathwayNames.finance,
    action:
      "Make resource choices, compare trade-offs and test a useful change.",
  },
  leadership: {
    label: pathwayNames.leadership,
    action: "Listen, make fair decisions and help people work together.",
  },
  entrepreneurship: {
    label: pathwayNames.entrepreneurship,
    action:
      "Find a need, make a useful solution and test whether people use it.",
  },
  personal: {
    label: "Personal development",
    action: "Notice a habit, test one change and learn whether it lasts.",
  },
  community: {
    label: "Helping others",
    action: "Understand a real need, try a safe change and ask for feedback.",
  },
  creation: {
    label: "Creating useful things",
    action: "Build a working version, test it and improve what does not work.",
  },
  "problem-solving": {
    label: "Real-world problem-solving",
    action: "Observe a problem, compare approaches, act, test and improve.",
  },
};

const reviewed = [
  ...pathwayQuests,
  ...(Object.keys(pathwayNames) as PathwayId[]).flatMap((pathway) => {
    const starter = findCuratedStarter(pathway);
    return starter ? [{ ...starter, pathway }] : [];
  }),
];

/** Recognize a known reviewed starting challenge, never infer a personal talent from a title. */
export function questPracticeArea(
  attempt: SavedBuild,
  previous: readonly SavedBuild[] = [],
): PracticeArea {
  let ancestor = attempt;
  const visited = new Set<string>();
  // Continue a known pathway only when the owner, template and goal all match a saved lineage.
  while (ancestor.previous_attempt_id && !visited.has(ancestor.id)) {
    visited.add(ancestor.id);
    const parent = previous.find(
      (record) =>
        record.id === ancestor.previous_attempt_id &&
        record.user_id === attempt.user_id &&
        record.template_id === attempt.template_id &&
        record.focus === attempt.focus &&
        record.status === "recorded",
    );
    if (!parent) break;
    ancestor = parent;
  }
  if (ancestor.source === "reviewed") {
    const match = reviewed.find(
      (quest) =>
        quest.challenge.title === ancestor.challenge.title &&
        quest.focus === ancestor.focus &&
        quest.topic === ancestor.topic,
    );
    if (match) return match.pathway;
  }
  switch (attempt.challenge.discoveryContext?.kind) {
    case "habit":
      return "personal";
    case "community":
      return "community";
    case "make":
      return "creation";
    default:
      return "problem-solving";
  }
}

export function isPracticeEvidence(attempt: SavedBuild) {
  const draft = draftSchema.safeParse(attempt.draft);
  return (
    attempt.status === "recorded" &&
    Boolean(attempt.recorded_at) &&
    draft.success &&
    canRecordAttempt(draft.data) &&
    !isRetiredPaperworkChallenge(attempt.challenge)
  );
}

/** A private read model over the existing owner-scoped recent history, not mastery or XP. */
export function recentPractice(attempts: readonly SavedBuild[]) {
  const distinct = [
    ...new Map(attempts.map((attempt) => [attempt.id, attempt])).values(),
  ];
  const evidence = distinct.filter(isPracticeEvidence);
  const groups = new Map<
    PracticeArea,
    {
      area: PracticeArea;
      count: number;
      recentId: string;
      improvementAttempts: number;
    }
  >();
  for (const attempt of evidence) {
    const area = questPracticeArea(attempt, distinct);
    const entry = groups.get(area) ?? {
      area,
      count: 0,
      recentId: attempt.id,
      improvementAttempts: 0,
    };
    entry.count += 1;
    const parent = distinct.find(
      (record) =>
        record.id === attempt.previous_attempt_id &&
        record.user_id === attempt.user_id &&
        record.template_id === attempt.template_id &&
        record.focus === attempt.focus &&
        isPracticeEvidence(record),
    );
    if (parent) entry.improvementAttempts += 1;
    groups.set(area, entry);
  }
  return { recorded: evidence.length, groups: [...groups.values()] };
}
