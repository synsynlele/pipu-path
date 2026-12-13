import { devices, expect, test, type Page } from "@playwright/test";

const origin = process.env.E2E_BUILDER_BASE;
const clip = process.env.E2E_BUILDER_CLIP;
const handle = process.env.E2E_STUDENT_AUTHOR_HANDLE;
const credentials = (role: "AUTHOR" | "READER") =>
  [
    process.env[`E2E_STUDENT_${role}_EMAIL`],
    process.env[`E2E_STUDENT_${role}_PASSWORD`],
  ] as const;
const url = (path: string) => new URL(path, origin).href;
const log = (text: string) => console.log("[shared composer] " + text);
async function signIn(page: Page, role: "AUTHOR" | "READER") {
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
  await expect(
    page.getByRole("button", { name: "Post a build", exact: true }),
  ).toBeVisible();
}

test("mobile youth uses the ordinary + to upload, share, discover, play and remove", async ({
  browser,
}) => {
  test.skip(
    !origin ||
      !clip ||
      !handle ||
      !credentials("AUTHOR").every(Boolean) ||
      !credentials("READER").every(Boolean) ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "Requires the disposable CI fixture and locally generated media.",
  );
  expect(new URL(origin!).hostname).toMatch(/^(127\.0\.0\.1|localhost)$/);
  expect(credentials("AUTHOR")[0]).not.toBe(credentials("READER")[0]);
  test.setTimeout(180_000);
  const authorContext = await browser.newContext(devices["Pixel 7"]);
  const readerContext = await browser.newContext(devices["Pixel 7"]);
  const anonymous = await browser.newContext(devices["Pixel 7"]);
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
  } finally {
    await Promise.allSettled([
      authorContext.close(),
      readerContext.close(),
      anonymous.close(),
    ]);
  }
});
