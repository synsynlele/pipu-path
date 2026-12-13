import { reportStudentProject } from "@/modules/builder-feed/student-gallery-actions";
import { PostCard } from "./screen";

export function StudentProjectCard({
  id,
  feedPlayback,
}: {
  id: string;
  feedPlayback?: boolean;
}) {
  return (
    <PostCard
      post={{
        id,
        title: "Project build",
        src: `/api/builder-feed/student-clip?draft=${id}`,
      }}
      mine={false}
      audience="project"
      feedPlayback={feedPlayback}
      reportForm={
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
      }
    />
  );
}
