import BuilderFeed, { metadata as feedMetadata } from "../page";

export const metadata = {
  ...feedMetadata,
  title: "Builder Profile · PipuPath",
};

export default async function Profile({
  searchParams,
}: {
  searchParams: Promise<{
    builder?: string;
    activity?: string;
    offset?: string;
    result?: string;
  }>;
}) {
  const query = await searchParams;
  return (
    <BuilderFeed
      searchParams={Promise.resolve({
        ...query,
        mine: query.builder ? undefined : "1",
      })}
    />
  );
}
