import "server-only";
import { feedClient } from "./dal";
import { feedEnabled } from "./contract";

export async function canWatchYouthPreview() {
  if (!feedEnabled()) return false;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_youth_preview_allowed", {});
  return !result.error && result.data === true;
}
