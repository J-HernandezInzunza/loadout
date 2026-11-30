/** One file of a `git diff`, with that file's header and hunks. */
export interface GitDiffFile {
  file: string;
  diff: string;
  /** git printed no hunks, as for a binary file */
  hunks: boolean;
}

/** Splits `git diff` output at each `diff --git` header, naming each file by its new path, or its old one when it was deleted. */
export function splitGitDiff(diff: string): GitDiffFile[] {
  const chunks = diff.split(/^(?=diff --git )/m).filter((chunk) => chunk.startsWith("diff --git "));
  return chunks.map((chunk) => {
    const lines = chunk.split("\n");
    const after = lines.find((l) => l.startsWith("+++ b/"))?.slice("+++ b/".length);
    const before = lines.find((l) => l.startsWith("--- a/"))?.slice("--- a/".length);
    const header = lines[0]!.slice(lines[0]!.indexOf(" b/") + " b/".length);
    return { file: after ?? before ?? header, diff: chunk, hunks: lines.some((l) => l.startsWith("@@")) };
  });
}
