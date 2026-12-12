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
  await page.goto(new URL("/builder-feed", base).href);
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

  const ownerContext = await browser.newContext();
  const viewerContext = await browser.newContext();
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
  const remove = async () => {
    await author.goto(new URL("/builder-feed/profile", base).href);
    const own = author.getByRole("link", { name: label, exact: true });
    if (!(await own.count())) return;
    await own.click();
    await author.getByLabel("More options", { exact: true }).click();
    author.once("dialog", (dialog) => dialog.accept());
    await author
      .getByRole("button", { name: "Remove my video", exact: true })
      .click();
    await expect(
      author.getByRole("article", { name: label, exact: true }),
    ).toHaveCount(0);
  };

  try {
    console.log("Owner account");
    await signIn(author, owner);
    console.log("Owner feed ready");
    await author.getByRole("button", { name: "Post a build" }).click();
    await author
      .locator('dialog[data-feed-composer] input[type="file"]:not([capture])')
      .setInputFiles(clip!);
    await author
      .getByLabel("Add a caption (optional)", { exact: true })
      .fill(label);
    await author.getByRole("button", { name: "Post to feed" }).click();
    const composer = author.locator("dialog[data-feed-composer]");
    try {
      await expect(composer).not.toBeVisible({ timeout: 20_000 });
    } catch {
      const text = await composer.getByRole("status").textContent();
      throw new Error(
        "Posting did not finish: " + (text || "no status provided"),
      );
    }
    await expect(
      author.getByRole("article", { name: label, exact: true }),
    ).toBeVisible({ timeout: 25_000 });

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
    console.log("Viewer playback confirmed");
    await card.getByLabel("More options", { exact: true }).click();
    await card.getByRole("button", { name: "Report video" }).click();
    await card.getByRole("button", { name: "Private information" }).click();
    await expect(card).toHaveCount(0);

    console.log("Viewer report confirmed");
    // Verify removal on an account other than the one that reported the clip.
    await remove();
    await author.goto(watchUrl);
    await expect(
      author.getByRole("article", { name: label, exact: true }),
    ).toHaveCount(0);
    await info.attach("checked", {
      body: "Uploaded synthetic clip, played on another account after reload, reported, removed.",
      contentType: "text/plain",
    });
  } finally {
    await Promise.allSettled([ownerContext.close(), viewerContext.close()]);
  }
});
