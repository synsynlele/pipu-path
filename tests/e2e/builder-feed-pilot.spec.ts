import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const base = process.env.E2E_BUILDER_BASE;
const clip = process.env.E2E_BUILDER_CLIP;
const owner = [
  process.env.E2E_BUILDER_OWNER_EMAIL,
  process.env.E2E_BUILDER_OWNER_PASSWORD,
] as const;
const viewer = [
  process.env.E2E_BUILDER_VIEWER_EMAIL,
  process.env.E2E_BUILDER_VIEWER_PASSWORD,
] as const;

async function signIn(
  page: Page,
  credentials: readonly [string | undefined, string | undefined],
) {
  console.log("Opening email sign-in");
  await page.goto(new URL("/login?next=/builder-feed", base).href);
  await page.getByLabel("Email address").fill(credentials[0]!);
  await page.getByLabel("Password").fill(credentials[1]!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  console.log("Email sign-in submitted");
  await expect
    .poll(() => new URL(page.url()).pathname, { timeout: 20_000 })
    .not.toBe("/login");
  console.log("Email sign-in complete");
  await expect(page).toHaveURL(/\/builder-feed$/);
  await expect(
    page.getByRole("button", { name: "Post a build" }),
  ).toBeVisible();
}

test("isolated Builder Feed: upload, play from another account, report, remove", async ({
  browser,
}, info) => {
  test.skip(
    !base ||
      !clip ||
      !owner.every(Boolean) ||
      !viewer.every(Boolean) ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "A verified isolated test host and two disposable adult accounts are required.",
  );
  test.setTimeout(120_000);
  const host = new URL(base!).hostname;
  expect(host).not.toMatch(/(?:^|\.)pipupath\.name\.ng$/i);
  expect(owner[0]).not.toBe(viewer[0]);

  const ownerContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const viewerContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const author = await ownerContext.newPage();
  const reader = await viewerContext.newPage();
  for (const p of [author, reader]) {
    p.on("pageerror", (error) => {
      console.log(
        "Browser page error:",
        error.name,
        error.message.replace(/https?:\/\/[^\s]+/g, "[redacted-url]"),
      );
    });
    p.on("requestfailed", (req) => {
      const url = new URL(req.url());
      if (
        ["localhost", "127.0.0.1"].includes(url.hostname) &&
        url.pathname.startsWith("/storage/v1/")
      )
        console.log(
          "Browser storage request failed:",
          req.failure()?.errorText,
        );
    });
    p.on("response", (response) => {
      const url = new URL(response.url());
      if (url.pathname.startsWith("/storage/v1/"))
        console.log(
          "Browser storage response:",
          response.request().method(),
          response.status(),
        );
    });
    p.setDefaultTimeout(10_000);
    p.setDefaultNavigationTimeout(20_000);
  }
  const label = `Synthetic release test ${crypto.randomUUID().slice(0, 8)}`;
  const secondLabel = `Newer build ${crypto.randomUUID().slice(0, 8)}`;
  const remove = async (title: string) => {
    await author.goto(new URL("/builder-feed/profile", base).href);
    const own = author.getByRole("link", { name: title, exact: true });
    await expect(own).toBeVisible();
    await own.click();
    await expect(author).toHaveURL(/\/builder-feed\?post=/);
    await expect(
      author.getByRole("article", { name: title, exact: true }),
    ).toBeVisible();
    await author.getByLabel("More options", { exact: true }).click();
    author.once("dialog", (dialog) => dialog.accept());
    await author
      .getByRole("button", { name: "Remove my video", exact: true })
      .click();
    await expect(
      author.getByRole("article", { name: title, exact: true }),
    ).toHaveCount(0);
  };

  try {
    console.log("Owner account");
    await signIn(author, owner);
    console.log("Owner feed ready");
    const composer = author.locator("dialog[data-feed-composer]");
    let allowUpload: (() => void) | undefined;
    const waitBeforeUpload = new Promise<void>((resolve) => {
      allowUpload = resolve;
    });
    await author.route(
      "**/storage/v1/object/builder-clips/**",
      async (route) => {
        if (route.request().method() === "POST") await waitBeforeUpload;
        await route.continue();
      },
    );
    async function post(
      title: string,
      proveProgress = false,
      makePublic = false,
    ) {
      await author.getByRole("button", { name: "Post a build" }).click();
      await composer
        .locator('input[type="file"]:not([capture])')
        .setInputFiles(clip!);
      await composer
        .getByLabel("Add a caption (optional)", { exact: true })
        .fill(title);
      if (process.env.BUILDER_FEED_PUBLIC_WELCOME === "true") {
        await expect(
          composer.getByRole("radio", { name: "Signed-in only" }),
        ).toBeChecked();
        if (makePublic)
          await composer.getByRole("radio", { name: "Make public" }).check();
      }
      await composer.getByRole("button", { name: "Post to feed" }).click();
      if (proveProgress) {
        try {
          await expect(composer.getByRole("status")).toHaveText(
            /Uploading… \d+%/,
          );
        } finally {
          allowUpload?.();
        }
      }
      try {
        await expect(composer).not.toBeVisible({ timeout: 20_000 });
      } catch {
        const status = await composer.getByRole("status").textContent();
        throw new Error(
          "Posting did not finish: " + (status || "no status provided"),
        );
      }
      await expect(author.getByRole("article").first()).toHaveAccessibleName(
        title,
        { timeout: 25_000 },
      );
      await expect(author).toHaveURL(/posted=[0-9a-f-]+/i);
    }
    await post(label, true);
    await post(secondLabel);
    const newer = author.getByRole("article", {
      name: secondLabel,
      exact: true,
    });
    const older = author.getByRole("article", { name: label, exact: true });
    await expect(
      newer.getByRole("button", { name: "Share my video" }),
    ).toBeInViewport();
    await expect(older).not.toBeInViewport();
    await newer.getByRole("button", { name: "Turn sound on" }).click();
    await expect(newer.locator("video")).toHaveJSProperty("muted", false);
    // Wait for real playback to finish and open the previous build without a swipe.
    await expect(older).toBeInViewport({ ratio: 0.75, timeout: 15_000 });
    await expect
      .poll(() =>
        older
          .locator("video")
          .evaluate((el: HTMLVideoElement) => el.currentTime),
      )
      .toBeGreaterThan(0);
    await expect(older.locator("video")).toHaveJSProperty("muted", false);
    await older.getByRole("button", { name: "Mute video" }).click();
    await expect(older.locator("video")).toHaveJSProperty("muted", true);
    await expect(newer.locator("video")).toHaveJSProperty("muted", true);

    const profileTab = author
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "Profile" });
    await profileTab.click();
    await expect(author).toHaveURL(/builder-feed\/profile$/);
    await expect(
      author.getByRole("heading", { name: "My posts" }),
    ).toBeVisible();
    const encoded = await author.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 900;
      const ctx = canvas.getContext("2d")!;
      const data = ctx.createImageData(canvas.width, canvas.height);
      for (let i = 0; i < data.data.length; i += 4) {
        data.data[i] = Math.floor(Math.random() * 256);
        data.data[i + 1] = Math.floor(Math.random() * 256);
        data.data[i + 2] = Math.floor(Math.random() * 256);
        data.data[i + 3] = 255;
      }
      ctx.putImageData(data, 0, 0);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    const inputPhoto = Buffer.from(encoded, "base64");
    expect(inputPhoto.byteLength).toBeGreaterThan(256 * 1024);
    await author.getByText("Edit Profile", { exact: true }).click();
    await author.getByLabel("Profile photo", { exact: true }).setInputFiles({
      name: "oversized-test-photo.png",
      mimeType: "image/png",
      buffer: inputPhoto,
    });
    const stored = author.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname.includes(
          "/storage/v1/object/builder-avatars/",
        ),
    );
    await author
      .getByRole("button", { name: "Save profile", exact: true })
      .click();
    const result = await stored;
    expect(result.ok()).toBe(true);
    const bytes = result.request().postDataBuffer()?.byteLength ?? 0;
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(128 * 1024 + 4096); // includes multipart framing
    await expect(
      author.getByText("Feed profile saved.", { exact: true }),
    ).toBeVisible();
    const avatar = author.locator('[style*="background-image: url"]').first();
    await expect(avatar).toBeVisible();
    const avatarSize = await avatar.evaluate(async (el) => {
      const url = (el as HTMLElement).style.backgroundImage.slice(5, -2);
      const image = new Image();
      image.src = url;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    });
    expect(avatarSize[0]).toBeLessThanOrEqual(512);
    expect(avatarSize[0] / avatarSize[1]).toBeCloseTo(4 / 3, 2);
    await author
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "Feed", exact: true })
      .click();
    await expect(author).toHaveURL(/builder-feed$/);
    await expect(author.getByRole("article").first()).toHaveAccessibleName(
      secondLabel,
    );
    await author
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "City", exact: true })
      .click();
    await expect(author).toHaveURL(/build\/play$/);
    await expect(
      author.getByRole("button", { name: "Sign out" }),
    ).toBeVisible();
    const city = author.frameLocator('iframe[title^="The Unbuilt City"]');
    const welcomeExit = city
      .getByRole("link", { name: "Back to Feed ↗" })
      .and(city.locator(".welcome-journey"));
    await expect(welcomeExit).toBeInViewport();
    await expect(
      author.getByRole("button", { name: "Back to Feed" }),
    ).toHaveCount(0);
    await welcomeExit.click();
    const exitDialog = author.getByRole("dialog", { name: "Return to Feed" });
    await expect(exitDialog).toBeVisible();
    await exitDialog.getByRole("button", { name: "Stay in my city" }).click();
    await city.locator("#start").click();
    const cityExit = author.getByRole("button", { name: "Back to Feed" });
    await expect(cityExit).toBeInViewport();
    await expect(
      author.getByRole("button", { name: /Real Quests/ }),
    ).toHaveCount(0);
    await cityExit.click();
    await exitDialog
      .getByRole("button", { name: "Continue without saving" })
      .click();
    await expect(author).toHaveURL(/builder-feed$/);
    await expect(
      author.getByRole("navigation", { name: "PipuPath navigation" }),
    ).toBeVisible();
    console.log("City tab returned to Feed");

    console.log(
      "Profile tab, large photo compression, and return to Feed verified",
    );
    console.log("Upload visible to owner");
    await signIn(reader, viewer);
    console.log("Viewer feed ready");
    await reader.getByRole("link", { name: "Search", exact: true }).click();
    await reader.getByRole("searchbox").fill(label);
    await reader.getByRole("button", { name: "Search", exact: true }).click();
    await reader.getByRole("link", { name: new RegExp(label) }).click();
    // Client-side Link navigation must settle before reloading the result.
    await expect(reader).toHaveURL(/\/builder-feed\?post=[0-9a-f-]+/i);
    const watchUrl = reader.url();
    const card = reader.getByRole("article", { name: label, exact: true });
    await expect(card).toBeVisible();
    console.log("Viewer opened search result");
    await reader.reload();
    await expect(reader).toHaveURL(watchUrl);
    await expect(card).toBeVisible();
    const media = card.locator("video");
    await media.evaluate(async (el) => {
      if (!(el instanceof HTMLVideoElement)) throw new Error("Expected video.");
      if (el.paused) await el.play();
    });
    await expect
      .poll(() =>
        media.evaluate((el) =>
          el instanceof HTMLVideoElement ? el.currentTime : 0,
        ),
      )
      .toBeGreaterThan(0.2);
    if (process.env.BUILDER_FEED_PUBLIC_WELCOME === "true") {
      const guest = await browser.newPage({
        viewport: { width: 360, height: 720 },
      });
      try {
        const welcome = new URL("/", base).href;
        await guest.goto(welcome);
        await expect(guest.getByRole("heading", { name: label })).toHaveCount(
          0,
        );

        const ownerCard = author.getByRole("article", {
          name: label,
          exact: true,
        });
        const welcomeToggle = async (makePublic: boolean) => {
          const menuItem = ownerCard.getByRole("button", {
            name: makePublic
              ? "Show on public welcome"
              : "Remove from public welcome",
          });
          if (!(await menuItem.isVisible()))
            await ownerCard.getByLabel("More options", { exact: true }).click();
          if (makePublic) author.once("dialog", (dialog) => dialog.accept());
          await menuItem.click();
          await expect(
            ownerCard.getByText(
              makePublic
                ? "Your video is on the public welcome screen."
                : "Your video is off the public welcome screen.",
            ),
          ).toBeVisible();
        };

        await welcomeToggle(true);
        await guest.reload();
        await expect(guest.getByRole("heading", { name: label })).toBeVisible();
        await expect(
          guest.getByRole("heading", { name: secondLabel }),
        ).toHaveCount(0);
        await expect(guest.getByRole("link")).toHaveCount(2);
        await expect(guest.getByRole("navigation")).toHaveCount(0);
        const guestVideo = guest
          .locator("video")
          .and(guest.getByLabel(label, { exact: true }));
        await guestVideo.evaluate(async (video: HTMLVideoElement) => {
          video.muted = true;
          await video.play();
        });
        await expect
          .poll(() =>
            guestVideo.evaluate((video: HTMLVideoElement) => video.currentTime),
          )
          .toBeGreaterThan(0.2);
        await expect(
          card.getByRole("button", { name: "Show on public welcome" }),
        ).toHaveCount(0);
        await welcomeToggle(false);
        await guest.reload();
        await expect(guest.getByRole("heading", { name: label })).toHaveCount(
          0,
        );
      } finally {
        await guest.close();
      }
    }
    console.log("Viewer playback confirmed");
    await card.getByRole("button", { name: "Repost", exact: true }).click();
    await expect(
      card.getByRole("button", { name: "Undo repost" }),
    ).toHaveAttribute("aria-pressed", "true");
    await card.getByRole("button", { name: "Undo repost" }).click();
    await expect(
      card.getByRole("button", { name: "Repost", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
    await card.getByLabel("More options", { exact: true }).click();
    await card.getByRole("button", { name: "Report video" }).click();
    await card.getByRole("button", { name: "Private information" }).click();
    await expect(card).toHaveCount(0);

    console.log("Viewer report confirmed");
    // Verify removal on an account other than the one that reported the clip.
    await remove(label);
    await remove(secondLabel);
    if (process.env.BUILDER_FEED_PUBLIC_WELCOME === "true") {
      const publicLabel =
        "Public from posting " + crypto.randomUUID().slice(0, 8);
      await author.goto(new URL("/builder-feed", base).href);
      await post(publicLabel, false, true);
      const anonymous = await browser.newPage();
      try {
        await anonymous.goto(new URL("/", base).href);
        await expect(
          anonymous
            .locator("video")
            .and(anonymous.getByLabel(publicLabel, { exact: true })),
        ).toBeVisible();
        await expect(anonymous.getByRole("link")).toHaveCount(2);
        // Remove from the newly posted card so the test cannot silently
        // skip removal while navigating away from the composer redirect.
        const publicCard = author.getByRole("article", {
          name: publicLabel,
          exact: true,
        });
        await expect(publicCard).toBeVisible();
        await publicCard.getByLabel("More options", { exact: true }).click();
        author.once("dialog", (dialog) => dialog.accept());
        await publicCard
          .getByRole("button", { name: "Remove my video" })
          .click();
        await expect(publicCard).toHaveCount(0);
        await anonymous.reload();
        await expect(
          anonymous
            .locator("video")
            .and(anonymous.getByLabel(publicLabel, { exact: true })),
        ).toHaveCount(0);
      } finally {
        await anonymous.close();
      }
    }
    await author.goto(watchUrl);
    await expect(
      author.getByRole("article", { name: label, exact: true }),
    ).toHaveCount(0);
    await author.goto(new URL("/builder-feed/profile", base).href);
    await author.getByRole("button", { name: "Sign out" }).click();
    await expect(author).toHaveURL(/builder-feed$/);
    await expect(
      author.getByRole("link", { name: "Create account" }),
    ).toBeVisible();
    await expect(author.locator("video")).toHaveCount(0);
    await info.attach("checked", {
      body: "Upload progress, newest-first, automatic next clip, playback from another account, repost and undo, report and remove.",
      contentType: "text/plain",
    });
  } finally {
    await Promise.allSettled([ownerContext.close(), viewerContext.close()]);
  }
});

