import { notFound } from "next/navigation";
import Link from "next/link";
import { SignOutForm } from "@/components/navigation/sign-out-form";
import { BrandMark } from "@/components/brand/brand-mark";
import { feedEnabled } from "@/modules/builder-feed/contract";
import {
  loadCommentReportQueue,
  loadReportQueue,
} from "@/modules/builder-feed/dal";
import { ModerationList } from "./screen";
import styles from "../screen.module.css";

export const metadata = {
  title: "Builder Feed moderation",
  robots: { index: false, follow: false },
};
export default async function ModerationPage() {
  if (!feedEnabled()) notFound();
  const [reports, comments] = await Promise.all([
    loadReportQueue(),
    loadCommentReportQueue(),
  ]);
  if (!reports) notFound();
  return (
    <main className={styles.shell}>
      <header className={`${styles.bar} ${styles.brandBar}`}>
        <BrandMark href="/builder-feed" inverse className={styles.feedBrand} />
        <Link href="/builder-feed">Back to Discover</Link>
        <SignOutForm mobile />
      </header>
      <section className={styles.profilePage}>
        <ModerationList reports={reports} comments={comments} />
      </section>
    </main>
  );
}
