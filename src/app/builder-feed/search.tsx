import Link from "next/link";
import type { SearchResults } from "@/modules/builder-feed/contract";
import { Icon } from "./feed-icon";
import styles from "./screen.module.css";

export function BuilderSearch({
  term,
  result,
}: {
  term: string;
  result: SearchResults | null;
}) {
  return (
    <section className={styles.activityList} aria-label="Search Builder Feed">
      <h1>
        <Icon name="search" /> Search
      </h1>
      <form action="/builder-feed" className={styles.searchForm}>
        <input type="hidden" name="search" value="1" />
        <label>
          Builder name, @handle or video title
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
      {!term ? (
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
