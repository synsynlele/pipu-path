import { execFileSync } from "node:child_process";
import { expect, test, type Locator, type Page } from "@playwright/test";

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

async function expectImmersiveFeed(
  page: Page,
  video: Locator,
  fit?: "cover" | "contain",
) {
  await expect(page.getByRole("main")).toHaveAttribute(
    "data-feed-overlay",
    "true",
  );
  await expect(page.getByText("PipuPath", { exact: true })).toBeVisible();
  const region = page.locator("[data-feed-scroll]");
  const [frame, reel, viewport] = await Promise.all([
    video.boundingBox(),
    region.boundingBox(),
    page.getByRole("main").boundingBox(),
  ]);
  expect(frame).not.toBeNull();
  expect(reel).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(frame!.height).toBe(viewport!.height);
  expect(frame!.width).toBe(viewport!.width);
  expect(reel).toEqual(viewport);
  if (fit) await expect(video).toHaveCSS("object-fit", fit);
  await expect(page.getByRole("main").locator("header").first()).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
}

async function expectReadable(target: Locator) {
  await expect(target).toBeVisible();
  const contrast = await target.evaluate((element) => {
    const values = (color: string) => color.match(/[\d.]+/g)?.map(Number) ?? [];
    const lum = (color: string) =>
      values(color)
        .slice(0, 3)
        .map((channel) => {
          const s = channel / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const label = getComputedStyle(element);
    const text = label.webkitTextFillColor || label.color;
    let parent: Element | null = element;
    while (parent) {
      const fill = getComputedStyle(parent).backgroundColor;
      const channels = values(fill);
      if (channels.length === 3 || channels[3] === 1) {
        const pair = [lum(text), lum(fill)].sort((a, b) => b - a);
        return (pair[0] + 0.05) / (pair[1] + 0.05);
      }
      parent = parent.parentElement;
    }
    return 0;
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
}

async function appearanceMatrix(page: Page, check: () => Promise<void>) {
  for (const [preference, system, resolved] of [
    ["light", "dark", "light"],
    ["dark", "light", "dark"],
    ["system", "light", "light"],
    ["system", "dark", "dark"],
  ] as const) {
    await page.emulateMedia({ colorScheme: system });
    await page.evaluate((value) => {
      localStorage.setItem("pipupath:feed-appearance", value);
      window.dispatchEvent(new Event("storage"));
    }, preference);
    const main = page.getByRole("main");
    await expect(main).toHaveAttribute("data-feed-theme", preference);
    await expect(main).toHaveCSS("color-scheme", resolved);
    await check();
  }
}

async function expectIdleClipRecovery(
  page: Page,
  clip: Locator,
  audience: string,
) {
  await clip.evaluate((video: HTMLVideoElement) => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    video.currentTime = 0;
  });
  // Supabase signs to whole-second precision. Keep the two URL issuances distinct.
  await page.waitForTimeout(1_100);
  const original = await clip.getAttribute("src");
  const response = page.waitForResponse((r) => {
    const url = new URL(r.url());
    return (
      url.pathname === "/api/builder-feed/clip-source" &&
      url.searchParams.get("audience") === audience
    );
  });
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    const real = Date.now.bind(Date);
    Date.now = () => real() + 4 * 60_000;
    document.dispatchEvent(new Event("visibilitychange"));
    Date.now = real;
  });
  expect((await response).ok()).toBe(true);
  await expect(clip).not.toHaveAttribute("src", original ?? "");
  await expect
    .poll(() => clip.evaluate((video: HTMLVideoElement) => video.currentTime))
    .toBeGreaterThan(0.1);
}

test("sign-in and sign-up remain readable on a narrow phone in both device palettes", async ({
  page,
}) => {
  test.skip(
    !base || process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "Requires the isolated app.",
  );
  await page.setViewportSize({ width: 320, height: 660 });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [path, title] of [
      ["/login", "Welcome back"],
      ["/signup", "Join PipuPath"],
    ] as const) {
      await page.goto(new URL(path, base).href);
      await expect(
        page.getByRole("heading", { name: title, exact: true }),
      ).toBeVisible();
      await expectReadable(page.getByLabel("Email address"));
      await expectReadable(page.getByLabel("Password", { exact: false }));
      await expectReadable(page.getByText("Use at least 10 characters."));
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
    }
  }
});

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
    // Creator-level Follow works before posting and the scoped handle finds the same profile.
    await author.goto(new URL("/builder-feed/profile", base).href);
    const ownAppearance = author.getByRole("combobox", {
      name: "Feed appearance",
    });
    await expect(ownAppearance).toHaveValue("system");
    await ownAppearance.selectOption("light");
    await expect(author.getByRole("main")).toHaveCSS("color-scheme", "light");
    await author.reload();
    await expect(ownAppearance).toHaveValue("light");
    await ownAppearance.selectOption("system");
    const ownEditor = author.getByText("Edit Profile", { exact: true });
    await ownEditor.click();
    const newHandle = "maker_" + crypto.randomUUID().slice(0, 8);
    await author.getByLabel("Feed @username").fill(newHandle);
    await author.getByLabel("Short bio").fill("I make things easier to fix.");
    await author
      .getByRole("button", { name: "Save profile", exact: true })
      .click();
    await expect(
      author.getByText("Feed profile saved.", { exact: true }),
    ).toBeVisible();
    await expect(
      author.getByText("@" + newHandle, { exact: true }),
    ).toBeVisible();
    await signIn(reader, viewer);
    await reader.goto(
      new URL("/builder-feed?search=1&q=%40" + newHandle, base).href,
    );
    await reader
      .getByRole("link", { name: new RegExp("@" + newHandle) })
      .click();
    await expect(
      reader.getByText("I make things easier to fix.", { exact: true }),
    ).toBeVisible();
    await expect(
      reader.getByRole("combobox", { name: "Feed appearance" }),
    ).toHaveCount(0);
    await expect(reader.getByText("Edit Profile", { exact: true })).toHaveCount(
      0,
    );
    await reader.getByRole("button", { name: "Follow", exact: true }).click();
    await expect(
      reader.getByRole("button", { name: "Unfollow", exact: true }),
    ).toBeVisible();
    await reader.reload();
    await expect(
      reader.getByRole("button", { name: "Unfollow", exact: true }),
    ).toBeVisible();
    await reader.getByRole("button", { name: "Unfollow", exact: true }).click();
    await expect(
      reader.getByRole("button", { name: "Follow", exact: true }),
    ).toBeVisible();
    await author.goto(new URL("/builder-feed", base).href);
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
    await expectImmersiveFeed(author, newer.locator("video"));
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
    // A manual swipe back restarts the previous build instead of resuming at its end.
    await newer.evaluate((article) =>
      article.scrollIntoView({ block: "start", behavior: "instant" }),
    );
    await expect(newer).toBeInViewport({ ratio: 0.75 });
    await expect
      .poll(() =>
        newer
          .locator("video")
          .evaluate(
            (el: HTMLVideoElement) =>
              !el.paused && el.currentTime < el.duration / 2,
          ),
      )
      .toBe(true);
    const options = newer.getByLabel("More options", { exact: true });
    await options.click();
    // Opening options must keep playback running without advancing the reel.
    await expect(newer.locator("video")).toHaveJSProperty("paused", false);
    await newer.locator("video").dispatchEvent("ended");
    await expect(newer).toBeInViewport({ ratio: 0.75 });
    await options.click();
    const tail = author.locator("[data-feed-continuation]");
    await expect(tail.getByRole("link", { name: "Continue feed" })).toHaveCSS(
      "opacity",
      "0",
    );
    await tail.evaluate((marker) =>
      marker.scrollIntoView({ block: "end", behavior: "instant" }),
    );
    await expect(author).toHaveURL(/cycle=1/);
    await author.emulateMedia({ reducedMotion: "reduce" });
    const firstBeforeQuests = await author
      .getByRole("article")
      .first()
      .getAttribute("aria-label");
    const tabs = author.getByRole("navigation", {
      name: "PipuPath navigation",
    });
    await tabs.getByRole("link", { name: "Quests", exact: true }).click();
    await expect(author).toHaveURL(/\/real-quests(?:\?|$)/);
    await expectReadable(
      author.getByText("1. Try a small build", { exact: true }),
    );
    await expectReadable(
      author.getByText("Find a Quest for where you are", { exact: true }),
    );
    await author.setViewportSize({ width: 320, height: 660 });
    const paths = author.getByRole("link", {
      name: /^(Financial|Leadership|Entrepreneurial) Intelligence, \d+ quests/,
    });
    await expect(paths).toHaveCount(3);
    // Measure together: browser scroll anchoring can shift the viewport between calls.
    const pathPositions = await paths.evaluateAll((links) =>
      links.map((link) => {
        const box = link.getBoundingClientRect();
        return { x: box.left, top: box.top, bottom: box.bottom };
      }),
    );
    expect(pathPositions.map((p) => p.x)).toEqual(
      Array(3).fill(pathPositions[0].x),
    );
    expect(pathPositions[1].top).toBeGreaterThanOrEqual(
      pathPositions[0].bottom,
    );
    expect(pathPositions[2].top).toBeGreaterThanOrEqual(
      pathPositions[1].bottom,
    );
    const discoveryField = author.getByLabel(/What problem do you care about/);
    if (await discoveryField.isVisible()) {
      await discoveryField.fill(
        "Tools keep getting mixed up in our workshop. I want to label each space.",
      );
      for (let step = 0; step < 2; step++)
        await author
          .getByRole("button", { name: "Continue →", exact: true })
          .click();
      const minutes = author.getByRole("group", {
        name: "Time for your first session",
      });
      const sessionChoices = minutes.getByRole("radio");
      await expect(sessionChoices).toHaveCount(3);
      const sessionPositions = await sessionChoices.evaluateAll((choices) =>
        choices.map((choice) => {
          const box = choice.closest("label")!.getBoundingClientRect();
          return { top: box.top, bottom: box.bottom };
        }),
      );
      expect(sessionPositions[1].top).toBeGreaterThanOrEqual(
        sessionPositions[0].bottom,
      );
      expect(sessionPositions[2].top).toBeGreaterThanOrEqual(
        sessionPositions[1].bottom,
      );
      await minutes.getByRole("radio", { name: "60 min" }).check();
      await author.getByRole("button", { name: "Review my answers →" }).click();
      await expect(author.getByText(/60 min to start/)).toBeVisible();
    }
    expect(
      await author.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await author.setViewportSize({ width: 390, height: 844 });

    await tabs.getByRole("link", { name: "Feed", exact: true }).click();
    await expect(author).toHaveURL(/\/builder-feed\?cycle=2$/);
    await expect(author.getByRole("article").first()).not.toHaveAccessibleName(
      firstBeforeQuests!,
    );
    const returnedFirst = await author
      .getByRole("article")
      .first()
      .getAttribute("aria-label");
    await author.reload();
    await expect(author.getByRole("article").first()).toHaveAccessibleName(
      returnedFirst!,
    );
    await author.emulateMedia({ reducedMotion: "no-preference" });

    const profileTab = author
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "Profile" });
    await profileTab.click();
    await expect(author).toHaveURL(/builder-feed\/profile$/);
    await expect(
      author.getByRole("heading", { name: "My posts" }),
    ).toBeVisible();
    const appearance = author.getByLabel("Feed appearance");
    const picture = appearance.locator(
      "xpath=ancestor::div[1]/span[@aria-hidden='true']",
    );
    const appearanceBox = await appearance.boundingBox();
    const pictureBox = await picture.boundingBox();
    expect(appearanceBox!.x).toBeGreaterThanOrEqual(
      pictureBox!.x + pictureBox!.width,
    );
    expect(appearanceBox!.y).toBeLessThan(pictureBox!.y + pictureBox!.height);
    const ownerGrid = author.getByRole("list", { name: "Builder posts" });
    await expect(ownerGrid.getByText(/^\d+ views?$/).first()).toBeVisible();
    const profilePostHref = await ownerGrid
      .getByRole("link")
      .first()
      .getAttribute("href");
    const ownerId = new URL(profilePostHref!, base).searchParams.get("author");
    expect(ownerId).toBeTruthy();
    await reader.goto(
      new URL("/builder-feed/profile?builder=" + ownerId, base).href,
    );
    const visitorGrid = reader.getByRole("list", { name: "Builder posts" });
    await expect(visitorGrid.getByRole("link").first()).toBeVisible();
    await expect(visitorGrid.getByText(/^\d+ views?$/)).toHaveCount(0);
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
    await expect(author).toHaveURL(/\/builder-feed\?cycle=3$/);
    // Ordinary Discover can vary the order; posting above still focuses the new clip.
    await expect(
      author.getByRole("article", { name: label, exact: true }),
    ).toBeVisible();
    await expect(
      author.getByRole("article", { name: secondLabel, exact: true }),
    ).toBeVisible();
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
    await expect(author).toHaveURL(/\/builder-feed\?cycle=4$/);
    await expect(
      author.getByRole("navigation", { name: "PipuPath navigation" }),
    ).toBeVisible();
    console.log("City tab returned to Feed");

    console.log(
      "Profile tab, large photo compression, and return to Feed verified",
    );
    console.log("Upload visible to owner");
    await reader.goto(new URL("/builder-feed", base).href);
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
    await expectIdleClipRecovery(reader, media, "signed-in");
    if (process.env.BUILDER_FEED_PUBLIC_WELCOME === "true") {
      const guest = await browser.newPage({
        viewport: { width: 360, height: 720 },
      });
      try {
        const welcome = new URL("/builder-feed", base).href;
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
        await expect(
          guest.getByRole("link", { name: /^(Sign in|Create account)$/ }),
        ).toHaveCount(2);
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
        await expectIdleClipRecovery(guest, guestVideo, "public");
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
        await anonymous.goto(new URL("/builder-feed", base).href);
        await expect(
          anonymous
            .locator("video")
            .and(anonymous.getByLabel(publicLabel, { exact: true })),
        ).toBeVisible();
        await expect(
          anonymous.getByRole("link", { name: /^(Sign in|Create account)$/ }),
        ).toHaveCount(2);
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
    await expect(author).toHaveURL(new URL("/", base).href);
    await expect(
      author.getByRole("link", { name: "Start my first Quest" }),
    ).toBeVisible();
    await expect(author.locator("video")).toHaveCount(0);
    await info.attach("checked", {
      body: "Upload progress, new-post focus, mixed Discover, automatic next clip, cross-account playback, repost and undo, report and remove.",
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
  test.setTimeout(150_000);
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
    ).toBeVisible();
    await member.getByRole("button", { name: "Post a build" }).click();
    await expect(
      member.getByRole("dialog").getByRole("button", { name: "Gallery" }),
    ).toHaveCount(0);
    await member.getByRole("button", { name: "Close", exact: true }).click();

    sql("update builder_feed_private.beta_settings set enrollment_open=true");
    await member.reload();
    await member
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "Profile", exact: true })
      .click();
    await expect(member).toHaveURL(/builder-feed\/profile$/);
    await expect(
      member.getByRole("button", { name: "Join Builder Feed" }),
    ).toBeVisible();
    await member.getByRole("checkbox", { name: /I agree/ }).check();
    await member.getByRole("button", { name: "Join Builder Feed" }).click();
    await expect(
      member.getByRole("button", { name: "Post a build" }),
    ).toBeVisible();
    await member.goto(new URL("/", base).href);
    await expect(member).toHaveURL(/\/real-quests$/);
    await member
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "Feed", exact: true })
      .click();
    await expect(member).toHaveURL(/\/builder-feed(?:[?].*)?$/);

    await member.getByRole("button", { name: "Post a build" }).click();
    const composer = member.locator("dialog[data-feed-composer]");
    await composer
      .locator('input[type="file"]:not([capture])')
      .setInputFiles(clip!);
    const caption = composer.getByLabel("Add a caption (optional)", {
      exact: true,
    });
    await caption.fill(title);
    await appearanceMatrix(member, async () => {
      await expectReadable(caption);
      await expectReadable(
        composer.getByRole("button", { name: "Post to feed" }),
      );
      await expectReadable(
        composer.getByRole("heading", { name: "Review clip" }),
      );
    });
    await composer.getByRole("button", { name: "Post to feed" }).click();
    await expect(
      member.getByRole("article", { name: title, exact: true }),
    ).toBeVisible({ timeout: 20_000 });

    await signIn(reader, viewer);
    await reader.getByRole("link", { name: "Search", exact: true }).click();
    await reader.getByRole("searchbox").fill(title);
    await appearanceMatrix(reader, async () => {
      await expectReadable(reader.getByRole("searchbox"));
      await expectReadable(
        reader.getByRole("button", { name: "Search", exact: true }),
      );
    });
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
    await expect(
      watch.getByRole("button", { name: "Comments, 0 comments" }),
    ).toHaveText("0");
    await watch.getByRole("button", { name: "Comments, 0 comments" }).click();
    const commentBox = reader.getByRole("dialog", { name: "Comments" });
    const commentField = commentBox.getByLabel("Comment on the build");
    const postComment = commentBox.getByRole("button", {
      name: "Post comment",
    });
    await commentField.fill(comment);
    await appearanceMatrix(reader, async () => {
      await expectReadable(commentField);
      await expectReadable(commentBox.getByText(/No comments yet/));
      await expectReadable(postComment);
      await expectReadable(commentBox.getByRole("button", { name: "Close" }));
    });
    await postComment.click();
    const postedComment = reader.getByText(comment, { exact: true });
    await appearanceMatrix(reader, async () => {
      await expectReadable(postedComment);
      await expectReadable(
        commentBox.getByRole("button", { name: "Delete my comment" }),
      );
    });
    await reader.getByRole("button", { name: "Close", exact: true }).click();
    await expect(
      watch.getByRole("button", { name: "Comments, 1 comment" }),
    ).toHaveText("1");

    await member.goto(activity);
    const notice = member.getByRole("link", {
      name: /commented on your build/,
    });
    await appearanceMatrix(member, async () => {
      await expectReadable(notice);
      await expectReadable(
        member.getByText("Recent likes, reposts, comments and follows."),
      );
    });
    await notice.click();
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
    await expect(
      watch.getByRole("button", { name: "Comments, 0 comments" }),
    ).toHaveText("0");
    await watch.getByRole("button", { name: "Comments, 0 comments" }).click();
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

