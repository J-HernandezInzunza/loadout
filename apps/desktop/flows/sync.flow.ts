// Sync: the check finds release-notes behind its source, and syncing brings the installed copy up to it. Sync
// takes every copy it lists, so the edited code-review goes too, once its overwrite is acknowledged. Also the
// showcase's sync story, whose scenes and captions are in showcase/stories/sync/story.json.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { freshApp, press, sees } from "./app.ts";
import { linger, pointAt, pointUnder, scene, settle, shot } from "./on-camera.ts";
import { read } from "./timing.ts";

const listed = (name: string) => `//li[contains(@class, "sync__item")][.//span[normalize-space(.)="${name}"]]`;
const newLine = "Put breaking changes first, under their own heading.";

describe("sync installed entries", () => {
  it("finds release-notes behind its source, then syncs it", async () => {
    // The film opens on the list, once it's there.
    const app = await freshApp((b) => b.$('[aria-label="Open release-notes"]').waitForExist({ timeout: 15_000 }));
    const b = app.browser;
    const copy = join(app.home, ".claude/skills/release-notes/SKILL.md");

    await scene("check");
    await press(b, "Sync");
    await sees(b, "Syncing updates 2 skills");
    const waiting = await b.$(listed("release-notes"));
    await waiting.waitForExist({ timeout: 15_000, timeoutMsg: "release-notes isn't listed to update" });
    expect(readFileSync(copy, "utf8")).not.toContain(newLine);

    await scene("updates");
    await shot("sync");
    await pointUnder(b, await waiting.$(".status-chip"));
    await linger(read.glance);
    await pointUnder(b, await b.$(`${listed("code-review")}//span[contains(@class, "status-chip")]`));

    await scene("changes");
    const view = await b.$(`${listed("code-review")}//button[normalize-space(.)="View changes"]`);
    await view.waitForClickable({ timeout: 15_000, timeoutMsg: "code-review has no View changes button" });
    await pointAt(b, view);
    await view.click();
    await settle();
    const removed = await b.$('//span[contains(@class, "diff-file__line--del")][contains(., "End with a one-line verdict")]');
    await removed.waitForExist({ timeout: 15_000, timeoutMsg: "the diff doesn't show code-review's edit as removed" });
    await linger(read.glance);
    await pointUnder(b, removed);
    await linger(read.peek);
    await press(b, "Close");

    await scene("sync");
    // A checkbox, which press can't reach: code-review's local edits are what Sync would discard.
    const overwrite = await b.$('//label[contains(., "Overwrite 1 locally edited copy")]//input');
    await pointAt(b, overwrite);
    await overwrite.click();
    await settle();
    await press(b, "Sync 2 entries");
    await sees(b, "Synced 2 skills");

    await scene("synced");
    await pointUnder(b, await b.$(".sync__headline"));
    await linger(read.glance);
    expect(readFileSync(copy, "utf8")).toContain(newLine);
  });
});
