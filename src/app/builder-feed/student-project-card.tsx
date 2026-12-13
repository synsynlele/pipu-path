import { reportStudentProject } from "@/modules/builder-feed/student-gallery-actions";
import { StudentReelVideo } from "./student-reel-video";
import styles from "./screen.module.css";

export function StudentProjectCard({
  id,
  feedPlayback,
  overlay,
}: {
  id: string;
  feedPlayback?: boolean;
  overlay?: boolean;
}) {
  return (
    <article
      className={`${styles.reel} ${styles.studentReel}`}
      aria-label="Project clip"
      data-playable
    >
      <StudentReelVideo id={id} feedPlayback={feedPlayback} overlay={overlay} />
      <aside className={styles.studentReelActions}>
        <h2>Project build</h2>
        <p>Shared with approved PipuPath participants</p>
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
                <option value="other">Not a build</option>
              </select>
            </label>
            <button type="submit">Send report</button>
          </form>
        </details>
      </aside>
    </article>
  );
}