test("a new signed-in member joins, posts, receives activity and has a reported comment reviewed", async ({
  browser,
}) => {
  const candidate = [
    process.env.E2E_BUILDER_BETA_EMAIL,
    process.env.E2E_BUILDER_BETA_PASSWORD,
  ] as const;
  const moderator = [
    process.env.E2E_BUILDER_MODERATOR_EMAIL,
    process.env.E2E_BUILDER_MODERATOR_PASSWORD,
  ] as const;
  test.skip(
    !base ||
      !clip ||
      !candidate.every(Boolean) ||
      !viewer.every(Boolean) ||
      !moderator.every(Boolean) ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "Three isolated accounts are required.",
  );
  expect(["localhost", "127.0.0.1"]).toContain(new URL(base!).hostname);
  test.setTimeout(120_000);
  const contexts = await Promise.all(
    [1, 2, 3].map(() =>
      browser.newContext({ viewport: { width: 390, height: 844 } }),
    ),
  );
  const [member, reader, reviewer] = await Promise.all(
    contexts.map((c) => c.newPage()),
  );
  const sql = (statement: string) =>
    execFileSync("npx", ["supabase", "db", "query", "--local", statement], {
      stdio: ["ignore", "ignore", "inherit"],
      timeout: 25_000,
    });
  const title = "New builder " + crypto.randomUUID().slice(0, 8);
  const comment = "I tried that layout and put the tools closer together.";
  const feed = new URL("/builder-feed", base).href;
  const activity = new URL("/builder-feed/profile?activity=1", base).href;
  try {
    await member.goto(new URL("/login?next=/builder-feed", base).href);
    await member.getByLabel("Email address").fill(candidate[0]!);
    await member.getByLabel("Password").fill(candidate[1]!);
    await member.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(member).toHaveURL(feed);
    await expect(
      member.getByRole("button", { name: "Join Builder Feed" }),
    ).toHaveCount(0);
    await expect(
      member.getByRole("button", { name: "Post a build" }),
    ).toHaveCount(0);

    sql("update builder_feed_private.beta_settings set enrollment_open=true");
    await member.reload();
    await member.getByRole("checkbox", { name: /I agree/ }).check();
    await member.getByRole("button", { name: "Join Builder Feed" }).click();
    await expect(
      member.getByRole("button", { name: "Post a build" }),
    ).toBeVisible();
    await member.goto(new URL("/", base).href);
    await expect(member).toHaveURL(/\/builder-feed$/);

    await member.getByRole("button", { name: "Post a build" }).click();
    const composer = member.locator("dialog[data-feed-composer]");
    await composer
      .locator('input[type="file"]:not([capture])')
      .setInputFiles(clip!);
    await composer
      .getByLabel("Add a caption (optional)", { exact: true })
      .fill(title);
    await composer.getByRole("button", { name: "Post to feed" }).click();
    await expect(
      member.getByRole("article", { name: title, exact: true }),
    ).toBeVisible({ timeout: 20_000 });

    await signIn(reader, viewer);
    await reader.getByRole("link", { name: "Search", exact: true }).click();
    await reader.getByRole("searchbox").fill(title);
    await reader.getByRole("button", { name: "Search", exact: true }).click();
    await reader.getByRole("link", { name: new RegExp(title) }).click();
    const watch = reader.getByRole("article", { name: title, exact: true });
    await expect(watch).toBeVisible();
    const watchUrl = reader.url();
    const media = watch.locator("video");
    await media.evaluate(async (video: HTMLVideoElement) => {
      if (video.paused) await video.play();
    });
    await expect
      .poll(() =>
        media.evaluate((video: HTMLVideoElement) => video.currentTime),
      )
      .toBeGreaterThan(0.2);
    await watch.getByRole("button", { name: "Comments" }).click();
    await reader.getByLabel("Comment on the build").fill(comment);
    await reader.getByRole("button", { name: "Post comment" }).click();
    await expect(reader.getByText(comment, { exact: true })).toBeVisible();

    await member.goto(activity);
    await member.getByRole("link", { name: /commented on your build/ }).click();
    await expect(member.getByText(comment, { exact: true })).toBeVisible();
    await member.getByRole("button", { name: "Report comment" }).click();
    await expect(member.getByText(comment, { exact: true })).toHaveCount(0);
    await signIn(reviewer, moderator);
    await reviewer.goto(new URL("/builder-feed/moderation", base).href);
    const entry = reviewer.getByRole("listitem").filter({ hasText: comment });
    await expect(entry).toBeVisible();
    reviewer.once("dialog", (dialog) => dialog.accept());
    await entry.getByRole("button", { name: "Hide comment" }).click();
    await expect(
      reviewer.getByText("Comment hidden.", { exact: true }),
    ).toBeVisible();
    await expect(entry).toHaveCount(0);

    await reader.goto(watchUrl);
    await expect(watch).toBeVisible();
    await watch.getByRole("button", { name: "Comments" }).click();
    await expect(reader.getByText(/No comments yet/)).toBeVisible();
    await expect(reader.getByText(comment, { exact: true })).toHaveCount(0);
    await member.goto(activity);
    await expect(
      member.getByRole("link", { name: /commented on your build/ }),
    ).toHaveCount(0);

    const anonymous = await browser.newPage();
    try {
      await anonymous.goto(watchUrl);
      await expect(
        anonymous.getByRole("article", { name: title, exact: true }),
      ).toHaveCount(0);
      await expect(anonymous.locator("video")).toHaveCount(0);
      await expect(
        anonymous
          .getByRole("link", { name: "Sign in", exact: true })
          .or(anonymous.getByRole("button", { name: "Sign in", exact: true })),
      ).toBeVisible();
      if (process.env.BUILDER_FEED_PUBLIC_WELCOME === "true") {
        await member.goto(watchUrl);
        const ownClip = member.getByRole("article", {
          name: title,
          exact: true,
        });
        await ownClip.getByLabel("More options", { exact: true }).click();
        member.once("dialog", (dialog) => dialog.accept());
        await ownClip
          .getByRole("button", { name: "Show on public welcome" })
          .click();
        await expect(ownClip.getByRole("status")).toHaveText(
          "Your video is on the public welcome screen.",
        );
        await anonymous.reload();
        await expect(
          anonymous.getByRole("article", { name: title, exact: true }),
        ).toBeVisible();
        sql(
          "update builder_feed_private.beta_settings set enrollment_open=false",
        );
        await anonymous.reload();
        await expect(
          anonymous.getByRole("article", { name: title, exact: true }),
        ).toHaveCount(0);
      }
    } finally {
      await anonymous.close();
    }
    console.log(
      "Ordinary signed-in join, posting, playback, Activity, identified comment hiding, anonymous denial passed",
    );
  } finally {
    sql("update builder_feed_private.beta_settings set enrollment_open=false");
    await Promise.allSettled(contexts.map((c) => c.close()));
  }
});

