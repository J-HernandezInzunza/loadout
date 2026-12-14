// The YAML block at the top of an entry's own file (a skill's SKILL.md, an agent's or a prompt's file):
// what Claude reads about the entry, which can differ from the catalog's description of it.
import { parse, stringify } from "yaml";
import { fetchEntry } from "../fetch/fetch.ts";
import { createOperation } from "../git/operation.ts";
import type { CallOpts } from "../git/git.ts";
import { destOf, type InstallCtx } from "../install/plan.ts";
import { err, ok, type Entry, type Result } from "../model/model.ts";

export interface Frontmatter {
  /** the copy installed on this machine, or the entry's source fetched for this read */
  from: "installed" | "source";
  /** the commit the copy came from; null for a local source, or an installed copy without a receipt */
  commit: string | null;
  /** the text between the opening and closing `---`; null when the file has no frontmatter */
  raw: string | null;
  /** each top-level key with its value as text; null when `raw` isn't a YAML mapping */
  fields: { key: string; value: string }[] | null;
}

function valueText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const scalars = Array.isArray(value) && value.every((v) => typeof v === "string" || typeof v === "number" || typeof v === "boolean");
  if (scalars) return value.join(", ");
  return stringify(value).trimEnd();
}

export function parseFrontmatter(text: string): Pick<Frontmatter, "raw" | "fields"> {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const isFence = (line: string) => line.trimEnd() === "---";
  const end = lines.findIndex((line, i) => i > 0 && isFence(line));
  if (!isFence(lines[0] ?? "") || end === -1) return { raw: null, fields: [] };

  const raw = lines.slice(1, end).join("\n");
  let parsed: unknown;
  try {
    parsed = parse(raw);
  } catch {
    return { raw, fields: null };
  }
  if (parsed === null || parsed === undefined) return { raw, fields: [] };
  const isMapping = typeof parsed === "object" && !Array.isArray(parsed);
  if (!isMapping) return { raw, fields: null };
  return { raw, fields: Object.entries(parsed).map(([key, value]) => ({ key, value: valueText(value) })) };
}

const mainFile = (entry: Entry, copy: string) => (entry.type === "skill" ? `${copy}/SKILL.md` : copy);

/** Reads the installed copy from disk, or fetches the source into a throwaway operation; nothing is installed. */
export async function readFrontmatter(
  ctx: Pick<InstallCtx, "host" | "git" | "receipts" | "dest">,
  entry: Entry,
  from: Frontmatter["from"],
  opts: CallOpts = {},
): Promise<Result<Frontmatter>> {
  const { host } = ctx;
  const dest = destOf(ctx, entry.type, entry.name);

  if (from === "installed") {
    const file = mainFile(entry, dest);
    if (!(await host.fs.exists(file))) return err({ code: "NOT_FOUND", message: `${entry.name} isn't installed at ${dest}` });
    const receipt = await ctx.receipts.get(dest);
    const commit = receipt.ok ? (receipt.value?.commit ?? null) : null;
    return ok({ from, commit, ...parseFrontmatter(await host.fs.readText(file)) });
  }

  const op = await createOperation(host, ctx.git);
  try {
    const fetched = await fetchEntry(host, ctx.git, op, entry, dest, opts);
    if (!fetched.ok) return fetched;
    const text = await host.fs.readText(mainFile(entry, fetched.value.staged));
    return ok({ from, commit: fetched.value.commit, ...parseFrontmatter(text) });
  } finally {
    await op.dispose();
  }
}
