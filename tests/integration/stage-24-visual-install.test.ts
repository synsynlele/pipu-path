import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const globals = read("src/app/globals.css");
const home = read("src/app/real-quests/page.tsx");
const welcome = read("src/app/page.tsx");
const legacyHome = read("src/app/app/page.tsx");
const discover = read("src/app/discover/page.tsx");
const appShell = read("src/components/shells/app-shell.tsx");
const publicShell = read("src/components/shells/public-shell.tsx");
const authShell = read("src/components/shells/auth-shell.tsx");
const distribution = read("src/components/pwa/landing-distribution-button.tsx");
const layout = read("src/app/layout.tsx");
const manifest = read("src/app/manifest.ts");
const button = read("src/components/ui/button.tsx");
const surface = read("src/components/ui/surface.tsx");
const stage26 = read("src/app/stage26.css");
const buildLayout = read("src/app/build/layout.tsx");
const guideLayout = read("src/app/guide/layout.tsx");
const build = read("src/app/build/page.tsx");

describe("Stage 25 blue restoration and mobile installation", () => {
  it("preserves the released blue identity beneath the Stage 26 mobile surface", () => {
    expect(globals).toContain("--background: #020817");
    expect(globals).toContain("color-scheme: dark");
    expect(globals).toContain("--panel: #07142f");
    expect(globals).toContain("--color-panel: var(--panel)");
    expect(globals).toContain(".bg-white {\n  background-color: #07142f;");
    expect(layout).toContain('colorScheme: "dark"');
    expect(layout).toContain('themeColor: "#020817"');
    expect(appShell).toContain("pp-app-experience");
    expect(appShell).toContain("pp-mobile-topbar");
    expect(appShell).toContain("pp-bottom-navigation");
  });

  it("keeps the Stage 23 Home and Discover interaction grammar", () => {
    expect(home).toContain("Build something useful.");
    expect(welcome).toContain('href="/play"');
    expect(legacyHome).toContain('redirect("/real-quests")');
    expect(discover).toContain("Your living insight");
    expect(discover).toContain(
      "Useful places based on your current adventure.",
    );
  });

  it("keeps distribution on the landing page and out of the product", () => {
    expect(publicShell).toContain("LandingDistributionButton");
    expect(publicShell).not.toContain("InstallPwaButton");
    expect(authShell).not.toContain("InstallPwaButton");
    expect(authShell).not.toContain("LandingDistributionButton");
    expect(appShell).not.toContain("InstallPwaButton");
    expect(appShell).not.toContain("LandingDistributionButton");
    expect(layout).toContain("beforeinstallprompt");
    expect(layout).toContain("android-app://");
    expect(distribution).toContain("beforeinstallprompt");
    expect(distribution).toContain("Android|iPhone|iPad|iPod|Mobile");
    expect(distribution).toContain("isDesktopChromium");
    expect(distribution).toContain("isAndroidAppShell");
    expect(distribution).toContain(
      'DistributionMode = "hidden" | "android" | "desktop"',
    );
    expect(distribution).toContain("Download PipuPath");
    expect(distribution).toContain("Install PipuPath");
    expect(distribution).toContain(
      'ANDROID_DOWNLOAD_PATH = "/downloads/latest"',
    );
    expect(distribution).toContain(
      "window.location.assign(ANDROID_DOWNLOAD_PATH)",
    );
    expect(distribution).toContain("await promptEvent.prompt()");
    expect(distribution).not.toContain("getInstalledRelatedApps");
    expect(manifest).toContain("related_applications");
    expect(manifest).toContain('platform: "play"');
    expect(manifest).toContain('id: "ng.name.pipupath.lite"');
    expect(globals).toContain("@media (display-mode: standalone)");
  });

  it("keeps the installed app Quest-first and blue-aligned", () => {
    expect(manifest).toContain('start_url: "/"');
    expect(manifest).toContain('background_color: "#020817"');
    expect(manifest).toContain('theme_color: "#07142f"');
    expect(manifest).toContain('name: "Play"');
    expect(manifest).toContain('name: "Real Quests"');
    expect(manifest.indexOf('name: "Real Quests"')).toBeLessThan(
      manifest.indexOf('name: "Play"'),
    );
    expect(manifest).toContain('name: "You"');
  });

  it("lets the Stage 26 authenticated scope own colours across every Builder route", () => {
    expect(button).not.toContain("fallbackStyles");
    expect(button).not.toContain("backgroundColor");
    expect(surface).not.toContain("backgroundColor");
    expect(stage26).toContain("--panel: #ffffff");
    expect(stage26).toContain("-webkit-text-fill-color: #ffffff");
    expect(stage26).toContain(".pp-responsive-action-row");
    expect(button).toContain('light: "pp-button-light"');
    expect(appShell).toMatch(/<BrandMark\s+compact\s+inverse/);
    expect(appShell).not.toContain("InstallPwaButton");
    expect(home).not.toContain(
      'className="absolute right-5 bottom-5 left-5 z-10',
    );
    expect(build).not.toContain(
      'className="absolute right-5 bottom-5 left-5 z-10',
    );

    for (const routeLayout of [buildLayout, guideLayout]) {
      expect(routeLayout).toContain("AppShell");
      expect(routeLayout).toContain("requireAuthenticatedIdentity");
    }
  });
});
