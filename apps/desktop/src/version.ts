// How an entry's version reads: a source follows a branch or is held at a commit, and its copy is
// at some commit. "Pinned" belongs to catalog pins, so none of this says it.
import type { GitRef, PlanItem } from "@loadout/core";

export const shortSha = (sha: string) => sha.slice(0, 7);

/** The list's chip; null for anything not held at a commit. */
export function heldAt(ref: GitRef | null): string | null {
  if (ref?.kind !== "commit") return null;
  return `held at ${shortSha(ref.sha)}`;
}

/** "held at commit fe3b143" or "follows main". */
export function refPhrase(ref: GitRef): string {
  if (ref.kind === "commit") return `held at commit ${shortSha(ref.sha)}`;
  return `follows ${ref.name}`;
}

/**
 * A row in Sync or the install preview: where the source points, and for a branch the commit the
 * copy moves between. Null for a local source, which has no version.
 */
export function versionLine(ref: GitRef | null, from: string | null, to: string | null): string | null {
  if (ref === null) return null;
  if (ref.kind === "commit") return refPhrase(ref);
  const moving = from !== null && to !== null && from !== to;
  if (moving) return `${refPhrase(ref)} · ${shortSha(from)} → ${shortSha(to)}`;
  const at = to ?? from;
  if (at === null) return refPhrase(ref);
  return `${refPhrase(ref)}, at ${shortSha(at)}`;
}

/** A planned install or sync: from the commit on disk to the one fetched. */
export function planItemVersion(item: Pick<PlanItem, "ref" | "installedCommit" | "fetched">): string | null {
  return versionLine(item.ref, item.installedCommit, item.fetched?.commit ?? null);
}

/** The host's page for a commit, for "View the commit". */
export function commitUrl(source: { kind: "github" | "bitbucket"; org: string; repo: string }, sha: string): string {
  if (source.kind === "github") return `https://github.com/${source.org}/${source.repo}/commit/${sha}`;
  return `https://bitbucket.org/${source.org}/${source.repo}/commits/${sha}`;
}
