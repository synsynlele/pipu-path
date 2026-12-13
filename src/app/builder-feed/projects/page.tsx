import { redirect } from "next/navigation";

export default async function LegacyProjects({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const { result } = await searchParams;
  redirect(
    "/builder-feed/profile" +
      (typeof result === "string"
        ? "?result=" + encodeURIComponent(result)
        : ""),
  );
}
