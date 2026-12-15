// Install a skill from the catalog, through its preview.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { freshApp, press, sees } from "./app.ts";
import { chapter, linger } from "./recording.ts";

describe("install a skill", () => {
  it("previews what goes where, then installs test-first", async () => {
    // test-first is below the fold, so the recording opens on the list already scrolled to it.
    const app = await freshApp(async (b) => {
      const row = await b.$('[aria-label="Open test-first"]');
      await row.waitForExist({ timeout: 15_000 });
      await row.scrollIntoView({ block: "center" });
    });
    const b = app.browser;
    const dest = join(app.home, ".claude/skills/test-first/SKILL.md");

    await chapter(b, "Install a skill", "See what goes where before anything is written");
    await press(b, "Open test-first");
    // Reading time in a recording (ms), none otherwise: the entry page, then the install preview.
    await linger(2500);
    await press(b, "Install and set up");
    await sees(b, "Nothing has been written yet");
    expect(existsSync(dest)).toBe(false);
    await linger(1500);

    await press(b, "Install test-first");
    await sees(b, "Installed 1 item");
    expect(existsSync(dest)).toBe(true);
  });
});