test("signed-out visitors can open Builder Feed and see the sign-in actions", async ({
  page,
}) => {
  test.skip(
    !base || process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "A verified isolated test host is required.",
  );
  expect(["localhost", "127.0.0.1"]).toContain(new URL(base!).hostname);
  await page.goto(new URL("/", base).href);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Discover what you carry",
  );
  await expect(
    page.getByRole("link", { name: "Start my first Quest" }),
  ).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
  await page
    .getByRole("link", { name: "See what builders are creating" })
    .click();
  await expect(page).toHaveURL(/builder-feed$/);
  await expect(
    page.getByRole("heading", { name: "Builder Feed" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toHaveAttribute("href", "/login?next=/real-quests");
  await expect(
    page.getByRole("link", { name: "Create account", exact: true }),
  ).toHaveAttribute("href", "/signup");
  await expect(
    page.getByRole("link", { name: /^(Sign in|Create account)$/ }),
  ).toHaveCount(2);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  const appearance = page.getByRole("combobox", { name: "Feed appearance" });
  await expect(appearance).toHaveCount(0);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.getByRole("main")).toHaveCSS("color-scheme", "light");
  await page.evaluate(() =>
    localStorage.setItem("pipupath:feed-appearance", "dark"),
  );
  await page.reload();
  await expect(appearance).toHaveCount(0);
  await expect(page.getByRole("main")).toHaveCSS("color-scheme", "dark");
  await page.goto(new URL("/continue", base).href);
  await expect(page).toHaveURL(new URL("/", base).href);
  await expect(
    page.getByRole("link", { name: "Start my first Quest" }),
  ).toBeVisible();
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
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(new URL("/builder-feed", base).href);
    const desktopReels = page
      .getByRole("region", { name: "Public builds" })
      .getByRole("article");
    const desktopVideo = desktopReels.first().locator("video");
    await expect(desktopVideo).toHaveJSProperty("muted", true);
    await expect(desktopVideo).toHaveJSProperty("paused", false);
    await expect(desktopReels.nth(1)).toBeInViewport({ ratio: 0.9 });
    await expect(desktopReels.nth(1).locator("video")).toHaveJSProperty(
      "paused",
      false,
    );

    await page.setViewportSize({ width: 360, height: 720 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    const reel = page.getByRole("region", { name: "Public builds" });
    const cards = reel.getByRole("article");
    await expect(cards).toHaveCount(8);
    const first = cards.nth(0);
    const second = cards.nth(1);
    const firstVideo = first.locator("video");
    await firstVideo.evaluate((video: HTMLVideoElement) => {
      video.preload = "metadata";
      video.load();
    });
    await expect(firstVideo).toHaveAttribute("data-portrait-video", "true");
    const given = (
      await cards.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label")),
      )
    ).sort();
    expect(given).toEqual(
      Array.from({ length: 8 }, (_, index) => "Public paging clip " + index),
    );
    await expect(first).toBeInViewport({ ratio: 0.9 });
    await expect(second).not.toBeInViewport();
    for (const viewport of [
      { width: 360, height: 720 },
      { width: 720, height: 360 },
      { width: 800, height: 1120 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(viewport);
      await expect
        .poll(async () => (await page.getByRole("main").boundingBox())?.height)
        .toBe(viewport.height);
      await expect
        .poll(async () => ({
          width: (await reel.boundingBox())?.width,
          sameHeight:
            (await reel.boundingBox())?.height ===
            (await first.boundingBox())?.height,
        }))
        .toEqual({ width: viewport.width, sameHeight: true });
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await expectImmersiveFeed(
          page,
          firstVideo,
          viewport.height > viewport.width ? "cover" : "contain",
        );
        await expect(page.getByRole("link", { name: "Sign in" })).toHaveCSS(
          "background-color",
          "rgba(0, 0, 0, 0)",
        );
      }
    }
    await page.setViewportSize({ width: 360, height: 720 });
    await expect(
      page.getByRole("link", { name: "Create account" }),
    ).toBeInViewport();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeInViewport();
    await expect(
      page.getByRole("article", { name: "Public paging clip 8", exact: true }),
    ).toHaveCount(0);
    const continuation = reel.locator("[data-feed-continuation]");
    await expect(
      continuation.getByRole("button", { name: "Continue feed" }),
    ).toHaveCSS("opacity", "0");
    await continuation.evaluate((marker) =>
      marker.scrollIntoView({ block: "end", behavior: "instant" }),
    );
    await expect(
      page.getByRole("article", { name: "Public paging clip 8", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("article", { name: "Public paging clip 9", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /^(Sign in|Create account)$/ }),
    ).toHaveCount(2);
    await expect(page.getByRole("navigation")).toHaveCount(0);
    const cycled = page.waitForResponse((result) => {
      const url = new URL(result.url());
      return (
        url.pathname === "/api/builder-feed/welcome-page" &&
        url.searchParams.get("start") === "1" &&
        url.searchParams.get("cycle") === "1"
      );
    });
    await continuation.evaluate((marker) =>
      marker.scrollIntoView({ block: "end", behavior: "instant" }),
    );
    expect((await cycled).ok()).toBe(true);
    await expect(cards).toHaveCount(8);
    await expect(cards.first()).toBeInViewport({ ratio: 0.9 });
    await expect(
      page.getByRole("article", { name: "Public paging clip 9", exact: true }),
    ).toHaveCount(0);
  } finally {
    sql(
      `delete from builder_feed_private.posts where id in (${ids.map((id) => `'${id}'`).join(",")})`,
    );
    await supabase.storage.from("builder-clips").remove(names);
  }
});

test("a builder invitation shows sign-in without exposing student posts", async ({
  browser,
}) => {
  test.skip(
    !base || process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "Requires isolated Feed.",
  );
  expect(new URL(base!).hostname).toMatch(/^(127[.]0[.]0[.]1|localhost)$/);
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 },
  });
  try {
    const page = await context.newPage();
    const response = await page.goto(
      new URL("/builder-feed/participant", base).href,
    );
    const html = (await response?.text()) ?? "";
    console.log(
      "Invited guest: HTTP " +
        response?.status() +
        ", path " +
        new URL(page.url()).pathname +
        ", expected heading=" +
        html.includes("Join PipuPath as a builder"),
    );
    await expect(
      page.getByRole("heading", { name: "Join PipuPath as a builder" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Create account" }),
    ).toBeVisible();
    await expect(page.locator("video")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Request participant access" }),
    ).toHaveCount(0);
    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/login[?]next=/);
    const next = new URL(page.url()).searchParams.get("next");
    expect(next).toBe("/builder-feed/participant");
  } finally {
    await context.close();
  }
});

test("Quest-first entry connects an actual recorded attempt to one private three-stage project", async ({
  browser,
}) => {
  test.skip(
    !base ||
      !owner[0] ||
      !owner[1] ||
      !viewer[0] ||
      !viewer[1] ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "Disposable accounts and host required.",
  );
  expect(["localhost", "127.0.0.1"]).toContain(new URL(base!).hostname);
  test.setTimeout(120_000);
  const builder = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const other = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  try {
    await builder.goto(new URL("/", base).href);
    await builder.getByRole("link", { name: "Sign in", exact: true }).click();
    await builder.getByLabel("Email address").fill(owner[0]!);
    await builder.getByLabel("Password").fill(owner[1]!);
    await builder.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(builder).toHaveURL(/\/real-quests$/, { timeout: 20_000 });
    await builder
      .getByRole("link", { name: "Financial Intelligence, 10 quests" })
      .click();
    await expect(builder).toHaveURL(/\/real-quests\/finance$/);
    await expect(
      builder.getByRole("heading", { name: "Pick a problem you recognise" }),
    ).toBeVisible();
    const level = builder.locator("details").filter({
      has: builder.locator("summary").filter({ hasText: "Start small" }),
    });
    await expect(level).toHaveCount(1);
    if (!(await level.evaluate((element: HTMLDetailsElement) => element.open)))
      await level.locator("summary").click();
    const start = level.getByRole("button", {
      name: "Start Quest: Use what you have before replacing it",
    });
    await expect(start).toBeVisible();
    await start.click();
    await expect(builder).toHaveURL(/\/real-quests\/[0-9a-f-]+$/i);
    const questUrl = builder.url();
    await builder
      .locator("[name=evidence]")
      .fill(
        "Synthetic isolated test only: reused a folder during a familiar daily task.",
      );
    await builder.locator("[name=outcome]").selectOption("partly");
    await builder
      .locator("[name=reflection]")
      .fill(
        "Synthetic practice: a clearer cue would make the folder easier to find.",
      );
    await builder
      .locator("[name=nextChange]")
      .fill("Try a clearer cue for the folder during a real routine.");
    await builder.getByRole("button", { name: /Record my attempt/ }).click();
    await expect(
      builder.getByRole("heading", { name: "Your attempt is recorded." }),
    ).toBeVisible();
    await builder
      .getByRole("link", { name: "See how my practice is growing →" })
      .click();
    await expect(
      builder.getByRole("heading", { name: "What I’m developing" }),
    ).toBeVisible();
    await expect(
      builder.getByRole("heading", { name: "Financial Intelligence" }),
    ).toBeVisible();
    await builder.goto(questUrl);
    await builder
      .getByRole("link", { name: "Start a project from this Quest →" })
      .click();
    await expect(
      builder.getByRole("heading", { name: "Build on your Quest" }),
    ).toBeVisible();
    await builder
      .locator("[name=peopleServed]")
      .fill("Familiar volunteers using shared study materials.");
    await builder
      .locator("[name=desiredOutcome]")
      .fill("People can find and return a folder without needing reminders.");
    await builder
      .locator("[name=smallestUsefulVersion]")
      .fill("A reversible visible cue attached to the existing folder.");
    await builder
      .locator("[name=successSignal]")
      .fill("Two willing users can find the folder on their own.");
    await builder.getByRole("button", { name: "Start my project" }).click();
    await expect(builder).toHaveURL(/\/projects\/[0-9a-f-]+$/i, {
      timeout: 20_000,
    });
    const projectUrl = builder.url();
    for (let index = 0; index < 3; index++) {
      const milestone = await builder
        .locator("[name=milestoneId]")
        .inputValue();
      await builder
        .locator("[name=progressNote]")
        .fill(
          `Synthetic test milestone ${index + 1}: tried the planned action in a disposable fixture.`,
        );
      await builder
        .locator("[name=proofText]")
        .fill(
          `Synthetic evidence ${index + 1} recorded for testing only, not a real accomplishment.`,
        );
      await builder
        .locator("[name=nextStep]")
        .fill("Check the next practical outcome.");
      await builder.locator("[name=marksMilestoneComplete]").check();
      await builder
        .getByRole("button", { name: "Record Progress and Proof" })
        .click();
      if (index < 2)
        await expect(builder.locator("[name=milestoneId]")).not.toHaveValue(
          milestone,
        );
    }
    await expect(
      builder.getByRole("heading", {
        name: "You built something with an evidence trail.",
      }),
    ).toBeVisible();
    await builder.reload();
    await expect(
      builder.getByRole("heading", {
        name: "You built something with an evidence trail.",
      }),
    ).toBeVisible();
    await builder.goto(questUrl);
    await builder
      .getByRole("link", { name: "Start a project from this Quest →" })
      .click();
    await expect(builder).toHaveURL(projectUrl);
    await signIn(other, viewer);
    await other.goto(projectUrl);
    await expect(
      other.getByRole("heading", {
        name: "You built something with an evidence trail.",
      }),
    ).toHaveCount(0);
  } finally {
    await Promise.allSettled([builder.close(), other.close()]);
  }
});
