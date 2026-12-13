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
  await expect(page).toHaveURL(/\/builder-feed$/, { timeout: 25_000 });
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
  const readerContext = await browser.newContext(devices["Pixel 7"]);
  const anonymous = await browser.newContext(devices["Pixel 7"]);
  try {
    const author = await authorContext.newPage();
    const reader = await readerContext.newPage();
    await Promise.all([signIn(author, "AUTHOR"), signIn(reader, "READER")]);

    for (const source of ["Choose from Gallery", "Open Camera"] as const) {
      await author.goto(url("/builder-feed"));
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
      await expect(project).toBeVisible({ timeout: 20_000 });
      const input = project.getByLabel(source);
      if (source === "Open Camera")
        await expect(input).toHaveAttribute("capture", "environment");
      // A synthetic file enters through the capture picker input. This is not a physical camera check.
      await input.setInputFiles(clip!);
      await expect(
        project.getByLabel("Review your silent project clip"),
      ).toBeVisible({ timeout: 30_000 });
      await project.getByRole("button", { name: "Save private clip" }).click();
      const privateClip = project.getByLabel("Your private project clip");
      await expect(privateClip).toBeVisible({ timeout: 25_000 });
      const src = await privateClip.getAttribute("src");
      expect(src).toMatch(/^\/api\/builder-feed\/student-clip\?draft=/);
      expect((await reader.request.get(url(src!))).status()).toBe(404);
      await project.getByRole("checkbox").check();
      await project
        .getByRole("button", { name: "Share to Builder Feed" })
        .click();
      await expect(
        project.getByRole("button", { name: "Make private" }),
      ).toBeVisible();

      await reader.goto(url("/builder-feed"));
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
      await video.evaluate((element: HTMLVideoElement) => element.play());
      await expect
        .poll(() =>
          video.evaluate((element: HTMLVideoElement) => element.currentTime),
        )
        .toBeGreaterThan(0.1);
      const bytes = await reader.request.get(url(src!), {
        headers: { Range: "bytes=0-7" },
      });
      expect(bytes.status()).toBe(206);
      expect(await bytes.body()).toHaveLength(8);
      expect((await anonymous.request.get(url(src!))).status()).toBe(404);

      await project
        .getByRole("button", { name: "Remove private clip" })
        .click();
      await expect(privateClip).toHaveCount(0);
      expect(
        (
          await reader.request.get(url(src!), {
            headers: { Range: "bytes=0-7" },
          })
        ).status(),
      ).toBe(404);
      await reader.reload();
      await expect(reader.getByLabel("Project video")).toHaveCount(0);
      await author.goto(url("/builder-feed/projects"));
    }
  } finally {
    await Promise.all([
      authorContext.close(),
      readerContext.close(),
      anonymous.close(),
    ]);
  }
});
