import { mkdir, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createGitHarness } from "../../test/git.ts";
import { checked } from "../../test/checkedLibrary.ts";
import { createSandbox } from "../../test/sandbox.ts";
import { createConfigStore } from "../config/config.ts";
import { createGitClient } from "../git/git.ts";
import { createLibrary } from "../ops/library.ts";
import { ops } from "../ops/schemas.ts";
import { parseFrontmatter } from "./frontmatter.ts";

describe("parseFrontmatter", () => {
  it("lists each top-level key with its value as text, keeping the block as written", () => {
    const text = [
      "---",
      "name: release-notes",
      "description: Draft release notes. Use when cutting a release.",
      "allowed-tools: [Read, Grep]",
      "disable-model-invocation: true",
      "hooks:",
      "  Stop: echo done",
      "---",
      "",
      "Body.",
    ].join("\n");
    expect(parseFrontmatter(text)).toEqual({
      raw: "name: release-notes\ndescription: Draft release notes. Use when cutting a release.\nallowed-tools: [Read, Grep]\ndisable-model-invocation: true\nhooks:\n  Stop: echo done",
      fields: [
        { key: "name", value: "release-notes" },
        { key: "description", value: "Draft release notes. Use when cutting a release." },
        { key: "allowed-tools", value: "Read, Grep" },
        { key: "disable-model-invocation", value: "true" },
        { key: "hooks", value: "Stop: echo done" },
      ],
    });
  });

  it("reads none from a file without an opening and a closing fence", () => {
    expect(parseFrontmatter("Just a prompt.\n")).toEqual({ raw: null, fields: [] });
    expect(parseFrontmatter("---\nname: x\nno closing fence\n")).toEqual({ raw: null, fields: [] });
  });

  it("keeps the text but no fields when the block isn't a YAML mapping", () => {
    expect(parseFrontmatter("---\nname: [unclosed\n---\n")).toEqual({ raw: "name: [unclosed", fields: null });
    expect(parseFrontmatter("---\n- a\n- b\n---\n")).toEqual({ raw: "- a\n- b", fields: null });
  });

  it("reads an empty block as no fields, and CRLF and a byte-order mark like plain text", () => {
    expect(parseFrontmatter("---\n---\nBody\n")).toEqual({ raw: "", fields: [] });
    expect(parseFrontmatter("\uFEFF---\r\nname: x\r\n---\r\n")).toEqual({ raw: "name: x", fields: [{ key: "name", value: "x" }] });
  });
});

describe("facade: frontmatter", () => {
  const skill = (description: string) => `---\nname: tidy\ndescription: ${description}\n---\n\nTidy up.\n`;

  async function setup() {
    const sb = await createSandbox();
    const repo = createGitHarness(sb).createRepo("github.com", "o/r");
    repo.commit({ "skills/tidy/SKILL.md": skill("Tidy at install") });
    const catalog = join(sb.root, "team.yaml");
    await mkdir(dirname(catalog), { recursive: true });
    await writeFile(
      catalog,
      "library:\n  skills:\n    - name: tidy\n      description: tidy\n      source: https://github.com/o/r/blob/main/skills/tidy/SKILL.md\n  agents:\n  prompts:\n",
    );
    await createConfigStore(sb.host).saveConfig({ version: 1, catalogs: [{ id: "team", kind: "local", path: catalog }], pins: {}, settings: {} });
    const library = checked(createLibrary(sb.host, { git: createGitClient(sb.host) }));
    return { sb, repo, library };
  }

  it("reads the installed copy at its commit, and the source as it is now, leaving nothing behind", async () => {
    const { sb, repo, library } = await setup();
    const plan = await library.planInstall({ names: ["tidy"] });
    if (!plan.ok) throw new Error(plan.error.message);
    await library.applyInstall(plan.value);
    const installedAt = repo.head();
    repo.commit({ "skills/tidy/SKILL.md": skill("Tidy since") });

    const installed = await library.frontmatter("tidy", { from: "installed" });
    expect(installed).toMatchObject({ ok: true, value: { from: "installed", commit: installedAt } });
    expect(installed.ok && installed.value.fields?.find((f) => f.key === "description")?.value).toBe("Tidy at install");
    expect(installed.ok && ops.frontmatter.output.safeParse(installed.value).success).toBe(true);

    const fetched = await library.frontmatter("tidy", { from: "source" });
    expect(fetched).toMatchObject({ ok: true, value: { from: "source", commit: repo.head() } });
    expect(fetched.ok && fetched.value.fields?.find((f) => f.key === "description")?.value).toBe("Tidy since");
    expect(await readdir(join(sb.host.paths.appData, "tmp")).catch(() => [])).toEqual([]);
  });

  it("is NOT_FOUND for a copy that isn't installed, or a name no catalog holds", async () => {
    const { library } = await setup();
    expect(await library.frontmatter("tidy", { from: "installed" })).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(await library.frontmatter("nothing", { from: "source" })).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });
});
