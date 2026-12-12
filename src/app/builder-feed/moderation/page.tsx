import { notFound } from "next/navigation";
import Link from "next/link";
import { BrandMark } from "@/components/brand/brand-mark";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { loadReportQueue } from "@/modules/builder-feed/dal";
import { ModerationList } from "./screen";
import styles from "../screen.module.css";

export const metadata = {
  title: "Builder Feed moderation",
  robots: { index: false, follow: false },
};
export default async function ModerationPage() {
  if (!feedEnabled()) notFound();
  const reports = await loadReportQueue();
  if (!reports) notFound();
  return (
    <main className={styles.shell}>
      <header className={`${styles.bar} ${styles.brandBar}`}>
        <BrandMark href="/builder-feed" inverse className={styles.feedBrand} />
        <Link href="/builder-feed">Back to Discover</Link>
      </header>
      <section className={styles.profilePage}>
        <ModerationList reports={reports} />
      </section>
    </main>
  );
}
