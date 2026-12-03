import {
  OPEN_QUEST_TOPIC,
  type BuildChallenge,
  type BuildDifficulty,
} from "./build";

export const pathwayNames = {
  finance: "Financial Intelligence",
  leadership: "Leadership Intelligence",
  entrepreneurship: "Entrepreneurial Intelligence",
} as const;
export type PathwayId = keyof typeof pathwayNames;
type Tier = 1 | 2 | 3;
type Seed = [
  slug: string,
  title: string,
  setting: string,
  goal: string,
  observe: string,
  change: string,
  test: string,
  evidence: string,
];

export const questLevels = [
  {
    id: 1,
    title: "Start small",
    description: "Try one change in an everyday routine.",
  },
  {
    id: 2,
    title: "Work with others",
    description: "Try a change with people who choose to join.",
  },
  {
    id: 3,
    title: "Make it last",
    description:
      "Test your change again and see if it works without your reminders.",
  },
] as const;

const seeds: Record<PathwayId, Record<Tier, Seed[]>> = {
  finance: {
    1: [
      [
        "check-first",
        "Use what you have before replacing it",
        "Home or family shop",
        "Avoid replacing an item you can still use.",
        "Check a small set of safe supplies you have permission to use and find one thing you already have enough of.",
        "Put the item to use in a task you would normally do, instead of reaching for a replacement.",
        "Check whether the existing item did the job and what you no longer needed.",
        "Name the type of item, the replacement you avoided, and whether the existing one worked.",
      ],
      [
        "data-choice",
        "Make one task use less mobile data",
        "Home or shared device",
        "Do a normal task with fewer online steps.",
        "Pick a task such as reading instructions or checking a schedule. Look for information already available offline.",
        "Switch to the saved copy or write just the details you need on scrap paper, then do the task.",
        "Compare how many times you had to go online with the way you normally do it.",
        "Tell us the task and the number of online steps before and after, without device or account details.",
      ],
      [
        "pack-once",
        "Pack what you need before you go",
        "Home or everyday errands",
        "Avoid an unnecessary replacement by using things you already own.",
        "Pick one ordinary outing you already plan to make. Think of one item you often forget and then need to replace.",
        "Pack the permitted item you already have, such as a clean reusable bottle, in time for the outing.",
        "Check whether you used it and whether anything important was still missing.",
        "Write what you brought and what replacement, if any, you avoided.",
      ],
      [
        "repair-or-reuse",
        "Get another use from something worn",
        "Home or a familiar workspace",
        "Compare safe reuse with replacing a low-risk item.",
        "Choose something simple you are allowed to handle, such as a folder that has lost its old label.",
        "Reuse it in a new way using things already available; for example, turn the folder around and relabel it.",
        "Compare a normal use before and after. Check whether it meets the need or still needs replacing.",
        "Share what would have needed replacing and how the reused item performed.",
      ],
    ],
    2: [
      [
        "shared-supplies",
        "Agree on what to use first",
        "Family or neighbours you know",
        "Help a small group choose how to use shared supplies without spending.",
        "With permission, ask people who opt in which of two ordinary uses for safe shared supplies matters most.",
        "Agree which use to cover first and put that supply in the place where it will actually be used.",
        "Check whether the priority use was covered and what the other use gave up or used instead.",
        "Write the two uses and the effect of putting one first, without naming anyone.",
      ],
      [
        "family-visit",
        "Make a welcome plan using what is there",
        "Home or a family visit already planned",
        "Run one part of a gathering with existing items.",
        "With a trusted adult, choose a real task for an already planned visit, such as setting out seating or keeping games easy to find.",
        "Compare two no-spend options. Set up the one that meets the important need with items you have permission to use.",
        "Use it during the visit or a normal family get-together and check what people still needed.",
        "Record what the group kept, reused or skipped and what changed.",
      ],
      [
        "waste-count",
        "Save supplies from going unused",
        "Home or family workspace",
        "Help familiar people use an existing supply before opening more.",
        "With permission, choose a safe item like paper or clean spare containers. Notice how many usable ones get overlooked in a usual task.",
        "Agree with anyone affected and arrange the usable spares where they can be picked up first.",
        "Check a normal task to see how many spares were used and whether fewer new items were opened.",
        "Write an anonymous before-and-after count. Do not record stock values.",
      ],
    ],
    3: [
      [
        "refill-cue",
        "Make a refill cue that somebody else can use",
        "Home or a familiar shared space",
        "Find out whether a simple cue prevents waste or unnecessary replacement.",
        "Find a safe shared supply that people often miss. With permission, check what usually makes them open more.",
        "Place a clear reuse-first cue beside it, such as an empty-container symbol next to the stack of clean spares.",
        "Check two ordinary uses on separate occasions. Notice if the next person finds the spares without being reminded.",
        "Compare what happened on both occasions and describe one change that would keep the cue useful.",
      ],
      [
        "stock-signal",
        "Show when materials actually run low",
        "Home, family shop or maker space",
        "Test a simple stock signal without using prices or business records.",
        "Ask the familiar person who manages a non-sensitive supply which safe items are often mistaken for being finished.",
        "Put a small reversible marker at a useful point, such as one row left. Agree who can reset it after restocking.",
        "Check two normal uses with the owner. See if the marker was understood and whether it helped someone decide to wait or tell the owner.",
        "Describe the signal and what it prevented. Leave out money figures, orders and business details.",
      ],
      [
        "keep-available",
        "Keep a shared item available for longer",
        "Home or cooperative space you already use",
        "Build a reuse routine that others can follow without you.",
        "With an adult or space owner, pick a safe item people often give up on too soon, such as a scrap-paper tray.",
        "Make a visible place and a one-line rule for putting reusable items back. Have one willing person help try it.",
        "Check on two later occasions whether people reach for a reusable item without you telling them.",
        "Write what was reused, when the system failed, and what you would change to make it stick.",
      ],
    ],
  },
  leadership: {
    1: [
      [
        "one-promise",
        "Keep one small promise",
        "Home or everyday work with an adult",
        "Find a better way to follow through on a real commitment.",
        "Choose one safe thing you already agreed to do, such as putting materials back after use.",
        "Set up a reminder where the activity happens and do the job at the agreed time.",
        "Check whether you finished without another person having to remind you, and see what got in the way.",
        "Describe your promise, what helped you keep it, and how you would make it simpler next time.",
      ],
      [
        "listen-once",
        "Ask before assuming",
        "Family or a familiar neighbour",
        "Use one person's preference to make an everyday task easier.",
        "Choose a small task that affects someone you know. Ask if they want to share one thing that would help.",
        "Make one safe change they are comfortable with, like where a shared item gets put back.",
        "Try the task and check whether the new arrangement solved what the person actually meant.",
        "Write the change and its effect without sharing private comments or names.",
      ],
      [
        "share-space",
        "Make room for someone else",
        "Home or a familiar shared space",
        "Notice one small barrier and take initiative to remove it.",
        "Look for something small that makes a shared everyday task harder, such as a surface covered in items you own.",
        "With permission, move your items out of the way and leave a clear space for the next person.",
        "Observe the next normal use and check whether there is enough room and if anything still gets in the way.",
        "Describe what changed and whether the space stayed usable.",
      ],
      [
        "ask-for-help",
        "Give a clear hand when someone is stuck",
        "Home or a familiar workspace",
        "Offer useful help without taking the task away.",
        "Ask someone you know if they want help with a familiar, safe task you can already do.",
        "Show or demonstrate just one useful step, then let them choose if they want to try it.",
        "Check whether that step became easier. If they didn't want help, respect that and choose another occasion.",
        "Write what you offered and what you learned about helping without taking over.",
      ],
    ],
    2: [
      [
        "share-job",
        "Share a recurring job more fairly",
        "Family or neighbours you know",
        "Agree and test a small change to a safe shared task.",
        "With a familiar adult, invite everyone affected to say whether they want to help with a regular safe task. Anyone can pass.",
        "Agree on two small roles and try them once, keeping responsibilities age-appropriate and voluntary.",
        "Compare the usual routine with this one. Check who had to do extra work and whether the arrangement felt fair.",
        "Record the change in roles and what worked, without identifying anyone.",
      ],
      [
        "hear-more",
        "Make a small decision with more voices",
        "Family or a group you already know",
        "Try a fair way to hear overlooked ideas without making people speak.",
        "Choose a genuine low-stakes choice and ask all involved whether they want to try a different way to decide.",
        "Run one quiet thinking minute, then invite a suggestion or a pass before deciding together.",
        "Check whether a suggestion came up that would otherwise have been missed and whether anyone was pressured.",
        "Describe the decision process and what changed. Leave out individual comments and identities.",
      ],
      [
        "take-turns",
        "Make waiting for a turn feel fairer",
        "Home or a familiar community space",
        "Try a simple agreed turn system for something safe that people share.",
        "Ask people you know whether they want to improve how they take turns using a low-risk item or space.",
        "Set up one visible turn cue with their permission, such as putting a token where the current user can pass it on.",
        "Observe a normal use and check whether anyone had to ask again or got skipped.",
        "Describe what made waiting fairer and how the rule could improve.",
      ],
    ],
    3: [
      [
        "handover",
        "Pass on a task without a long explanation",
        "Family or a familiar project",
        "Test whether someone can take over a simple responsibility with confidence.",
        "With a trusted adult or space owner, choose one safe task a willing person could learn and agree what done looks like.",
        "Demonstrate the task once. Leave one clear visual or written cue for where to start and where things go.",
        "On two ordinary occasions, check whether they can do it without you stepping in and ask what was unclear.",
        "Note what worked without a reminder and one improvement to the handover.",
      ],
      [
        "inclusion-cue",
        "Keep a fair decision habit going",
        "Family, familiar group or neighbourhood gathering",
        "Leave behind a simple way for people to keep hearing different views.",
        "Ask a trusted adult and the group if they want to keep a low-stakes habit that lets people suggest an idea or pass.",
        "Introduce a short cue that an everyday meeting host can use to give everybody a chance before deciding.",
        "With consent, observe two real decisions. Check whether someone else used the cue and whether a different idea was heard.",
        "Write whether the routine still worked without your lead, without saying who spoke or what they said.",
      ],
      [
        "shared-space",
        "Leave a shared space easier to look after",
        "Familiar home, courtyard or community space",
        "Build a small routine people choose to maintain.",
        "With permission, choose a small, safe shared area where people often forget to put permitted items away.",
        "Agree a simple reset cue and set up a visible home for the items. Let people choose if they want to help.",
        "Check two later uses. Notice whether the area stayed usable without one person always doing the work.",
        "Write what stayed in place, where the routine broke down, and one change that would share the load.",
      ],
    ],
  },
  entrepreneurship: {
    1: [
      [
        "find-tools",
        "Make a frequently used item easier to find",
        "Home or family workspace",
        "Build a small fix for an everyday search problem.",
        "Pick one safe item you have to search for often. Notice exactly where you get stuck.",
        "Make a clearly marked home for it with an existing clean container or shelf.",
        "Try the next normal use. Compare how many places you check before and after.",
        "Write what you made, what it saved, and what you would improve.",
      ],
      [
        "carry-better",
        "Stop losing a small item inside your bag",
        "Home, travel preparation or everyday errands",
        "Make and test a better way to carry something you already use.",
        "Notice a lightweight item that often gets lost inside your own bag or drawer.",
        "Reuse a clean pouch or container and put it in one consistent place to hold that item.",
        "Use it for a normal day and test how easily you can find the item when needed.",
        "Describe what you used and whether finding the item got easier.",
      ],
      [
        "easy-guide",
        "Make one confusing task easier to start",
        "Home or familiar workspace",
        "Build a small sign or cue people can actually use.",
        "Pick a regular safe task where the first step is often forgotten, such as where to return a shared game.",
        "With permission, place a simple useful cue right where the task starts, using existing materials.",
        "Use the cue in the real routine. Check whether it helped you start without stopping to think or ask.",
        "Write what your cue changed and what still needs to be clearer.",
      ],
      [
        "reuse-maker",
        "Give unused material a useful job",
        "Home or a familiar making space",
        "Make one useful object that solves a small everyday problem.",
        "Find a clean, low-risk item you can reuse with permission, such as an empty lightweight box.",
        "Make it useful for an immediate need, such as keeping craft pieces together rather than scattered.",
        "Try it during the actual activity. Check whether it holds what you need without adding another annoying step.",
        "Write what became easier and one thing you would adjust.",
      ],
    ],
    2: [
      [
        "two-users",
        "Build for the person who actually needs it",
        "Home or neighbourhood with people you know",
        "Test a useful first version with a willing person, rather than guessing.",
        "Ask someone you know if there is one small thing they want easier. Listen before choosing a solution.",
        "Build one reversible version with items you already have permission to use, such as a label or organiser.",
        "Let them choose whether to try it in the real task. Watch where it helps or still gets in the way.",
        "Write what they could do with your fix and what you would change. Do not record their identity.",
      ],
      [
        "family-shop",
        "Make something in a family workspace easier to find",
        "A familiar adult's shop or workspace",
        "Help the owner test a useful change without making a sale.",
        "Ask the owner which safe tool or non-sensitive supply regularly costs time to find. Do not involve customers.",
        "With permission, put one clear label or physical marker where it can guide the owner to the item.",
        "Invite the owner to try it in a normal task. Check how many places they looked before they found the item.",
        "Write what improved and what confused the owner. Do not share business or customer information.",
      ],
      [
        "access-cue",
        "Test a cue that works for more than one person",
        "Family home or familiar shared space",
        "Make one everyday instruction easier to understand for different people.",
        "Ask willing familiar people what makes a small everyday task hard to follow, such as telling two storage boxes apart.",
        "Make one high-contrast, easy-to-understand cue with existing materials and attach it with permission.",
        "Try it in the real routine. Check whether the willing users interpret it the same way or need a different cue.",
        "Write what your testers could do, not their names or personal details.",
      ],
    ],
    3: [
      [
        "use-again",
        "Improve a useful thing until it gets used again",
        "Family home or a familiar workspace",
        "Refine a real solution and check whether it earns repeat use.",
        "Pick a small fix you can safely make for a recurring problem. Ask the people affected if they want to help.",
        "Test one version during the real task, then change one thing that made it awkward.",
        "Check two later uses. Notice whether someone chooses to use the revised version when you are not reminding them.",
        "Write what changed between versions and whether it was chosen again.",
      ],
      [
        "maintainable",
        "Make a solution somebody else can maintain",
        "Home, family shop or a place you already help",
        "Check whether a useful change survives normal use without you.",
        "Find a safe recurring problem, like shared parts getting mixed together. Ask permission and find one willing person to help.",
        "Make a reusable holder or layout, and leave an easy way to put everything back after use.",
        "Across two normal uses, check whether it still works and whether somebody else could reset it.",
        "Describe the change, the first thing that broke down, and how you would make upkeep simpler.",
      ],
      [
        "trial-compare",
        "Find out which fix people actually keep",
        "Familiar family or community space",
        "Compare two small real versions and keep the more useful one.",
        "Choose a low-risk recurring problem and agree with willing users what an improvement would look like.",
        "Build two small reversible versions with available materials, such as two places to put a sign. Try them one at a time.",
        "Check the same everyday outcome across both trials. Compare which version needs less explanation or saves more steps.",
        "Record the trade-off, which version you kept, and what you would test next. No money or sales needed.",
      ],
    ],
  },
};

