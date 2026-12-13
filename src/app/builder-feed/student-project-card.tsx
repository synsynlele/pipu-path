import { reportStudentProject } from "@/modules/builder-feed/student-gallery-actions";
import styles from "./screen.module.css";

export function StudentProjectCard({ id }: { id: string }) {
  return (
    <article
      className={`${styles.reel} ${styles.studentReel}`}
      aria-label="Student project"
    >
      <video
        aria-label="Student project video"
        src={`/api/builder-feed/student-clip?draft=${id}`}
        preload="none"
        muted
        playsInline
        controls
      />
      <aside className={styles.studentReelActions}>
        <h2>Student build</h2>
        <p>Shared with eligible students and educators</p>
        <details>
          <summary>Report this clip</summary>
          <form action={reportStudentProject}>
            <input type="hidden" name="draft" value={id} />
            <label>
              Reason
              <select name="reason" required defaultValue="">
                <option value="" disabled>
                  Choose a reason
                </option>
                <option value="private_info">Personal information</option>
                <option value="unsafe">Unsafe content</option>
                <option value="other">Something else</option>
              </select>
            </label>
            <button type="submit">Send report</button>
          </form>
        </details>
      </aside>
    </article>
  );
}
