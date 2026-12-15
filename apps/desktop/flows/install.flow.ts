// Install a skill from the catalog, through its preview.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { freshApp, press, sees } from "./app.ts";
import { chapter, linger } from "./recording.ts";

describe("install a skill", () => {
  it("previews what goes where, then installs test-first", async () => {
    const app = await freshApp();
    const b = app.browser;
    const dest = join(app.home, ".claude/skills/test-first/SKILL.md");

    // test-first is below the fold: brought into view under the card, so the list doesn't jump on screen.
    await chapter(b, "Install a skill", "See what goes where before anything is written", () =>
      b.execute(() => document.querySelector('[aria-label="Open test-first"]')?.scrollIntoView({ block: "center" })),
    );
    await press(b, "Open test-first");
    await press(b, "Install and set up");
    await sees(b, "Nothing has been written yet");
    expect(existsSync(dest)).toBe(false);
    await linger();

    await press(b, "Install test-first");
    await sees(b, "Installed 1 item");
    expect(existsSync(dest)).toBe(true);
  });
});