test("signed-out visitors can find Builder Feed without seeing any media", async ({
  page,
}) => {
  test.skip(
    !base || process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "A verified isolated test host is required.",
  );
  expect(["localhost", "127.0.0.1"]).toContain(new URL(base!).hostname);
  await page.goto(new URL("/", base).href);
  await expect(page).toHaveURL(/builder-feed$/);
  await expect(
    page.getByRole("heading", { name: "Builder Feed" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toHaveAttribute("href", "/login?next=/builder-feed");
  await expect(
    page.getByRole("link", { name: "Create account", exact: true }),
  ).toHaveAttribute("href", "/signup");
  await expect(page.getByRole("link")).toHaveCount(2);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.locator("video, iframe")).toHaveCount(0);
  await page.goto(new URL("/continue", base).href);
  await expect(page).toHaveURL(/builder-feed$/);
  await expect(page.getByRole("button", { name: "Post a build" })).toHaveCount(
    0,
  );
});

test("scrolling the signed-out Feed reaches older public builds, but not signed-in-only builds", async ({
  page,
}) => {
  test.skip(
    !base ||
      !clip ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes" ||
      process.env.BUILDER_FEED_PUBLIC_WELCOME !== "true",
    "Uses disposable media and database only.",
  );
  test.setTimeout(90_000);
  const { createClient } = await import("@supabase/supabase-js");
  const { readFile } = await import("node:fs/promises");
  const { execFileSync } = await import("node:child_process");
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  expect(["localhost", "127.0.0.1"]).toContain(url.hostname);
  expect(["localhost", "127.0.0.1"]).toContain(new URL(base!).hostname);
  const supabase = createClient(
    url.href,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const { data, error } = await supabase.auth.admin.listUsers();
  expect(error).toBeNull();
  const creator = data.users.find((user) => user.email === owner[0]);
  expect(creator?.email).toMatch(/^feed-owner-.*@example\.test$/);
  const ids = Array.from({ length: 10 }, () => crypto.randomUUID());
  const names = ids.map((id) => `${creator!.id}/${id}`);
  const sql = (statement: string) =>
    execFileSync("npx", ["supabase", "db", "query", "--local", statement], {
      stdio: ["ignore", "ignore", "inherit"],
      timeout: 20_000,
    });
  const content = await readFile(clip!);
  try {
    await Promise.all(
      names.map(async (name) => {
        const { error: uploadError } = await supabase.storage
          .from("builder-clips")
          .upload(name, content, { contentType: "video/webm" });
        expect(uploadError).toBeNull();
      }),
    );
    sql(`insert into builder_feed_private.posts(id,author_id,handle,title,caption) values
      ${ids.map((id, i) => `('${id}','${creator!.id}','feed_owner','Public paging clip ${i}','Synthetic only')`).join(",")}`);
    sql(`insert into builder_feed_private.welcome_clips(post,shared_at) values
      ${ids
        .slice(0, 9)
        .map((id, i) => `('${id}',now()-make_interval(secs => ${i}))`)
        .join(",")}`);
    await page.setViewportSize({ width: 360, height: 720 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(new URL("/", base).href);
    const first = page.getByRole("article", {
      name: "Public paging clip 0",
      exact: true,
    });
    const second = page.getByRole("article", {
      name: "Public paging clip 1",
      exact: true,
    });
    const reel = page.getByRole("region", { name: "Public builds" });
    await expect(first).toBeInViewport({ ratio: 0.9 });
    await expect(second).not.toBeInViewport();
    const firstBox = await first.boundingBox();
    const reelBox = await reel.boundingBox();
    expect(firstBox?.height).toBeCloseTo(reelBox!.height, 0);
    await expect(
      page.getByRole("link", { name: "Create account" }),
    ).toBeInViewport();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeInViewport();
    await expect(
      page.getByRole("article", { name: "Public paging clip 8", exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Load more builds" })
      .scrollIntoViewIfNeeded();
    await expect(
      page.getByRole("article", { name: "Public paging clip 8", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("article", { name: "Public paging clip 9", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole("link")).toHaveCount(2);
    await expect(page.getByRole("navigation")).toHaveCount(0);
  } finally {
    sql(
      `delete from builder_feed_private.posts where id in (${ids.map((id) => `'${id}'`).join(",")})`,
    );
    await supabase.storage.from("builder-clips").remove(names);
  }
});

test("reviewed teen Feed requires dedicated permission and withdraws immediately", async ({
  browser,
  page,
  request,
}) => {
  test.skip(
    !base ||
      !viewer.every(Boolean) ||
      !owner.every(Boolean) ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "A verified isolated app and Supabase are required.",
  );
  expect(["localhost", "127.0.0.1"]).toContain(new URL(base!).hostname);
  expect(["localhost", "127.0.0.1"]).toContain(
    new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname,
  );
  test.setTimeout(90_000);
  const { createClient } = await import("@supabase/supabase-js");
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
  const email = `feed-teen-${crypto.randomUUID()}@example.test`;
  const password = `Feed-${crypto.randomUUID()}!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user)
    throw new Error("Could not create disposable teen account");
  const teen = data.user.id;
  const grant = crypto.randomUUID();
  const code = crypto
    .randomUUID()
    .replaceAll("-", "")
    .slice(0, 16)
    .toUpperCase();
  expect(teen).toMatch(/^[0-9a-f-]{36}$/);
  const sql = (statement: string) =>
    execFileSync("npx", ["supabase", "db", "query", "--local", statement], {
      timeout: 20000,
      stdio: ["ignore", "ignore", "inherit"],
    });
  const media = new URL("/api/builder-feed/preview-media", base).href;
  const title = "Give every pencil a place to return";
  const range = { headers: { Range: "bytes=0-31" } };
  const guardianContext = await browser.newContext();
  const otherContext = await browser.newContext();
  try {
    sql(
      `update public.profiles set age_band='13_15', onboarding_status='stage_3_ready', safeguarding_review_required=false, username='yproof_${teen.slice(0, 8)}' where id='${teen}'`,
    );
    sql(
      `update public.onboarding_checkpoints set current_step='completed',status='completed', resume_path='/app',completed_at=now() where user_id='${teen}'`,
    );
    sql(`insert into public.guardian_authorization_requests(id,minor_user_id, request_code,status,guardian_user_id,guardian_relationship,policy_version,granted_at)
      select '${grant}','${teen}','${code}','granted',id,'legal_guardian','test-only',now() from public.profiles where username='feed_viewer'`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(new URL("/login?next=/builder-feed", base).href);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/builder-feed$/, { timeout: 20000 });
    expect((await request.get(media, range)).status()).toBe(404);
    expect((await page.request.get(media, range)).status()).toBe(404);

    sql(
      "update builder_feed_private.youth_preview_settings set enabled=true,intake_open=true",
    );
    const guardian = await guardianContext.newPage();
    await signIn(guardian, viewer);
    await guardian.goto(new URL("/guardian", base).href);
    await guardian.getByLabel(/I consent to reviewed Feed viewing/).check();
    await guardian
      .getByRole("button", { name: "Request reviewed viewing" })
      .click();
    await expect(
      guardian.getByText(/Access stays off while we verify/),
    ).toBeVisible();
    const other = await otherContext.newPage();
    await signIn(other, owner);
    await other.goto(new URL("/guardian", base).href);
    await expect(
      other.getByRole("button", { name: "Withdraw viewing permission" }),
    ).toHaveCount(0);
    expect((await page.request.get(media, range)).status()).toBe(404);
    sql(`insert into builder_feed_private.youth_preview_permissions
      (guardian_request_id,permission_version,verified_at,expires_at,review_receipt)
      values('${grant}','reviewed-feed-viewing-v1',now(),now()+interval '1 day',gen_random_uuid())`);
    await page.reload();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Try my own version" }),
    ).toHaveAttribute("href", "/real-quests");
    await expect(
      page.getByRole("button", { name: "Post a build" }),
    ).toHaveCount(0);
    await page.getByText("I want to try this", { exact: true }).click();
    await expect(page.getByText(/Pick an item you often/)).toBeVisible();
    const clip = await page.request.get(media, range);
    expect(clip.status()).toBe(206);
    expect(clip.headers()["cache-control"]).toContain("no-store");
    expect((await clip.body()).length).toBe(32);
    expect((await request.get(media, range)).status()).toBe(404);

    await guardian.reload();
    await guardian
      .getByRole("button", { name: "Withdraw viewing permission" })
      .click();
    await expect(
      guardian.getByText("Viewing request withdrawn."),
    ).toBeVisible();
    expect((await page.request.get(media, range)).status()).toBe(404);
    await page.reload();
    await expect(page.getByRole("heading", { name: title })).toHaveCount(0);
  } finally {
    sql(
      "update builder_feed_private.youth_preview_settings set enabled=false,intake_open=false",
    );
    await Promise.allSettled([guardianContext.close(), otherContext.close()]);
    await admin.auth.admin.deleteUser(teen);
  }
});
