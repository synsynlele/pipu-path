import Link from "next/link";
import { BrandMark } from "@/components/brand/brand-mark";
import { SignOutForm } from "@/components/navigation/sign-out-form";
import styles from "./screen.module.css";

export function YouthPreview() {
  return (
    <main id="main-content" className={styles.shell}>
      <header className={`${styles.bar} ${styles.brandBar}`}>
        <BrandMark href="/builder-feed" inverse className={styles.feedBrand} />
        <SignOutForm mobile />
      </header>
      <section className={styles.profilePage}>
        <div className={styles.youthPreview}>
          <h1>Builder Feed</h1>
          <p>
            Watch a reviewed example and try your own version in Real Quests.
            Posting isn’t available in this preview.
          </p>
          <article>
            <h2>Give every pencil a place to return</h2>
            <video
              aria-label="Give every pencil a place to return"
              src="/api/builder-feed/preview-media"
              controls
              playsInline
              preload="none"
            />
            <p>
              Try giving something that often goes missing a clear place to
              return. Then check whether it is easier to find next time.
            </p>
            <details>
              <summary>I want to try this</summary>
              <p>
                Pick an item you often have to look for. Choose one
                easy-to-reach spot for it and see whether that helps.
              </p>
            </details>
            <details>
              <summary>I’m not sure where to start</summary>
              <p>
                Start with one pencil or charger, not a whole room. Leave other
                people’s things where they put them.
              </p>
            </details>
            <Link href="/real-quests" prefetch={false}>
              Try my own version
            </Link>
          </article>
          <Link href="/build/play" prefetch={false}>
            Play The Unbuilt City
          </Link>
        </div>
      </section>
    </main>
  );
}
