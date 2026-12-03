import Link from "next/link";
import type { SavedBuild } from "../domain/build";

type RecordedAttempt = Pick<SavedBuild, "id" | "challenge" | "draft">;

const outcomes = {
  worked: "It worked",
  partly: "Part of it worked",
  not_yet: "It didn’t work yet",
} as const;

function preview(note: string | undefined) {
  const characters = Array.from((note ?? "").trim().replace(/\s+/gu, " "));
  if (characters.length <= 110) return characters.join("");
  return `${characters.slice(0, 109).join("").trimEnd()}…`;
}

export function QuestChangeCard({ attempt }: { attempt: RecordedAttempt }) {
  const { draft } = attempt;
  const entries = [
    ["What I tried and saw", preview(draft.evidence)],
    ["What I learned", preview(draft.reflection)],
    ["What I’ll try next", preview(draft.nextChange)],
  ].filter(([, value]) => value);

  return (
    <section className="build-card mt-6" aria-labelledby="quest-change-heading">
      <p className="text-xs font-bold text-[#5b3dd4]">
        YOUR LAST RECORDED TRY · PRIVATE
      </p>
      <h2 id="quest-change-heading" className="mt-2 text-lg font-extrabold">
        What changed?
      </h2>
      <p className="mt-1 text-sm font-semibold wrap-break-word">
        {attempt.challenge.title}
      </p>
      {draft.outcome ? (
        <p className="mt-2 text-sm leading-6">
          You marked: {outcomes[draft.outcome]}
        </p>
      ) : null}
      {entries.length ? (
        <dl className="mt-3 space-y-2 text-sm leading-6">
          {entries.map(([label, note]) => (
            <div key={label}>
              <dt className="font-bold">{label}</dt>
              <dd className="wrap-break-word">{note}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <Link
        href={`/real-quests/${attempt.id}#evidence-heading`}
        prefetch={false}
        className="mt-2 inline-flex min-h-11 items-center py-2 text-sm font-bold text-[#5b3dd4]"
      >
        Review my attempt →
      </Link>
    </section>
  );
}
