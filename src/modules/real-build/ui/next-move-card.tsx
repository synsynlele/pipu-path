"use client";

import Link from "next/link";
import { nextMove, type SavedNoteState } from "../domain/next-move";
import { useGuideStage } from "./use-guide-stage";

export function NextMoveCard({
  id,
  title,
  steps,
  note,
  needsReplacement,
}: {
  id: string;
  title: string;
  steps: string[];
  note: SavedNoteState;
  needsReplacement?: boolean;
}) {
  const stage = useGuideStage(id);
  const move = nextMove(steps, stage, note, needsReplacement);
  return (
    <section
      className="build-card mt-6 overflow-hidden border-[#cdbdf6]"
      aria-labelledby="next-move-title"
    >
      <p className="text-xs font-extrabold tracking-wide text-[#5b3dd4] uppercase">
        Your next move
      </p>
      <h2 id="next-move-title" className="mt-2 text-xl font-extrabold">
        {title}
      </h2>
      <div className="mt-4 rounded-xl border border-[#d9ceef] bg-[#f6f1ff] p-4 text-[#302057]">
        <p className="text-xs font-extrabold uppercase">{move.label}</p>
        <p className="mt-2 line-clamp-5 text-sm leading-6 break-words">
          {move.instruction}
        </p>
      </div>
      <Link
        href={`/real-quests/${id}#${move.anchor}`}
        className="build-primary mt-4 w-full"
      >
        Continue my Quest →
      </Link>
      <p className="mt-3 text-xs leading-5 text-[#595977]">
        No need to start over. Your saved notes are private.
      </p>
    </section>
  );
}
