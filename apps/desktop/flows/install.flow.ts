// Install a skill from the catalog, through its preview. Also the showcase's install story, whose scenes and captions
// are in showcase/stories/install/story.json.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { freshApp, press, sees } from "./app.ts";
import { linger, read, scene, shot } from "./recording.ts";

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

    await scene(b, "browse");
    await press(b, "Open test-first");
    await linger(read.page);
    await press(b, "Install and set up");
    await sees(b, "Nothing has been written yet");
    expect(existsSync(dest)).toBe(false);
    await scene(b, "preview");
    await shot("install");
    await linger(read.review);

    await press(b, "Install test-first");
    await sees(b, "Installed 1 item");
    await scene(b, "installed");
    expect(existsSync(dest)).toBe(true);
  });
});
