import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createGitHarness } from "../../test/git.ts";
import { createSandbox } from "../../test/sandbox.ts";
import { createConfigStore } from "../config/config.ts";
import { createGitClient } from "../git/git.ts";
import { createReceiptStore } from "../receipts/receipts.ts";
import { destFor } from "../scan/scan.ts";
import { itemDiff } from "./itemDiff.ts";
import { planInstall, type InstallCtx } from "./plan.ts";

async function put(path: string, content: string | Uint8Array = "x\n") {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

const gh = (path: string) => `https://github.com/o/r/blob/main/${path}`;

async function setup() {
  const sb = await createSandbox();
  const h = createGitHarness(sb);
  const config = createConfigStore(sb.host);
  const catalog = join(sb.root, "team.yaml");
  await put(
    catalog,
    `library:\n  skills:\n    - name: a\n      description: a\n      source: ${gh("skills/a/SKILL.md")}\n  agents:\n  prompts:\n    - name: p\n      description: p\n      source: ${gh("prompts/p.md")}\n`,
  );
  await config.saveConfig({ version: 1, catalogs: [{ id: "team", kind: "local", path: catalog }], pins: {}, settings: {} });
  const ctx: InstallCtx = { host: sb.host, git: createGitClient(sb.host), config, receipts: createReceiptStore(sb.host) };
  const plan = async (name: string) => {
    const r = await planInstall(ctx, { names: [name] });
    if (!r.ok) throw new Error(r.error.message);
    return r.value.items[0]!;
  };
  return { sb, remote: h.createRepo("github.com", "o/r"), plan, home: sb.host.paths.home };
}

describe("itemDiff", () => {
  it("diffs each modified, added and removed file from the copy on disk to the staged one", async () => {
    const { sb, remote, plan, home } = await setup();
    remote.commit({ "skills/a/SKILL.md": "one\ntwo\n", "skills/a/new.md": "n\n" });
    const dest = destFor(home, "skill", "a");
    await put(join(dest, "SKILL.md"), "one\nmine\n");
    await put(join(dest, "notes.md"), "notes\n");

    expect(await itemDiff(sb.host, await plan("a"))).toEqual([
      { file: "SKILL.md", change: "modified", diff: "--- a/SKILL.md\n+++ b/SKILL.md\n@@ -1,2 +1,2 @@\n one\n-mine\n+two\n" },
      { file: "new.md", change: "added", diff: "--- a/new.md\n+++ b/new.md\n@@ -0,0 +1 @@\n+n\n" },
      { file: "notes.md", change: "removed", diff: "--- a/notes.md\n+++ b/notes.md\n@@ -1 +0,0 @@\n-notes\n" },
    ]);
  });

  it("diffs a single-file entry, and lists every file of a new install as added", async () => {
    const { sb, remote, plan, home } = await setup();
    remote.commit({ "prompts/p.md": "new\n", "skills/a/SKILL.md": "s\n" });
    await put(destFor(home, "prompt", "p"), "old\n");

    expect(await itemDiff(sb.host, await plan("p"))).toEqual([{ file: "p.md", change: "modified", diff: "--- a/p.md\n+++ b/p.md\n@@ -1 +1 @@\n-old\n+new\n" }]);
    expect(await itemDiff(sb.host, await plan("a"))).toEqual([{ file: "SKILL.md", change: "added", diff: "--- a/SKILL.md\n+++ b/SKILL.md\n@@ -0,0 +1 @@\n+s\n" }]);
  });

  it("skips a file that isn't text instead of diffing its bytes", async () => {
    const { sb, remote, plan, home } = await setup();
    remote.commit({ "skills/a/SKILL.md": "s\n" });
    await put(join(destFor(home, "skill", "a"), "SKILL.md"), "s\n");
    await put(join(destFor(home, "skill", "a"), "logo.png"), new Uint8Array([0x89, 0x50, 0xff, 0xfe]));

    expect(await itemDiff(sb.host, await plan("a"))).toEqual([{ file: "logo.png", change: "removed", skipped: "binary" }]);
  });

  it("rejects when a listed file left the disk after the plan", async () => {
    const { sb, remote, plan, home } = await setup();
    remote.commit({ "prompts/p.md": "new\n" });
    await put(destFor(home, "prompt", "p"), "old\n");
    const item = await plan("p");
    await rm(destFor(home, "prompt", "p"));

    await expect(itemDiff(sb.host, item)).rejects.toBeDefined();
  });
});
