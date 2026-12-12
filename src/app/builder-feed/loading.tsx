import { BrandMark } from "@/components/brand/brand-mark";
import styles from "./screen.module.css";

export default function LoadingBuilderFeed() {
  return (
    <main className={`${styles.shell} ${styles.loadingShell}`}>
      <header className={`${styles.bar} ${styles.brandBar}`}>
        <BrandMark href="/builder-feed" inverse className={styles.feedBrand} />
      </header>
      <div role="status" className={styles.feedLoading}>
        <span className={styles.loadingDots} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>Opening PipuPath…</span>
      </div>
    </main>
  );
}
