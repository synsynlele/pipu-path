import { devices, expect, test, type Page } from "@playwright/test";

const base = process.env.E2E_BUILDER_BASE;
const clip = process.env.E2E_BUILDER_CLIP;
const handle = process.env.E2E_STUDENT_AUTHOR_HANDLE;
const credentials = (role: "AUTHOR" | "READER") =>
  [
    process.env[`E2E_STUDENT_${role}_EMAIL`],
    process.env[`E2E_STUDENT_${role}_PASSWORD`],
  ] as const;
const url = (path: string) => new URL(path, base).href;

async function signIn(page: Page, role: "AUTHOR" | "READER") {
  const [email, password] = credentials(role);
  await page.goto(url("/login?next=/builder-feed"));
  await page.getByLabel("Email address").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/builder-feed$/, { timeout: 15_000 });
  await expect(
    page.getByRole("link", { name: "Post a project", exact: true }),
  ).toBeVisible();
}

test("disposable mobile Chromium: student clips from Gallery and camera input work through Discover, Search, playback and removal", async ({
  browser,
}) => {
  test.skip(
    !base ||
      !clip ||
      !handle ||
      !credentials("AUTHOR").every(Boolean) ||
      !credentials("READER").every(Boolean) ||
      process.env.E2E_BUILDER_ISOLATED_CONFIRMED !== "yes",
    "Requires the isolated workflow, a synthetic clip and two disposable student accounts.",
  );
  expect(new URL(base!).hostname).toMatch(/^(127\.0\.0\.1|localhost)$/);
  expect(credentials("AUTHOR")[0]).not.toBe(credentials("READER")[0]);
  test.setTimeout(180_000);
  const authorContext = await browser.newContext(devices["Pixel 7"]);
  const stage = (message: string) =>
    console.log("[student browser] " + message);
  const readerContext = await browser.newContext(devices["Pixel 7"]);
  const anonymous = await browser.newContext(devices["Pixel 7"]);
  try {
    const author = await authorContext.newPage();
    const reader = await readerContext.newPage();
    for (const [page, label] of [
      [author, "author"],
      [reader, "reader"],
    ] as const) {
      page.setDefaultNavigationTimeout(15_000);
      page.setDefaultTimeout(12_000);
      page.on("response", (response) => {
        const path = new URL(response.url()).pathname;
        if (
          path === "/api/builder-feed/student-clip" ||
          path.startsWith("/storage/v1/object/student-project-clips/")
        )
          stage(
            label +
              " " +
              (path.startsWith("/api/") ? "media" : "storage") +
              " response " +
              response.status(),
          );
      });
    }
    stage("Sign in both synthetic students");
    await test.step(
      "Both student accounts arrive at the regular Feed",
      () => Promise.all([signIn(author, "AUTHOR"), signIn(reader, "READER")]),
      { timeout: 35_000 },
    );
    stage("Both student accounts reached Feed");

    for (const source of ["Choose from Gallery", "Open Camera"] as const) {
      stage(source + ": open regular Feed and project composer");
      await author.bringToFront();
      await author.goto(url("/builder-feed"), {
        waitUntil: "domcontentloaded",
      });
      await author
        .getByRole("link", { name: "Post a project", exact: true })
        .click();
      const title = `Synthetic project from ${source}`;
      await author.getByLabel("What did you build?").fill(title);
      await author.getByLabel("What did you try?").fill("Cardboard strips");
      await author
        .getByLabel("What changed?")
        .fill("The hinge stopped sticking");
      await author.getByRole("button", { name: "Save private draft" }).click();
      const project = author
        .getByRole("list", { name: "Saved drafts" })
        .getByRole("listitem")
        .filter({ hasText: title });
      await expect(project).toBeVisible({ timeout: 15_000 });
      stage(source + ": private draft visible, prepare synthetic file");
      const input = project.getByLabel(source, { exact: true });
      if (source === "Open Camera")
        await expect(input).toHaveAttribute("capture", "environment");
      // A synthetic file enters through the capture picker input. This is not a physical camera check.
      await input.setInputFiles(clip!);
      await expect(
        project.getByLabel("Review your silent project clip"),
      ).toBeVisible({ timeout: 18_000 });
      stage(source + ": silent preview prepared, upload");
      await project.getByRole("button", { name: "Save private clip" }).click();
      const privateClip = project.getByLabel("Your private project clip");
      await expect(privateClip).toBeVisible({ timeout: 18_000 });
      stage(source + ": private upload visible, verify author-only access");
      const src = await privateClip.getAttribute("src");
      expect(src).toMatch(/^\/api\/builder-feed\/student-clip\?draft=/);
      expect(
        (await reader.request.get(url(src!), { timeout: 12_000 })).status(),
      ).toBe(404);
      await project.getByRole("checkbox").check();
      await project
        .getByRole("button", { name: "Share to Builder Feed" })
        .click();
      await expect(
        project.getByRole("button", { name: "Make private" }),
      ).toBeVisible();

      stage(source + ": shared explicitly, see it in Discover and Search");
      await reader.bringToFront();
      await reader.goto(url("/builder-feed"), {
        waitUntil: "domcontentloaded",
      });
      await expect(
        reader.getByRole("article", { name: "Project clip" }),
      ).toHaveCount(1);
      await reader.getByRole("link", { name: "Search", exact: true }).click();
      await reader.getByRole("searchbox").fill("@" + handle);
      await reader.getByRole("button", { name: "Search", exact: true }).click();
      const found = reader.getByRole("link", { name: "Watch project clip" });
      await expect(found).toHaveCount(1);
      await found.click();
      const video = reader.getByLabel("Project video");
      await expect(video).toHaveAttribute("src", src!);
      stage(
        source + ": search result opened, verify authorized Range and playback",
      );
      // Keep the browser promise decoupled from Playwright; a media error must
      // show the element diagnostics rather than hang the entire test.
      await video.evaluate(
        (element: HTMLVideoElement) => {
          void element.play().catch((error: unknown) => {
            element.dataset.testPlayError =
              error instanceof Error ? error.name : "PlaybackRejected";
          });
        },
        undefined,
        { timeout: 12_000 },
      );
      try {
        await expect
          .poll(
            () =>
              video.evaluate(
                (element: HTMLVideoElement) => element.currentTime,
                undefined,
                { timeout: 3_000 },
              ),
            { timeout: 14_000 },
          )
          .toBeGreaterThan(0.1);
      } catch (error) {
        const state = await video
          .evaluate(
            (element: HTMLVideoElement) => ({
              state: element.readyState,
              network: element.networkState,
              code: element.error?.code ?? null,
              playbackRejection: element.dataset.testPlayError ?? null,
            }),
            undefined,
            { timeout: 3_000 },
          )
          .catch(() => null);
        stage("Media diagnostics: " + JSON.stringify(state));
        throw error;
      }
      const bytes = await reader.request.get(url(src!), {
        headers: { Range: "bytes=0-7" },
        timeout: 12_000,
      });
      expect(bytes.status()).toBe(206);
      expect(await bytes.body()).toHaveLength(8);
      expect(
        (await anonymous.request.get(url(src!), { timeout: 12_000 })).status(),
      ).toBe(404);

      stage(source + ": playback and denial verified, owner removing clip");
      await project
        .getByRole("button", { name: "Remove private clip" })
        .click();
      await expect(privateClip).toHaveCount(0);
      expect(
        (
          await reader.request.get(url(src!), {
            headers: { Range: "bytes=0-7" },
            timeout: 12_000,
          })
        ).status(),
      ).toBe(404);
      await reader.reload();
      await expect(reader.getByLabel("Project video")).toHaveCount(0);
      stage(source + ": removal denied both bytes and direct project page");
    }
  } finally {
    await Promise.allSettled([
      authorContext.close(),
      readerContext.close(),
      anonymous.close(),
    ]);
  }
});