const permission =
  "Work only in familiar, permitted places. Ask a trusted adult when needed. Anyone involved must opt in and can stop. Do not spend or share private details.";

export type PathwayQuest = {
  id: string;
  pathway: PathwayId;
  level: Tier;
  setting: string;
  topic: typeof OPEN_QUEST_TOPIC;
  minutes: 15 | 30 | 60;
  difficulty: BuildDifficulty;
  focus: string;
  challenge: BuildChallenge;
};

const levels: readonly Tier[] = [1, 2, 3];
export const pathwayQuests: readonly PathwayQuest[] = (
  Object.keys(pathwayNames) as PathwayId[]
).flatMap((pathway) =>
  levels.flatMap((level) =>
    seeds[pathway][level].map(
      ([slug, title, setting, goal, observe, change, test, evidence]) => ({
        id: `${pathway}-${slug}`,
        pathway,
        level,
        setting,
        topic: OPEN_QUEST_TOPIC,
        minutes: level === 1 ? 15 : level === 2 ? 30 : 60,
        difficulty: level,
        focus: goal,
        challenge: {
          title,
          outcome: goal,
          steps: [
            "Choose a real situation you can safely change with things you already have. Use the suggested setting or pick another familiar one.",
            observe,
            change,
            test,
            "Notice what you would keep or change next time. Record only what actually happened, even if your first try did not work.",
          ],
          materials: ["Safe things you already have permission to use"],
          evidence,
          safety: permission,
        },
      }),
    ),
  ),
);

export function findPathwayQuest(id: unknown) {
  return pathwayQuests.find((quest) => quest.id === id) ?? null;
}
