// Install a skill from the catalog, through its preview. Also the showcase's install story, whose scenes and captions
// are in showcase/stories/install/story.json.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { choose, freshApp, press, sees } from "./app.ts";
import { bringIntoView, linger, pointUnder, scene, shot } from "./on-camera.ts";
import { read } from "./timing.ts";

const row = (status: string) =>
  `//li[contains(@class, "entry-list__row")][.//span[normalize-space(.)="test-first"]][.//span[contains(@class, "entry-list__status")][normalize-space(.)="${status}"]]`;

describe("install a skill", () => {
  it("previews what goes where, installs test-first, then finds it installed in the list", async () => {
    // The film opens on the top of the list, once it's there.
    const app = await freshApp((b) => b.$('[aria-label="Open test-first"]').waitForExist({ timeout: 15_000 }));
    const b = app.browser;
    const dest = join(app.home, ".claude/skills/test-first/SKILL.md");

    await scene("browse");
    await choose(b, "From", "team");
    await linger(read.peek);
    const missing = await b.$(row("not installed"));
    await missing.waitForExist({ timeout: 15_000, timeoutMsg: "the team catalog doesn't show test-first as not installed" });
    await bringIntoView(b, missing, "center");
    await pointUnder(b, await missing.$(".entry-list__status"));

    await scene("source");
    await press(b, "Open test-first");
    const origin = await b.$(".entry-detail__origin");
    await origin.waitForExist({ timeout: 15_000, timeoutMsg: "test-first's page never showed its source" });
    await linger(read.peek);
    await pointUnder(b, origin);

    await scene("preview");
    await press(b, "Install and set up");
    await sees(b, "Nothing has been written yet");
    expect(existsSync(dest)).toBe(false);
    await shot("install");
    await linger(read.glance);
    await pointUnder(b, await b.$(".install-preview__dest"));

    await scene("installed");
    await press(b, "Install test-first");
    await sees(b, "Installed 1 item");
    expect(existsSync(dest)).toBe(true);

    await scene("listed");
    await press(b, "Done");
    // Still narrowed to the team catalog, as it was left.
    const installed = await b.$(row("installed"));
    await installed.waitForExist({ timeout: 15_000, timeoutMsg: "the list doesn't show test-first as installed" });
    await bringIntoView(b, installed, "center");
    await pointUnder(b, await installed.$(".entry-list__status"));
    await linger(read.peek);
  });
});
