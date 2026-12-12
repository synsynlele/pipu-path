import { z } from "zod";

export const welcomePageSize = 8;
export const welcomeCursor = z.object({
  at: z.iso.datetime({ offset: true }),
  id: z.uuid(),
});
export const welcomePage = z.object({
  clips: z
    .array(z.object({ id: z.uuid(), title: z.string(), src: z.url() }))
    .max(welcomePageSize),
  next: welcomeCursor.nullable(),
});
export type WelcomeCursor = z.infer<typeof welcomeCursor>;
export type WelcomePage = z.infer<typeof welcomePage>;
