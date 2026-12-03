import { ageBands } from "@/modules/identity/domain/identity";
import { OPEN_QUEST_TOPIC, type BuildChallenge } from "./build";

export const financeStarter = {
  topic: OPEN_QUEST_TOPIC,
  minutes: 15,
  difficulty: 1,
  focus:
    "Try protecting what matters most in an everyday plan without spending anything.",
  challenge: {
    title: "Make a plan without spending extra",
    outcome:
      "Plan one real activity using things already available, try it once, and see what you could improve.",
    steps: [
      "Choose a real activity you can safely plan yourself, like a study session or a sketching break.",
      "List what you need for it and what would be nice to have. Use only things already available to you.",
      "Compare two no-spend plans. Pick one that protects what matters most. Note what you decided to skip or reuse.",
      "Try the activity with your plan. Did it work without the thing you skipped? Notice one thing that happened.",
      "Change one part of the plan for next time and save a short note. It's fine if the first try didn't work.",
    ],
    materials: [
      "A scrap of paper or a notes app",
      "Things you already have permission to use",
    ],
    evidence:
      "Write what you needed, what you skipped or reused, and what happened. Keep it private: no names, receipts, account details, or photos.",
    safety:
      "This is a no-spend activity. Do not buy, sell or borrow. Do not use any bank account. Do not contact strangers. Use only familiar, permitted spaces and items.",
  } satisfies BuildChallenge,
} as const;

export const isFinanceStarter = (title: unknown, source: unknown) =>
  source === "reviewed" && title === financeStarter.challenge.title;
export const canTryFinanceStarter = (ageBand: unknown) =>
  ageBands.some((band) => band === ageBand);

export const clubBudget = 2500;
export const clubPlans = [
  {
    id: "materials",
    title: "Keep the new materials, reuse the sign",
    items: [
      { title: "Water", amount: 1500 },
      { title: "New craft materials", amount: 1000 },
    ],
    tradeOff:
      "Everyone gets fresh supplies. The welcome sign will look the same as last time.",
  },
  {
    id: "sign",
    title: "Keep the new sign, use leftover materials",
    items: [
      { title: "Water", amount: 1500 },
      { title: "New welcome sign", amount: 750 },
    ],
    tradeOff:
      "The club gets a new look and keeps some money. Members will need to share the leftover materials.",
  },
] as const;
export function clubBudgetLeft(plan: (typeof clubPlans)[number]) {
  return clubBudget - plan.items.reduce((sum, item) => sum + item.amount, 0);
}
