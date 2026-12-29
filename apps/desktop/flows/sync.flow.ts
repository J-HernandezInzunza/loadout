// Sync: the check finds release-notes behind its source, and syncing brings the installed copy up to it. Sync
// takes every copy it lists, so the edited code-review goes too, once its overwrite is acknowledged. Also the
// showcase's sync story, whose scenes and captions are in showcase/stories/sync/story.json.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { freshApp, press, sees } from "./app.ts";
import { linger, pointAndNoteClick, scene, settle, shot } from "./on-camera.ts";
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
    await shot("sync");
    await linger(read.glance);

    await scene("changes");
    // The edit that syncing would discard, then the line it would bring in.
    for (const [name, kind, line] of [
      ["code-review", "del", "End with a one-line verdict"],
      ["release-notes", "add", newLine],
    ] as const) {
      const view = await b.$(`${listed(name)}//button[normalize-space(.)="View changes"]`);
      await view.waitForClickable({ timeout: 15_000, timeoutMsg: `${name} has no View changes button` });
      await pointAndNoteClick(b, view);
      await view.click();
      await settle();
      const changed = await b.$(`//span[contains(@class, "diff-file__line--${kind}")][contains(., "${line}")]`);
      await changed.waitForExist({ timeout: 15_000, timeoutMsg: `${name}'s changes don't show "${line}"` });
      await linger(read.glance);
      await press(b, "Close");
      await linger(read.peek);
    }

    await scene("sync");
    // A checkbox, which press can't reach: code-review's local edits are what Sync would discard.
    const overwrite = await b.$('//label[contains(., "Overwrite 1 locally edited copy")]//input');
    await pointAndNoteClick(b, overwrite);
    await overwrite.click();
    await settle();
    await press(b, "Sync 2 entries");
    await sees(b, "Synced 2 skills");
    await linger(read.glance);
    expect(readFileSync(copy, "utf8")).toContain(newLine);
  });
});
