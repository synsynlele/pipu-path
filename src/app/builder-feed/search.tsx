import Link from "next/link";
import type { SearchResults } from "@/modules/builder-feed/contract";
import { Icon } from "./feed-icon";
import styles from "./screen.module.css";

export function BuilderSearch({
  term,
  result,
  studentResults = null,
  adultSearch = true,
}: {
  term: string;
  result: SearchResults | null;
  studentResults?: string[] | null;
  adultSearch?: boolean;
}) {
  return (
    <section className={styles.activityList} aria-label="Search Builder Feed">
      <h1>
        <Icon name="search" /> Search
      </h1>
      <form action="/builder-feed" className={styles.searchForm}>
        <input type="hidden" name="search" value="1" />
        <label>
          {adultSearch
            ? "Builder name, @handle or video title"
            : "Exact builder @username"}
          <input
            type="search"
            name="q"
            defaultValue={term}
            maxLength={64}
            minLength={2}
            required
          />
        </label>
        <button type="submit">Search</button>
      </form>
      {studentResults !== null ? (
        <div>
          <p>
            Search for shared project clips using the builder’s exact @username.
          </p>
          {studentResults.length ? (
            <>
              <h2>Project clips</h2>
              <ul>
                {studentResults.map((draft) => (
                  <li key={draft}>
                    <Link
                      href={`/builder-feed?student=${draft}`}
                      prefetch={false}
                    >
                      Watch project clip
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : /^@?[a-z][a-z0-9_]{2,29}$/i.test(term) ? (
            <p>No matching project clips.</p>
          ) : null}
        </div>
      ) : null}
      {!adultSearch ? null : !term ? (
        <p>Find a builder or a video.</p>
      ) : term.length < 2 ? (
        <p>Type at least two characters.</p>
      ) : !result ? (
        <p role="status">Search is unavailable right now.</p>
      ) : !result.builders.length && !result.builds.length ? (
        <p>No matching builders or videos.</p>
      ) : (
        <>
          {result.builders.length > 0 && (
            <>
              <h2>Builders</h2>
              <ul>
                {result.builders.map((x) => (
                  <li key={x.id}>
                    <Link
                      href={`/builder-feed/profile?builder=${x.id}`}
                      prefetch={false}
                    >
                      <Icon name="profile" />
                      <span>
                        {x.name}
                        <small>@{x.handle}</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {result.builds.length > 0 && (
            <>
              <h2>Videos</h2>
              <ul>
                {result.builds.map((x) => (
                  <li key={x.id}>
                    <Link
                      href={`/builder-feed?post=${x.id}&author=${x.author}&from=search&q=${encodeURIComponent(term)}`}
                      prefetch={false}
                    >
                      <Icon name="play" />
                      <span>
                        {x.title}
                        <small>@{x.handle}</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
