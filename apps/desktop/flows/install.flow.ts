// Install a skill from the catalog, through its preview. Also the showcase's install story, whose scenes and captions
// are in showcase/stories/install/story.json.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { freshApp, press, sees } from "./app.ts";
import { bringIntoView, linger, pointUnder, scene, shot } from "./on-camera.ts";
import { read } from "./timing.ts";

describe("install a skill", () => {
  it("previews what goes where, installs test-first, then finds it installed in the list", async () => {
    // The film opens on the top of the list, once it's there.
    const app = await freshApp((b) => b.$('[aria-label="Open test-first"]').waitForExist({ timeout: 15_000 }));
    const b = app.browser;
    const dest = join(app.home, ".claude/skills/test-first/SKILL.md");

    await scene(b, "browse");
    await bringIntoView(b, await b.$('[aria-label="Open test-first"]'), "center");
    await press(b, "Open test-first");
    await scene(b, "source");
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
    await linger(read.glance);
    expect(existsSync(dest)).toBe(true);

    await press(b, "Done");
    const row = await b.$('//li[contains(@class, "entry-list__row")][.//span[normalize-space(.)="test-first"]][.//span[contains(@class, "entry-list__status")][normalize-space(.)="installed"]]');
    await row.waitForExist({ timeout: 15_000, timeoutMsg: "the list doesn't show test-first as installed" });
    await bringIntoView(b, row, "center");
    await scene(b, "listed");
    await pointUnder(b, await row.$(".entry-list__status"));
    await linger(read.glance);
  });
});
