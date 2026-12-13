import { devices, expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const origin = process.env.E2E_BUILDER_BASE;
const clip = process.env.E2E_BUILDER_CLIP;
const handle = process.env.E2E_STUDENT_AUTHOR_HANDLE;
const credentials = (role: "AUTHOR" | "READER" | "OPERATOR" | "FRESH") =>
  [
    process.env[`E2E_STUDENT_${role}_EMAIL`],
    process.env[`E2E_STUDENT_${role}_PASSWORD`],
  ] as const;
const url = (path: string) => new URL(path, origin).href;
const log = (text: string) => console.log("[shared composer] " + text);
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
  await expect(page).toHaveURL(/\/builder-feed$/, { timeout: 15_000 });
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
    if (process.env.BUILDER_FEED_PUBLIC_WELCOME === "true") {
      await expect(page).toHaveURL(/onboarding[/]feed-visibility$/);
      await page.getByRole("checkbox").check();
      await page
        .getByRole("button", { name: "Continue to account setup" })
        .click();
    }
    await expect(page).toHaveURL(/onboarding[/]identity$/);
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

    await expect(page).toHaveURL(/builder-feed$/);
    const nav = page.getByRole("navigation", { name: "PipuPath navigation" });
    await expect(
      nav.getByRole("link", { name: "Feed", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("You’re watching public builds."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Post a build" }),
    ).toHaveCount(0);
    await expect(page.getByLabel("Project video")).toHaveCount(0);
    await nav.getByRole("link", { name: "Quests", exact: true }).click();
    await expect(page).toHaveURL(/real-quests$/);
    await nav.getByRole("link", { name: "Feed", exact: true }).click();
    await expect(page).toHaveURL(/builder-feed(?:[?].*)?$/);
    await page.getByRole("link", { name: "Set up project sharing" }).click();
    await expect(
      page.getByRole("textbox", {
        name: "Parent or legal guardian’s full name",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Acknowledge and send for verification",
      }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Back to Feed" }).click();
    await expect(
      page.getByRole("button", { name: "Post a build" }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("mobile youth uses the ordinary + to upload, share, discover, play and remove", async ({
  browser,
}) => {
  test.skip(
    !origin ||
      !clip ||
      !handle ||
      !credentials("AUTHOR").every(Boolean) ||
      !credentials("READER").every(Boolean) ||
      !credentials("OPERATOR").every(Boolean) ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "Requires the disposable CI fixture and locally generated media.",
  );
  expect(new URL(origin!).hostname).toMatch(/^(127\.0\.0\.1|localhost)$/);
  expect(credentials("AUTHOR")[0]).not.toBe(credentials("READER")[0]);
  test.setTimeout(240_000);
  const authorContext = await browser.newContext(devices["Pixel 7"]);
  const readerContext = await browser.newContext(devices["Pixel 7"]);
  const anonymous = await browser.newContext(devices["Pixel 7"]);
  const operatorContext = await browser.newContext(devices["Pixel 7"]);
  const operator = await operatorContext.newPage();
  const author = await authorContext.newPage();
  const reader = await readerContext.newPage();
  for (const [page, label] of [
    [author, "author"],
    [reader, "reader"],
  ] as const) {
    page.on("response", (response) => {
      const path = new URL(response.url()).pathname;
      if (
        path === "/api/builder-feed/student-clip" ||
        path.startsWith("/storage/v1/object/student-project-clips/")
      )
        log(label + " private media HTTP " + response.status());
    });
  }
  try {
    log("Sign in both youth and check the central + is a posting button");
    await test.step(
      "Student sign-in",
      () => Promise.all([signIn(author, "AUTHOR"), signIn(reader, "READER")]),
      { timeout: 35_000 },
    );
    await test.step(
      "Named guardian submits on the student's phone and waits for KAEC approval",
      async () => {
        await expect(
          author.getByRole("button", { name: "Post a build", exact: true }),
        ).toHaveCount(0);
        await author
          .getByRole("link", { name: "Set up project sharing" })
          .click();
        await author
          .getByRole("textbox", {
            name: "Parent or legal guardian’s full name",
          })
          .fill("Synthetic Fixture Guardian");
        await author
          .getByRole("checkbox", { name: /I am this student/ })
          .check();
        await author
          .getByRole("button", {
            name: "Acknowledge and send for verification",
          })
          .click();
        await expect(author.getByRole("status")).toContainText(
          "Nothing can be shared yet.",
        );
        await author.getByRole("link", { name: "Back to Feed" }).click();
        await expect(
          author.getByRole("button", { name: "Post a build", exact: true }),
        ).toHaveCount(0);

        await signIn(operator, "OPERATOR");
        const reviewPath = "/builder-feed/guardian-review/on-device";
        const denied = await reader.request.get(url(reviewPath));
        const deniedHtml = await denied.text();
        // Next can stream a not-found page with HTTP 200; verify no queue
        // heading, guardian name, or review controls reach the reader.
        expect(deniedHtml).not.toContain("Synthetic Fixture Guardian");
        expect(deniedHtml).not.toContain("Guardian acknowledgement requests");
        expect(deniedHtml).not.toContain(
          "I independently confirmed this adult",
        );
        const fixtureOrigin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
        expect(fixtureOrigin.hostname).toMatch(/^(127[.]0[.]0[.]1|localhost)$/);
        const fixtureReviewer = createClient(
          fixtureOrigin.href,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          { auth: { persistSession: false, autoRefreshToken: false } },
        );
        const [email, password] = credentials("OPERATOR");
        const fixtureSignIn = await fixtureReviewer.auth.signInWithPassword({
          email: email!,
          password: password!,
        });
        expect(fixtureSignIn.error?.code ?? null).toBeNull();
        const fixtureQueue = await fixtureReviewer.rpc(
          "builder_feed_on_device_guardian_queue",
          { p_offset: 0, p_approved: false },
        );
        expect(fixtureQueue.error?.code ?? null).toBeNull();
        expect(fixtureQueue.data).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              pending_name: "Synthetic Fixture Guardian",
              student_handle: handle,
            }),
          ]),
        );

        const review = await operator.goto(url(reviewPath));
        const reviewHtml = (await review?.text()) ?? "";
        log(
          "Reviewer page: HTTP " +
            review?.status() +
            ", heading=" +
            reviewHtml.includes("Guardian acknowledgement requests") +
            ", pending fixture=" +
            reviewHtml.includes("Synthetic Fixture Guardian"),
        );
        await expect(
          operator.getByRole("heading", {
            name: "Guardian acknowledgement requests",
          }),
        ).toBeVisible();
        const request = operator.locator("section").filter({
          has: operator.getByRole("heading", {
            name: "@" + handle,
            exact: true,
          }),
        });
        await expect(
          request.getByText("Guardian: Synthetic Fixture Guardian"),
        ).toBeVisible();
        await request
          .locator('input[type="checkbox"][name="verified"]')
          .check();
        await request
          .getByRole("button", { name: "Approve", exact: true })
          .click();
        await expect(
          operator.getByText("Decision recorded.", { exact: true }),
        ).toBeVisible();
        await expect(
          operator.getByText("Synthetic Fixture Guardian"),
        ).toHaveCount(0);
        await author.reload();
        await expect(
          author.getByRole("button", { name: "Post a build", exact: true }),
        ).toBeVisible();
      },
      { timeout: 60_000 },
    );
    await test.step("Approved student can switch between both feeds", async () => {
      await author.getByRole("link", { name: "Public builds" }).click();
      await expect(author).toHaveURL(url("/builder-feed?tab=public"));
      await expect(
        author.getByRole("region", { name: "Public builds" }),
      ).toBeVisible();
      await author.getByRole("link", { name: "Discover" }).click();
      await expect(
        author.getByRole("region", { name: "Discover videos" }),
      ).toBeVisible();
      await expect(
        author.getByRole("button", { name: "Post a build", exact: true }),
      ).toBeVisible();
    });
    for (const source of ["Gallery video", "Phone camera video"] as const) {
      const viaGallery = source === "Gallery video";
      log(source + ": use central + and capture");
      await author.bringToFront();
      await author.goto(url("/builder-feed"), {
        waitUntil: "domcontentloaded",
      });
      await author
        .getByRole("button", { name: "Post a build", exact: true })
        .click();
      const dialog = author.getByRole("dialog");
      await expect(
        dialog.getByRole("heading", { name: "Camera", exact: true }),
      ).toBeVisible();
      await expect(
        dialog.getByRole("button", { name: "Gallery", exact: true }),
      ).toBeVisible();
      await expect(
        dialog.getByRole("button", { name: "Phone camera", exact: true }),
      ).toBeVisible();
      const input = dialog.getByLabel(source, { exact: true });
      if (!viaGallery)
        await expect(input).toHaveAttribute("capture", "environment");
      await input.setInputFiles(clip!);
      await expect(
        dialog.getByRole("heading", { name: "Review clip", exact: true }),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        dialog.getByLabel("Selected clip", { exact: true }),
      ).toBeVisible();
      await expect(
        dialog.getByText("Make public", { exact: true }),
      ).toHaveCount(0);

      let src: string;
      if (viaGallery) {
        log(
          "Gallery: save privately and prove independent reader cannot open the bytes",
        );
        await dialog
          .getByRole("button", { name: "Save privately", exact: true })
          .click();
        await expect(author).toHaveURL(
          /\/builder-feed\/projects\?result=clip_saved$/,
          { timeout: 20_000 },
        );
        const privateClip = author.getByLabel("Your private project clip", {
          exact: true,
        });
        await expect(privateClip).toBeVisible();
        src = (await privateClip.getAttribute("src"))!;
        expect(
          (await reader.request.get(url(src), { timeout: 12000 })).status(),
        ).toBe(404);
        const project = author
          .getByRole("list", { name: "Saved drafts" })
          .getByRole("listitem")
          .filter({ has: privateClip });
        await project.getByRole("checkbox").check();
        await project
          .getByRole("button", { name: "Share to Builder Feed", exact: true })
          .click();
        await expect(
          project.getByRole("button", { name: "Make private", exact: true }),
        ).toBeVisible();
      } else {
        log("Camera input: share directly from the same Review dialog");
        await dialog.getByRole("checkbox").check();
        await dialog
          .getByRole("button", { name: "Share to Builder Feed", exact: true })
          .click();
        await expect(author).toHaveURL(/\/builder-feed\?student=[a-f0-9-]+$/, {
          timeout: 20_000,
        });
        const shared = author.getByLabel("Project video", { exact: true });
        await expect(shared).toBeVisible();
        src = (await shared.getAttribute("src"))!;
      }
      expect(src).toMatch(/^\/api\/builder-feed\/student-clip\?draft=/);
      log(source + ": find in Discover and in regular exact-handle Search");
      await reader.bringToFront();
      await reader.goto(url("/builder-feed"), {
        waitUntil: "domcontentloaded",
      });
      await expect(
        reader.getByRole("article", { name: "Project clip", exact: true }),
      ).toHaveCount(1);
      await reader.getByRole("link", { name: "Search", exact: true }).click();
      await reader.getByRole("searchbox").fill("@" + handle);
      await reader.getByRole("button", { name: "Search", exact: true }).click();
      const found = reader.getByRole("link", {
        name: "Watch project clip",
        exact: true,
      });
      await expect(found).toHaveCount(1);
      await found.click();
      const video = reader.getByLabel("Project video", { exact: true });
      await expect(video).toHaveAttribute("src", src);
      log(
        source + ": verify private Range response and advancing media playback",
      );
      const partial = await reader.request.get(url(src), {
        headers: { Range: "bytes=0-7" },
        timeout: 12_000,
      });
      expect(partial.status()).toBe(206);
      expect(await partial.body()).toHaveLength(8);
      expect(
        (await anonymous.request.get(url(src), { timeout: 12_000 })).status(),
      ).toBe(404);
      await video.evaluate(
        (v: HTMLVideoElement) => {
          void v.play().catch((reason: unknown) => {
            v.dataset.testPlayError =
              reason instanceof Error ? reason.name : "unknown";
          });
        },
        undefined,
        { timeout: 5_000 },
      );
      try {
        await expect
          .poll(
            () =>
              video.evaluate(
                (v: HTMLVideoElement) => v.currentTime,
                undefined,
                { timeout: 3_000 },
              ),
            { timeout: 14_000 },
          )
          .toBeGreaterThan(0.1);
      } catch (error) {
        const details = await video
          .evaluate(
            (v: HTMLVideoElement) => ({
              ready: v.readyState,
              network: v.networkState,
              code: v.error?.code ?? null,
              rejected: v.dataset.testPlayError ?? null,
            }),
            undefined,
            { timeout: 3_000 },
          )
          .catch(() => null);
        log("Video state: " + JSON.stringify(details));
        throw error;
      }
      log(source + ": owner deletion blocks bytes and the bookmarked page");
      await author.bringToFront();
      await author.goto(url("/builder-feed/projects"), {
        waitUntil: "domcontentloaded",
      });
      const ownersProject = author
        .getByRole("list", { name: "Saved drafts" })
        .getByRole("listitem")
        .filter({
          has: author.locator("video").and(author.locator(`[src="${src}"]`)),
        });
      await ownersProject
        .getByRole("button", {
          name: "Delete draft: My project clip",
          exact: true,
        })
        .click();
      await expect(ownersProject).toHaveCount(0);
      expect(
        (
          await reader.request.get(url(src), {
            headers: { Range: "bytes=0-7" },
            timeout: 12_000,
          })
        ).status(),
      ).toBe(404);
      await reader.reload({ waitUntil: "domcontentloaded" });
      await expect(
        reader.getByLabel("Project video", { exact: true }),
      ).toHaveCount(0);
    }
    await operator.goto(
      url("/builder-feed/guardian-review/on-device?state=approved"),
    );
    await operator
      .locator("section")
      .filter({ hasText: "@" + handle })
      .getByRole("button", { name: "Revoke approval" })
      .click();
    await expect(
      operator.getByText("Decision recorded.", { exact: true }),
    ).toBeVisible();
    await author.goto(url("/builder-feed"));
    await expect(
      author.getByRole("button", { name: "Post a build", exact: true }),
    ).toHaveCount(0);
  } finally {
    await Promise.allSettled([
      authorContext.close(),
      readerContext.close(),
      anonymous.close(),
      operatorContext.close(),
    ]);
  }
});
