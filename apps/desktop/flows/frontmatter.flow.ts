// An entry's frontmatter on its page: read from the installed copy without asking, fetched from the source on request.
import { describe, expect, it } from "vitest";
import { freshApp, press, sees } from "./app.ts";
import { chapter } from "./recording.ts";

describe("an entry's frontmatter", () => {
  it("shows release-notes' from its installed copy, and loads test-first's from its source", async () => {
    const app = await freshApp();
    const b = app.browser;
    const row = () => b.$(".entry-detail__frontmatter").getText();

    await chapter(b, "What Claude reads", "The frontmatter of the copy on this machine, beside the catalog's description");
    await press(b, "Open release-notes");
    await sees(b, "From the copy installed on this machine, at");
    expect(await row()).toContain("Turn merged pull requests into release notes grouped by area");

    await chapter(b, "Before installing", "Fetched from the source on request; nothing is installed");
    await press(b, "← Loadout");
    await press(b, "Open test-first");
    await press(b, "Load from source");
    await sees(b, "From the source, at", 60_000);
    expect(await row()).toContain("Write a failing test that pins a bug before touching the fix");
  });
});
