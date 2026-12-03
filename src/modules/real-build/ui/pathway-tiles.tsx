import Link from "next/link";
import {
  pathwayNames,
  pathwayQuests,
  type PathwayId,
} from "../domain/pathway-quests";
import styles from "./pathway-tiles.module.css";

const tiles = [
  { id: "finance", name: "Financial", hint: "Make the most of what you have." },
  {
    id: "leadership",
    name: "Leadership",
    hint: "Help people do something better together.",
  },
  {
    id: "entrepreneurship",
    name: "Entrepreneurial",
    hint: "Make something useful, then test it.",
  },
] as const;

function PathwayIcon({ id }: { id: PathwayId }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={styles.icon}
    >
      <circle cx="32" cy="32" r="29" className={styles.iconPlate} />
      <g
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {id === "finance" ? (
          <>
            <path d="M19 26a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v15a4 4 0 0 1-4 4H23a4 4 0 0 1-4-4z" />
            <path d="m22 22 17-6a3 3 0 0 1 4 3v3m4 8h-8a4 4 0 0 0 0 8h8m-8-4h.1" />
          </>
        ) : id === "leadership" ? (
          <>
            <circle cx="32" cy="25" r="5" />
            <path d="M23 43v-3a9 9 0 0 1 18 0v3M15 40v-2a7 7 0 0 1 5-7m29 9v-2a7 7 0 0 0-5-7M17 27a4 4 0 0 1 5-5m25 5a4 4 0 0 0-5-5" />
          </>
        ) : (
          <>
            <path d="m32 17 14 8v15l-14 8-14-8V25l14-8Z" />
            <path d="m18 25 14 8 14-8M32 33v15m-7-27 14 8v5" />
          </>
        )}
      </g>
      <path
        d="M49 15v8m-4-4h8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PathwayTiles() {
  return (
    <section className="mt-8" aria-labelledby="builder-starters">
      <p className="text-xs font-bold tracking-wide text-[#5b3dd4] uppercase">
        Optional pathways
      </p>
      <h2 id="builder-starters" className="mt-2 text-xl font-extrabold">
        Want an idea to try?
      </h2>
      <p className="mt-2 text-sm leading-6">
        Pick a pathway, or keep working on a problem you choose.
      </p>
      <ul className={styles.grid}>
        {tiles.map(({ id, name, hint }) => {
          const count = pathwayQuests.filter(
            (quest) => quest.pathway === id,
          ).length;
          return (
            <li key={id} className={styles.item}>
              <Link
                href={`/real-quests/${id}`}
                aria-label={`${pathwayNames[id]}, ${count} quests`}
                data-pathway={id}
                className={styles.tile}
              >
                <div className={styles.top}>
                  <PathwayIcon id={id} />
                  <span className={styles.arrow} aria-hidden="true">
                    →
                  </span>
                </div>
                <div className={styles.words}>
                  <span className={styles.name}>{name}</span>
                  <span className={styles.sub}>Intelligence</span>
                  <p className={styles.hint}>{hint}</p>
                  <span className={styles.count}>{count} Quests</span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
