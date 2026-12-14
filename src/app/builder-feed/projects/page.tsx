import { redirect } from "next/navigation";

export default async function LegacyProjects({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const { result } = await searchParams;
  redirect(
    "/account-privacy" +
      (typeof result === "string"
        ? "?result=" + encodeURIComponent(result)
        : ""),
  );
}
