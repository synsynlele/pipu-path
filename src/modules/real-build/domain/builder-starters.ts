import { OPEN_QUEST_TOPIC, type BuildChallenge } from "./build";
import { findPathwayQuest, pathwayQuests } from "./pathway-quests";
import { financeStarter, isFinanceStarter } from "./finance-starter";

type StarterChoice = {
  id: string;
  title: string;
  result: string;
  tradeOff: string;
};
type BuilderStarter = {
  label: string;
  heading: string;
  invitation: string;
  realPrompt: string;
  practice: {
    situation: string;
    choices: readonly [StarterChoice, StarterChoice];
  };
  topic: typeof OPEN_QUEST_TOPIC;
  minutes: 15;
  difficulty: 1;
  focus: string;
  challenge: BuildChallenge;
};

const starters = {
  leadership: {
    label: "Leadership Intelligence",
    heading: "Help everyone get a say",
    invitation: "Can you make a group decision fairer?",
    realPrompt:
      "Change one small decision in your study group, club or home. Try a fairer way to listen and see what actually changes.",
    practice: {
      situation:
        "Your club has five minutes to pick a Friday activity. Two members have done all the talking. What would you try?",
      choices: [
        {
          id: "quick_vote",
          title: "Take a quick vote on the ideas already heard",
          result:
            "You finish on time and know which of those ideas has the most votes.",
          tradeOff:
            "The quiet members can vote, but none of their ideas made it onto the list.",
        },
        {
          id: "make_room",
          title: "Give everyone a quiet minute, then invite an idea or a pass",
          result:
            "A quieter member offers an idea the others had not considered.",
          tradeOff:
            "Listening uses some time. You may have to make the final vote quick or agree to finish later.",
        },
      ],
    },
    topic: OPEN_QUEST_TOPIC,
    minutes: 15,
    difficulty: 1,
    focus:
      "Try a fairer way to hear people before making one small decision together.",
    challenge: {
      title: "Make room for one more idea",
      outcome:
        "Try one way to hear more voices during a real, low-stakes decision and see whether it helped.",
      steps: [
        "Pick a small decision your home, club or study group really needs to make. Avoid anything private or upsetting.",
        "Ask a familiar adult or group lead for permission. Explain your idea and ask each person if they want to join. Anyone can pass.",
        "Run a short round: give everyone a moment to think, then invite one idea or a pass before the group decides.",
        "Compare the discussion with how you usually decide. Notice whether a new suggestion was heard or anyone still needed more room.",
        "Save one thing that changed and one thing you would try next time. If nobody opts in, choose another safe opportunity later.",
      ],
      materials: ["An everyday decision", "A familiar, permitted group"],
      evidence:
        "Describe the decision and what changed in the discussion. Do not record anyone's name, private comments, image, or contact information.",
      safety:
        "Only work with people you know who opt in. Ask a trusted adult for help when needed. Let anyone pass or stop. Do not record the conversation.",
    },
  },
  entrepreneurship: {
    label: "Entrepreneurial Intelligence",
    heading: "Make something someone will use",
    invitation: "Can something you make solve an everyday problem?",
    realPrompt:
      "Find a small thing that wastes time, make a first version with what you have, and change it after a real test. No sales needed.",
    practice: {
      situation:
        "Right before club practice, everyone asks where to find the same supplies. You have ten minutes and a few scrap labels. What will you try first?",
      choices: [
        {
          id: "make_many",
          title: "Label every box straight away",
          result:
            "The shelves look organised, but people still look in the wrong place for the most-used supply.",
          tradeOff:
            "You covered more boxes, but learned little about what people actually look for first.",
        },
        {
          id: "test_one",
          title: "Watch what is hard to find, then try one label",
          result:
            "A classmate uses your label to find the tape without asking. You spot where the label could be easier to read.",
          tradeOff:
            "You fixed less today, but found out what made one label useful before making more.",
        },
      ],
    },
    topic: OPEN_QUEST_TOPIC,
    minutes: 15,
    difficulty: 1,
    focus:
      "Make the first useful version of something small and improve it after a real test.",
    challenge: {
      title: "Build one useful thing and test it",
      outcome:
        "Make one small improvement using available materials. Test it in a real routine, then improve one part.",
      steps: [
        "Notice something that regularly wastes time for you or someone you know. Look for a small problem you can safely change.",
        "Ask permission before changing a shared space. If someone wants to help, ask what they find difficult and use their answer to choose one idea.",
        "Build a working first version with things you have, such as a label on an existing container for something hard to find.",
        "Use it for the real task. If a familiar person volunteered, let them try it without coaching. Notice where it saved a step or caused confusion.",
        "Improve one small part and try it again. Save what actually changed, including anything that still did not work.",
      ],
      materials: [
        "Safe things you already have",
        "A familiar, permitted workspace",
      ],
      evidence:
        "Write what you made, what happened when it was tested, and what you changed. Do not include names, payments, photos, or contact details.",
      safety:
        "Use only safe items with permission. Do not spend, sell, or use dangerous tools. Do not contact strangers. Anyone helping can say no or stop.",
    },
  },
} satisfies Record<string, BuilderStarter>;

export type PracticeStarterId = keyof typeof starters;
export type BuilderStarterId = "finance" | PracticeStarterId;
export const practiceStarters: Record<PracticeStarterId, BuilderStarter> =
  starters;

export function findCuratedStarter(id: unknown) {
  if (id === "finance") return financeStarter;
  if (id === "leadership" || id === "entrepreneurship")
    return practiceStarters[id];
  return findPathwayQuest(id);
}

export function isCuratedStarter(title: unknown, source: unknown) {
  return (
    isFinanceStarter(title, source) ||
    (source === "reviewed" &&
      (Object.values(practiceStarters).some(
        (starter) => starter.challenge.title === title,
      ) ||
        pathwayQuests.some((quest) => quest.challenge.title === title)))
  );
}
