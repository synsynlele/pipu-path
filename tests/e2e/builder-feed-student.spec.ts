import { devices, expect, test, type Page } from "@playwright/test";

const origin = process.env.E2E_BUILDER_BASE;
const clip = process.env.E2E_BUILDER_CLIP;
const handle = process.env.E2E_STUDENT_AUTHOR_HANDLE;
const credentials = (role: "AUTHOR" | "READER" | "OPERATOR" | "FRESH") =>
  [
    process.env[`E2E_STUDENT_${role}_EMAIL`],
    process.env[`E2E_STUDENT_${role}_PASSWORD`],
  ] as const;
const url = (path: string) => new URL(path, origin).href;
async function signIn(page: Page, role: "AUTHOR" | "READER" | "OPERATOR") {
  page.setDefaultTimeout(12_000);
  page.setDefaultNavigationTimeout(15_000);
  const [email, password] = credentials(role);
  await page.goto(url("/login?next=/builder-feed"), {
    waitUntil: "domcontentloaded",
  });
  await page.getByLabel("Email address").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(url("/builder-feed"), { timeout: 15_000 });
  // A public Feed URL alone does not prove sign-in. Wait for the authenticated
  // server-rendered navigation before interacting with the next screen.
  await expect(
    page.getByRole("navigation", { name: "PipuPath navigation" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  if (role === "READER")
    await expect(
      page.getByRole("button", { name: "Post a build", exact: true }),
    ).toBeVisible();
}

test("a fresh student finishes setup into the regular Feed without granting sharing", async ({
  browser,
}) => {
  const [email, password] = credentials("FRESH");
  test.skip(
    !origin ||
      !email ||
      !password ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "Requires a disposable fresh account.",
  );
  expect(new URL(origin!).hostname).toMatch(/^(127[.]0[.]0[.]1|localhost)$/);
  const context = await browser.newContext(devices["Pixel 7"]);
  const page = await context.newPage();
  try {
    await page.goto(url("/login"));
    await page.getByLabel("Email address").fill(email!);
    await page.getByLabel("Password").fill(password!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/onboarding[/]identity$/);
    if (process.env.BUILDER_FEED_PUBLIC_WELCOME === "true") {
      await page.locator('[name="understood"]').check();
    }
    await page
      .getByLabel("What should we call you?")
      .fill("Fresh Student Fixture");
    await page
      .getByLabel("Username", { exact: true })
      .fill("fresh_" + crypto.randomUUID().slice(0, 8));
    await page.getByLabel("Your age group").selectOption("16_17");
    await page.locator('[name="accept_terms"]').check();
    await page.locator('[name="accept_privacy"]').check();
    await page.getByRole("button", { name: /Save and continue/ }).click();
    await expect(page).toHaveURL(/onboarding[/]guardian$/);
    await page
      .getByLabel("Your name (parent or guardian)")
      .fill("Fixture Guardian");
    await page.getByLabel("I am their").selectOption("parent");
    await page.locator('[name="declaration"]').check();
    await page
      .getByRole("button", { name: "Approve private learning" })
      .click();

    await expect(page).toHaveURL(/onboarding\/guardian\?feed=1$/);
    await expect(
      page.getByRole("button", { name: "Send for verification" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Continue to Quests" }).click();
    await page
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "Feed", exact: true })
      .click();
    await expect(page).toHaveURL(/builder-feed$/);
    const nav = page.getByRole("navigation", { name: "PipuPath navigation" });
    await expect(
      nav.getByRole("link", { name: "Feed", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Post a build" }),
    ).toBeVisible();
    await nav.getByRole("link", { name: "Profile", exact: true }).click();
    await expect(page).toHaveURL(/builder-feed\/profile$/);
    await nav.getByRole("link", { name: "Quests", exact: true }).click();
    await expect(page).toHaveURL(/real-quests$/);
    await nav.getByRole("link", { name: "Feed", exact: true }).click();
    await expect(page).toHaveURL(/builder-feed(?:[?].*)?$/);
    await page.getByRole("button", { name: "Post a build" }).click();
    await page.getByRole("link", { name: "Set up project sharing" }).click();
    await expect(
      page.getByRole("textbox", {
        name: "Parent or legal guardian’s full name",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Send for verification",
      }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Continue to Quests" }).click();
    await page
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "Feed", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Post a build" }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("verified guardian consent enables the standard mobile composer and profile", async ({
  browser,
}) => {
  test.skip(
    !origin ||
      !clip ||
      !handle ||
      !credentials("AUTHOR").every(Boolean) ||
      !credentials("OPERATOR").every(Boolean) ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "Requires disposable accounts and synthetic media.",
  );
  expect(new URL(origin!).hostname).toMatch(/^(127\.0\.0\.1|localhost)$/);
  test.setTimeout(120_000);
  const authorContext = await browser.newContext(devices["Pixel 7"]);
  const operatorContext = await browser.newContext(devices["Pixel 7"]);
  const author = await authorContext.newPage();
  const operator = await operatorContext.newPage();
  try {
    await signIn(author, "AUTHOR");
    await author.getByRole("button", { name: "Post a build" }).click();
    await author.getByRole("link", { name: "Set up project sharing" }).click();
    await author
      .getByRole("textbox", { name: "Parent or legal guardian’s full name" })
      .fill("Synthetic Fixture Guardian");
    await author.getByRole("checkbox", { name: /I am this builder/ }).check();
    const publicPosts = author.locator('input[name="public-posts"]');
    await expect(publicPosts).not.toBeChecked();
    await author.getByRole("button", { name: "Send for verification" }).click();
    await expect(author.getByRole("status")).toContainText(
      "awaiting guardian verification",
    );
    await author.getByRole("link", { name: "Continue to Quests" }).click();
    await author
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "Feed", exact: true })
      .click();

    await operator.bringToFront();
    await signIn(operator, "OPERATOR");
    await operator
      .getByRole("navigation", { name: "PipuPath navigation" })
      .getByRole("link", { name: "Profile", exact: true })
      .click();
    await expect(operator).toHaveURL(/\/builder-feed\/profile$/);
    await expect(
      operator.getByRole("button", { name: "Sign out" }),
    ).toBeVisible();
    // Prove the actual reviewer session has the narrow consent permission
    // before checking the UI; no platform-admin grant or direct bypass.
    const reviewIndicators = await operator.request.get(
      url("/api/builder-feed/review-indicators"),
    );
    expect(reviewIndicators.ok()).toBe(true);
    expect(typeof (await reviewIndicators.json())?.consent).toBe("boolean");
    const missionControl = operator.getByRole("link", {
      name: "Mission Control",
      exact: true,
    });
    await expect(missionControl).toBeVisible();
    await missionControl.click();
    await expect(operator).toHaveURL(/\/admin$/);
    const reviewLink = operator.getByRole("link", {
      name: "Review consent requests",
    });
    await expect(reviewLink).toBeVisible();
    await reviewLink.click();
    await expect(operator).toHaveURL(/scope=shared/);
    const reviewHeading = operator.getByRole("heading", {
      name: "Shared Feed consent",
    });
    await expect(reviewHeading).toBeVisible();
    const request = operator.locator("section").filter({
      has: operator.getByRole("heading", { name: "@" + handle, exact: true }),
    });
    const guardianLabel = "Guardian: Synthetic Fixture Guardian";
    const guardianName = request.getByText(guardianLabel, { exact: true });
    await expect(guardianName).toBeVisible();
    const scope = request.getByText("Signed-in features only");
    await expect(scope).toBeVisible();
    await request.locator('input[name="verified"]').check();
    await request.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(
      operator.getByText("Decision recorded.", { exact: true }),
    ).toBeVisible();

    await author.goto(url("/builder-feed"));
    await author.getByRole("button", { name: "Post a build" }).click();
    const dialog = author.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Camera" })).toBeVisible();
    await dialog.getByLabel("Gallery video").setInputFiles(clip!);
    await expect(
      dialog.getByRole("heading", { name: "Review clip" }),
    ).toBeVisible({ timeout: 20_000 });
    await dialog
      .getByLabel("Add a caption (optional)")
      .fill("Synthetic shared build");
    await expect(dialog.getByText("Make public", { exact: true })).toHaveCount(
      0,
    );
    await dialog
      .getByRole("button", { name: "Post to feed", exact: true })
      .click();
    await expect(author).toHaveURL(/builder-feed\?posted=[a-f0-9-]+$/, {
      timeout: 30_000,
    });
    const published = author.getByRole("article", {
      name: "Synthetic shared build",
    });
    await expect(
      published.getByRole("button", { name: "Like video" }),
    ).toBeEnabled();
    await published.getByRole("button", { name: /^Comments/ }).click();
    await expect(
      author.getByRole("dialog", { name: "Comments" }),
    ).toBeVisible();

    await author.goto(url("/builder-feed/profile"));
    await expect(
      author.getByRole("heading", { name: "My posts" }),
    ).toBeVisible();
    await expect(
      author.getByRole("link", { name: "Synthetic shared build" }),
    ).toBeVisible();
    await author.getByText("Edit Profile", { exact: true }).click();
    const avatar = await author.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 8;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#13478a";
      context.fillRect(0, 0, 8, 8);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await author.getByLabel("Profile photo").setInputFiles({
      name: "fixture-avatar.png",
      mimeType: "image/png",
      buffer: Buffer.from(avatar, "base64"),
    });
    await author.getByRole("button", { name: "Save profile" }).click();
    await expect(author.getByText("Feed profile saved.")).toBeVisible();
    await expect(author.getByLabel("Remove current photo")).toBeVisible();

    await author
      .getByRole("link", { name: "Account and privacy", exact: true })
      .click();
    await author
      .getByRole("link", { name: "Manage Feed permissions", exact: true })
      .click();
    await author
      .getByRole("button", { name: "Withdraw Feed permission" })
      .click();
    await expect(author.getByRole("status")).toContainText(
      "Permission was withdrawn",
    );
  } finally {
    await Promise.allSettled([authorContext.close(), operatorContext.close()]);
  }
});
