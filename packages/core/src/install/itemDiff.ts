// What applying one planned item would do to each of its files: a unified diff from the copy on disk to the
// staged copy. Read on demand rather than in the plan, since a plan carries file names only and most items'
// diffs are never opened.
import type { Host } from "../host.ts";
import { unifiedDiff } from "../write/diff.ts";
import type { PlanItem } from "./plan.ts";

export type FileChange = "modified" | "added" | "removed";

export type FileDiff = { file: string; change: FileChange; diff: string } | { file: string; change: FileChange; skipped: "binary" | "too large" };

/** unifiedDiff's LCS table is lines × lines; past this it costs more memory than a preview is worth. */
const MAX_CELLS = 4_000_000;

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** The dir a manifest's relative paths hang off: the path itself for a skill's folder, its parent for a single file. */
async function baseOf(host: Host, path: string): Promise<string> {
  const stat = await host.fs.stat(path);
  if (stat.kind === "file") return path.slice(0, path.lastIndexOf("/"));
  return path;
}

/** The file's text, or null when it isn't UTF-8. */
async function readText(host: Host, path: string): Promise<string | null> {
  try {
    return utf8.decode(await host.fs.readBytes(path));
  } catch (e) {
    if (e instanceof TypeError) return null;
    throw e;
  }
}

const lineCount = (text: string) => text.split("\n").length;

/** Rejects when a file the plan listed is gone, which means the destination moved since the plan. */
export async function itemDiff(host: Host, item: PlanItem): Promise<FileDiff[]> {
  const { preview, fetched } = item;
  if (!fetched || preview.kind !== "files") return [];

  const incoming = await baseOf(host, fetched.staged);
  const onDisk = preview.newInstall ? null : await baseOf(host, item.dest);
  const added = preview.newInstall ? Object.keys(fetched.files).sort() : preview.added;
  const changes: [FileChange, string][] = [
    ...preview.modified.map((f): [FileChange, string] => ["modified", f]),
    ...added.map((f): [FileChange, string] => ["added", f]),
    ...preview.removed.map((f): [FileChange, string] => ["removed", f]),
  ];

  const out: FileDiff[] = [];
  for (const [change, file] of changes) {
    const before = change === "added" || onDisk === null ? "" : await readText(host, `${onDisk}/${file}`);
    const after = change === "removed" ? "" : await readText(host, `${incoming}/${file}`);
    if (before === null || after === null) {
      out.push({ file, change, skipped: "binary" });
    } else if (lineCount(before) * lineCount(after) > MAX_CELLS) {
      out.push({ file, change, skipped: "too large" });
    } else {
      out.push({ file, change, diff: unifiedDiff(file, before, after) });
    }
  }
  return out;
}
