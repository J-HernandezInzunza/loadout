// An installed copy on its entry page: Send edits back on the drifted copy (a real PR on the demo repo, closed
// after), then Remove. Also the showcase's entry story, whose scenes and captions are in
// showcase/stories/entry/story.json.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { demoRepo } from "@loadout/sandbox";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { freshApp, press, sees } from "./app.ts";
import { linger, pointUnder, scene } from "./on-camera.ts";
import { read } from "./timing.ts";
import { flowsToken } from "./token.ts";

/** The branches Send edits back pushes for code-review. */
const ours = "library/update-code-review-";

/** The demo repo's REST API, as the flows' token: the same account the app opens the PR as. */
async function github<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { accessToken } = JSON.parse(flowsToken()) as { accessToken: string };
  const res = await fetch(`https://api.github.com/repos/${demoRepo.replace("https://github.com/", "")}${path}`, {
    method,
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/vnd.github+json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${path}: ${res.status} ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const openPulls = () => github<{ number: number; head: { ref: string } }[]>("GET", "/pulls?state=open&per_page=100");

/**
 * Closes every open PR from a code-review branch and deletes every such branch, PR or not: what this flow left
 * on the demo repo, or an earlier run that stopped between pushing and opening its PR.
 */
async function sweep(): Promise<void> {
  for (const pr of (await openPulls()).filter((p) => p.head.ref.startsWith(ours))) await github("PATCH", `/pulls/${pr.number}`, { state: "closed" });
  const refs = await github<{ ref: string }[]>("GET", `/git/matching-refs/heads/${ours}`);
  for (const { ref } of refs) await github("DELETE", `/git/${ref}`);
}

beforeAll(sweep);
afterEach(sweep);

describe("an installed copy on its entry page", () => {
  it("sends code-review's edits back as a pull request, then removes the copy", async () => {
    // The film opens on the list, once it's there.
    const app = await freshApp((b) => b.$('[aria-label="Open code-review"]').waitForExist({ timeout: 15_000 }));
    const b = app.browser;
    const copy = join(app.home, ".claude/skills/code-review");

    await scene("list");
    await press(b, "Open code-review");
    // The list says "edited locally" too, so its page is known by the source it shows, once nothing on it is loading.
    await b.$(".entry-detail__origin").waitForExist({ timeout: 15_000, timeoutMsg: "code-review's page never showed its source" });
    await b.$(".busy").waitForExist({ reverse: true, timeout: 15_000, timeoutMsg: "code-review's page is still loading" });

    await scene("edited");
    const edited = await b.$('//span[contains(@class, "status-chip")][normalize-space(.)="edited locally"]');
    await edited.waitForExist({ timeout: 15_000, timeoutMsg: "code-review's page doesn't say it was edited" });
    await pointUnder(b, edited);

    await scene("review");
    await press(b, "Send edits back");
    const added = await b.$('//span[contains(@class, "diff-file__line--add")][contains(., "End with a one-line verdict")]');
    await added.waitForExist({ timeout: 30_000, timeoutMsg: "the diff doesn't show code-review's edit as added" });
    await linger(read.review);
    await pointUnder(b, added);

    await scene("sent");
    await press(b, "Push and open a pull request");
    await sees(b, "Pull request opened.", 60_000);
    await linger(read.glance);
    await pointUnder(b, await b.$(".copies__outcome"));
    const branch = /From (library\/update-code-review-\S+)\./.exec(await b.$("body").getText())?.[1];
    expect((await openPulls()).filter((p) => p.head.ref === branch)).toHaveLength(1);

    await scene("remove");
    await press(b, "Remove");
    await sees(b, "Delete the installed copy of code-review?");
    await linger(read.glance);
    await press(b, "Delete");
    await b.waitUntil(async () => !existsSync(copy), { timeout: 15_000, timeoutMsg: "the copy's files are still there" });
    await sees(b, "The catalog entry is still listed.");

    await scene("removed");
    await pointUnder(b, await b.$(".copies__outcome"));
    await linger(read.glance);
  });
});
