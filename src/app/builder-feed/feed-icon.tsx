const paths = {
  search: "M16 16l5 5m-3-10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0",
  profile:
    "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2",
  heart:
    "M20.8 4.6a5.3 5.3 0 0 0-7.5 0L12 5.9l-1.3-1.3a5.3 5.3 0 0 0-7.5 7.5L12 21l8.8-8.9a5.3 5.3 0 0 0 0-7.5Z",
  comment:
    "M21 11.5a8.6 8.6 0 0 1-8.6 8.6 9 9 0 0 1-3.7-.8L3 21l1.6-5.5A8.4 8.4 0 0 1 3 11.5a9.1 9.1 0 0 1 18 0Z",
  share: "M12 16V3m-5 5 5-5 5 5M5 13v7h14v-7",
  repost:
    "m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3",
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Zm10 2.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  mute: "M11 5 6 9H3v6h3l5 4V5Zm5 4 5 6m0-6-5 6",
  sound: "M11 5 6 9H3v6h3l5 4V5Zm4 4a4 4 0 0 1 0 6m3-8a7 7 0 0 1 0 10",
  play: "m8 5 12 7-12 7V5Z",
  pause: "M9 5v14m6-14v14",
  feed: "M4 5h16v14H4zM4 9h16m-9 3 3 2-3 2z",
  plus: "M12 4v16M4 12h16",
  quests: "M12 3l2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7L12 3Z",
  city: "M3 21V9h6v12m0 0V3h6v18m0 0V12h6v9M2 21h20",
  next: "m8 10 4 4 4-4",
} as const;
export function Icon({
  name,
  filled = false,
}: {
  name: keyof typeof paths;
  filled?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      stroke="currentColor"
      fill={filled ? "currentColor" : "none"}
      strokeWidth={name === "more" ? 3 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
