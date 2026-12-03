import {
  pathwayNames,
  pathwayQuests,
  questLevels,
  type PathwayId,
  type PathwayQuest,
} from "../domain/pathway-quests";
import { PathwayQuestStart } from "./pathway-quest-start";

export function PathwayQuestLibrary({ pathway }: { pathway: PathwayId }) {
  const quests = pathwayQuests.filter((quest) => quest.pathway === pathway);
  return (
    <section className="my-4 space-y-4" aria-labelledby="pathway-quests-title">
      <div className="build-card">
        <p className="text-xs font-bold text-[#5b3dd4]">
          {quests.length} REAL-WORLD CHOICES
        </p>
        <h2 id="pathway-quests-title" className="mt-2 text-xl font-extrabold">
          Pick a problem you recognise
        </h2>
        <p className="mt-2 text-sm leading-6">
          Choose any level. There’s nothing to unlock. Use a setting you know,
          and ask permission before involving anyone. If you already have an
          active Quest, you’ll return to it without losing your work.
        </p>
      </div>
      <QuestLevelList quests={quests} />
    </section>
  );
}

export function QuestLevelList({
  quests,
  showPathway = false,
}: {
  quests: readonly PathwayQuest[];
  showPathway?: boolean;
}) {
  const firstLevel = questLevels.find((level) =>
    quests.some((quest) => quest.level === level.id),
  )?.id;
  return (
    <>
      {questLevels.map((level) => {
        const choices = quests.filter((quest) => quest.level === level.id);
        if (!choices.length) return null;
        return (
          <details
            key={level.id}
            name="real-quest-level"
            open={level.id === firstLevel ? true : undefined}
            className="build-card"
          >
            <summary className="cursor-pointer py-2 font-extrabold">
              {level.id}. {level.title}{" "}
              <span className="text-sm font-normal">({choices.length})</span>
            </summary>
            <p className="mt-2 text-sm leading-6">{level.description}</p>
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {choices.map((quest) => (
                <li
                  key={quest.id}
                  className="rounded-xl border border-[#d9ceef] p-4"
                >
                  <p className="text-xs font-semibold text-[#51447a]">
                    {quest.setting}
                  </p>
                  {showPathway ? (
                    <p className="mt-1 text-xs font-bold text-[#5b3dd4]">
                      {pathwayNames[quest.pathway]}
                    </p>
                  ) : null}
                  <h3 className="mt-1 font-bold">{quest.challenge.title}</h3>
                  <p className="mt-2 text-sm leading-6">
                    {quest.challenge.outcome}
                  </p>
                  <p className="mt-2 text-xs">
                    {quest.minutes} min to get started
                    {quest.level === 3 ? " · check again later" : ""}
                  </p>
                  <PathwayQuestStart
                    id={quest.id}
                    title={quest.challenge.title}
                  />
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </>
  );
}
