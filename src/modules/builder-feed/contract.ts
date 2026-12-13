import { z } from "zod";

export const clipBucket = "builder-clips";
export const byteLimit = 6 * 1024 * 1024;
export const pageSize = 8;
export const clipTypes = ["video/mp4", "video/webm"] as const;
export const postFields = z.object({
  title: z.string().trim().min(1).max(90),
  caption: z.string().trim().min(1).max(350),
});
export const reasons = [
  "private_info",
  "harassment",
  "unsafe",
  "other",
] as const;
export const feedAction = z.object({
  id: z.uuid(),
  kind: z.enum([
    "follow",
    "like",
    "view",
    "report",
    "block",
    "remove",
    "repost",
  ]),
  enabled: z.boolean().default(true),
  reason: z.enum(reasons).optional(),
});
export const feedResponse = z.object({
  access: z.boolean(),
  posts: z.array(
    z.object({
      id: z.uuid(),
      author: z.uuid(),
      handle: z.string(),
      title: z.string(),
      caption: z.string(),
      liked: z.boolean(),
      viewed: z.boolean().default(false),
      following: z.boolean(),
      reposted: z.boolean(),
      reshared_by: z.string().nullable(),
      likes: z.number().int().nonnegative(),
      views: z.number().int().nonnegative(),
      comment_count: z.number().int().nonnegative().optional(),
    }),
  ),
});
export type FeedPost = z.infer<typeof feedResponse>["posts"][number];
export function feedEnabled() {
  return process.env.BUILDER_FEED_PILOT === "true";
}

export function builderLandingPath() {
  return feedEnabled() ? "/builder-feed" : "/real-quests";
}

export function isStudentSharingAge(age: string | null | undefined) {
  return age === "13_15" || age === "16_17";
}

export const feedComments = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    body: z.string(),
    mine: z.boolean(),
  }),
);
export type FeedComment = z.infer<typeof feedComments>[number];

export const avatarBucket = "builder-avatars";
export const avatarBytes = 256 * 1024;
export const avatarTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const feedCard = z.object({
  id: z.uuid(),
  handle: z.string(),
  name: z.string(),
  photo: z.boolean(),
});
export const profileFields = z.object({
  name: z.string().trim().max(40),
  photo: z.boolean(),
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{2,29}$/),
  bio: z.string().trim().max(120),
});
export const feedStats = z.object({
  bio: z.string().optional(),
  viewer_follows: z.boolean().optional(),
  followers: z.number(),
  following: z.number(),
  likes: z.number(),
});
export type FeedCard = z.infer<typeof feedCard> & { avatar: string | null };

export const feedActivity = z.array(
  z.object({
    kind: z.enum(["like", "repost", "comment", "follow"]),
    post: z.uuid().nullable(),
    title: z.string().nullable(),
    comment: z.uuid().nullable(),
    actor: z.uuid().nullable(),
    happened: z.string(),
    total: z.number().int().positive(),
    names: z.array(z.string()).min(1),
  }),
);
export type FeedNotice = z.infer<typeof feedActivity>[number];

export const searchResults = z.object({
  builders: z.array(
    z.object({ id: z.uuid(), handle: z.string(), name: z.string() }),
  ),
  builds: z.array(
    z.object({
      id: z.uuid(),
      author: z.uuid(),
      title: z.string(),
      handle: z.string(),
    }),
  ),
});
export type SearchResults = z.infer<typeof searchResults>;

export const feedEngagement = z.object({
  likes: z.number().int().nonnegative(),
  views: z.number().int().nonnegative(),
  people: z.array(
    z.object({ id: z.uuid(), name: z.string(), handle: z.string() }),
  ),
});
export type FeedEngagement = z.infer<typeof feedEngagement>;

export const feedReportQueue = z.array(
  z.object({
    id: z.uuid(),
    author: z.uuid(),
    title: z.string(),
    handle: z.string(),
    reasons: z.array(z.enum(reasons)),
    reports: z.number().int().positive(),
  }),
);
export type FeedReport = z.infer<typeof feedReportQueue>[number];

export const feedCommentReportQueue = z.array(
  z.object({
    id: z.uuid(),
    post: z.uuid(),
    post_author: z.uuid(),
    title: z.string(),
    body: z.string(),
    reports: z.number().int().positive(),
  }),
);
export type FeedCommentReport = z.infer<typeof feedCommentReportQueue>[number];
export const feedBetaTermsVersion = "feed-beta-1";
