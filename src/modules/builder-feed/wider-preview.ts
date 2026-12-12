import "server-only";
import { z } from "zod";
import { feedClient } from "./dal";
import { previewDemoObject, previewDemoUrl } from "./preview-demo";

const previews = z.array(
  z.object({ id: z.uuid(), title: z.string(), object_path: z.string() }),
);
const reports = z.array(
  z.object({
    id: z.uuid(),
    title: z.string(),
    reports: z.number().int().nonnegative(),
    inspired: z.number().int().nonnegative(),
    unclear: z.number().int().nonnegative(),
  }),
);

export async function loadWiderPreview() {
  const { client, rpc } = await feedClient();
  const result = await rpc("builder_feed_preview_list", {});
  const parsed = previews.safeParse(result.data);
  if (result.error || !parsed.success) return null;
  if (!parsed.data.length) return [];
  const objects = parsed.data
    .map(({ object_path }) => object_path)
    .filter((path) => path !== previewDemoObject);
  const signed = objects.length
    ? await client.storage
        .from("builder-preview")
        .createSignedUrls(objects, 180)
    : null;
  const urls = new Map(signed?.data?.map((row) => [row.path, row.signedUrl]));
  urls.set(previewDemoObject, previewDemoUrl);
  return parsed.data.flatMap(({ id, title, object_path }) => {
    const src = urls.get(object_path);
    return src ? [{ id, title, src }] : [];
  });
}

export async function loadWiderPreviewReports() {
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_preview_reports", {});
  const parsed = reports.safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : null;
}
