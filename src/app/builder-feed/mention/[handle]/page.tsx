import { notFound, redirect } from "next/navigation";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { searchBuilders } from "@/modules/builder-feed/dal";

export default async function BuilderMention({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  if (!feedEnabled() || !/^[a-z][a-z0-9_]{2,29}$/.test(handle)) notFound();
  const results = await searchBuilders("@" + handle);
  const builder = results?.builders.find(
    (profile) => profile.handle === handle,
  );
  if (!builder) notFound();
  redirect(`/builder-feed/profile?builder=${builder.id}`);
}
