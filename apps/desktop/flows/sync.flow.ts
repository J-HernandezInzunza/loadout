// Sync: the check finds release-notes behind its source, and syncing brings the installed copy up to it. Sync
// takes every copy it lists, so the edited code-review goes too, once its overwrite is acknowledged.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { freshApp, press, sees } from "./app.ts";
import { chapter, linger, pointAt, settle } from "./on-camera.ts";
import { read } from "./timing.ts";

const newLine = "Put breaking changes first, under their own heading.";

describe("sync installed entries", () => {
  it("finds release-notes behind its source, then syncs it", async () => {
    const app = await freshApp();
    const b = app.browser;
    const copy = join(app.home, ".claude/skills/release-notes/SKILL.md");

    await chapter(b, "Check for updates", "Every installed copy, against its source");
    await press(b, "Sync");
    await sees(b, "Syncing updates 2 skills");
    const waiting = await b.$('//li[contains(@class, "sync__item")][.//span[normalize-space(.)="release-notes"]]');
    await waiting.waitForExist({ timeout: 15_000, timeoutMsg: "release-notes isn't listed to update" });
    expect(readFileSync(copy, "utf8")).not.toContain(newLine);

    await linger(read.glance);
    await chapter(b, "See what syncing changes", "code-review's local edit is a line it would remove");
    const view = await b.$('//li[contains(@class, "sync__item")][.//span[normalize-space(.)="code-review"]]//button[normalize-space(.)="View changes"]');
    await view.waitForClickable({ timeout: 15_000, timeoutMsg: "code-review has no View changes button" });
    await pointAt(b, view);
    await view.click();
    await settle();
    const removed = await b.$('//span[contains(@class, "diff-file__line--del")][contains(., "End with a one-line verdict")]');
    await removed.waitForExist({ timeout: 15_000, timeoutMsg: "the diff doesn't show code-review's edit as removed" });
    await linger(read.review);
    await press(b, "Close");
    await linger(read.peek);

    await chapter(b, "Sync", "The installed copy catches up with its source");
    // A checkbox, which press can't reach: code-review's local edits are what Sync would discard.
    const overwrite = await b.$('//label[contains(., "Overwrite 1 locally edited copy")]//input');
    await pointAt(b, overwrite);
    await overwrite.click();
    await settle();
    await press(b, "Sync 2 entries");
    await sees(b, "Synced 2 skills");
    expect(readFileSync(copy, "utf8")).toContain(newLine);
  });
});
