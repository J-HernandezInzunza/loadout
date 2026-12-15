// Wording, ranking and colour for the catalog list; what the rows are (winners, provenance, install state)
// is decided in the core and read off its records.
import { groupByName, type CatalogRow, type EntryRecord, type EntryType, type Library, type PlanItem, type ScanItem } from "@loadout/core";

const HUES = [211, 275, 25, 320];

/** A stable colour per catalog, so origin reads at a glance without a legend. */
export function catalogHue(precedence: number): number {
  return HUES[(precedence - 1) % HUES.length]!;
}

/** What the list shows: which type, every catalog or one, and every copy or only the installed, missing or switched-off ones. */
export interface ListFilter {
  /** null: every type */
  type: EntryType | null;
  /** null: every catalog */
  from: string | null;
  state: "any" | "installed" | "not_installed" | "disabled";
  /** with every catalog, only the copies that would install */
  hideOverridden: boolean;
}

/** An entry copy as one card: its install badge, and the catalogs it beats where that is worth saying. */
export interface Row {
  entry: EntryRecord;
  status: string;
  tone: "installed" | "absent" | "attention" | "disabled" | "update";
  overrides: string[];
}

export const SESSION_TIMING =
  "Claude Code loads skills when a session starts, so this takes effect in your next session, not one you already have open.";

/** The badge for a copy, from the state the core read at its destination. */
export function installStatus(entry: EntryRecord): Pick<Row, "status" | "tone"> {
  if (entry.disabled && entry.installed) return { status: "disabled", tone: "disabled" };
  switch (entry.state) {
    case "installed":
      return { status: "installed", tone: "installed" };
    case "unmanaged":
      return { status: "installed outside Loadout", tone: "installed" };
    case "drifted":
      return { status: "edited locally", tone: "attention" };
    case "stale":
      return { status: "update available", tone: "update" };
    case "not_installed":
      return { status: "not installed", tone: "absent" };
  }
}

/**
 * The rows a filter shows, in list() order. Every catalog is every copy with a name's copies side by side, or
 * only the winners with `hideOverridden`; one catalog is its own copies. Disabled is the winners switched
 * off. "overrides" shows only on a winning copy while every catalog is shown.
 */
export function rowsFor(filter: ListFilter, records: EntryRecord[]): Row[] {
  let shown: EntryRecord[];
  if (filter.from !== null) shown = records.filter((e) => e.catalog === filter.from);
  else if (filter.hideOverridden) shown = records.filter((e) => e.overriddenBy === null);
  else shown = groupByName(records);
  if (filter.state === "installed") shown = shown.filter((e) => e.installed);
  if (filter.state === "not_installed") shown = shown.filter((e) => !e.installed);
  if (filter.state === "disabled") shown = shown.filter((e) => e.overriddenBy === null && e.disabled);
  if (filter.type !== null) shown = shown.filter((e) => e.type === filter.type);
  return shown.map((entry) => ({
    entry,
    ...installStatus(entry),
    overrides: filter.from !== null || entry.overriddenBy !== null ? [] : entry.overrides,
  }));
}

/**
 * The rows matching `query`, name prefix first, then anywhere in the name, then description only: a term
 * is nearly always a name being hunted, and descriptions mention other names freely. Stable, so a name's
 * copies stay together.
 */
export function searchRows(rows: Row[], query: string): Row[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const rank = (row: Row) => {
    const name = row.entry.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (name.includes(q)) return 1;
    return row.entry.description.toLowerCase().includes(q) ? 2 : 3;
  };
  return rows
    .map((row) => ({ row, rank: rank(row) }))
    .filter(({ rank }) => rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map(({ row }) => row);
}

/** Where an unmanaged item came from, as far as the scan can tell. */
export function unmanagedOrigin(item: ScanItem): string {
  if (item.attribution) {
    const { tool, source, installedAt } = item.attribution;
    return [`From ${tool}`, source, installedAt && `installed ${installedAt.slice(0, 10)}`].filter(Boolean).join(" · ");
  }
  if (item.link) return item.link.target === null ? "A link to something that is gone" : `Linked to ${item.link.target}`;
  switch (item.state.state === "unmanaged" ? item.state.origin : null) {
    case "python-cli":
      return "Installed by the old Python CLI";
    case "python-cli-edited":
      return "Edited since the Python CLI installed it";
    default:
      return "Added by hand or by another tool";
  }
}

/** Why Claude Code skips an item the scan found, or null when it loads it. */
export function unloadableReason(item: ScanItem): string | null {
  if (item.loadable) return null;
  if (!item.link || item.link.target === null) return "Claude Code can't load this: the link points at nothing.";
  return item.link.kind === "file"
    ? "Claude Code can't load this: a skill is a folder, and this links to a file."
    : "Claude Code can't load this: it should be an .md file, and this links to a folder.";
}

/** What writing to a catalog costs, in words. */
export function writeModeText(catalog: CatalogRow): string {
  if (!catalog.writable) return "read-only";
  return catalog.writeMode === "pr" ? "writes via pull request" : "writes directly";
}

type Value<T> = T extends (...args: never[]) => Promise<infer R> ? (R extends { ok: true; value: infer V } ? V : never) : never;
export type PushResult = Value<Library["applyPush"]>;

/** How a finished push ended, in words that match what happened, and the link worth offering. */
export interface PushOutcome {
  headline: string;
  detail: string | null;
  link: { url: string; label: string } | null;
}

/**
 * What a push really did. A remote push always pushes its branch and only sometimes opens the PR, so this
 * says "opened" only when the host's API opened one: a branch with a compare link is not in anyone's queue.
 */
export function describePush(result: PushResult): PushOutcome {
  if (!result.changed) {
    return { headline: "Nothing to push.", detail: `The local copy of ${result.name} already matches its source.`, link: null };
  }
  if (result.kind === "local") {
    return {
      headline: `Copied ${result.name} back to its source.`,
      detail: `${result.target} — a local source is written straight through, with no pull request.`,
      link: null,
    };
  }
  const pr = result.pr;
  if (pr?.method === "api" && pr.prUrl) {
    return { headline: "Pull request opened.", detail: `From ${pr.branch}.`, link: { url: pr.prUrl, label: "View the pull request" } };
  }
  return {
    headline: "Branch pushed — the pull request is not open yet.",
    detail: pr
      ? `${pr.branch} is on the remote. Opening the pull request is the next step, and nobody has been asked to review anything until you do.`
      : "Opening the pull request is the next step.",
    link: pr?.compareUrl ? { url: pr.compareUrl, label: "Open a pull request" } : null,
  };
}

export type { PlanItem };

/** What sits at a destination before an install, in words. */
export function describeDestState(state: PlanItem["state"]): string {
  switch (state) {
    case "installed":
      return "already installed";
    case "drifted":
      return "edited locally";
    case "unmanaged":
      return "installed outside Loadout";
    case "absent":
      return "new";
  }
}

/** The badge tone for the same state, so a destination reads here as its copy does in the list. */
export function destTone(state: PlanItem["state"]): Row["tone"] {
  switch (state) {
    case "installed":
    case "unmanaged":
      return "installed";
    case "drifted":
      return "attention";
    case "absent":
      return "absent";
  }
}

/** A clean copy a forced re-fetch lists although its files already match the source: already up to date. */
export function isUnchanged(item: PlanItem): boolean {
  return item.state === "installed" && item.preview.kind === "files" && !item.preview.newInstall && summarizeChanges(item.preview) === "no changes";
}

/**
 * A copy sync would update, in words. Sync lists only copies that differ from their source, so one the install
 * preview would call already installed is behind it, as the list says of a stale copy; unless Force re-fetch
 * listed it anyway and its files match.
 */
export function describeSyncState(item: PlanItem): string {
  if (isUnchanged(item)) return "no changes";
  if (item.state === "installed") return "update available";
  return describeDestState(item.state);
}

/** The badge tone for the same state. */
export function syncTone(item: PlanItem): Row["tone"] {
  if (isUnchanged(item)) return "installed";
  if (item.state === "installed") return "update";
  return destTone(item.state);
}

/** One line for what an install changed, as the CLI words it. */
export function summarizeChanges(preview: PlanItem["preview"]): string {
  if (preview.kind === "destination-only") return "installed";
  if (preview.newInstall) return "new install";
  const parts = (
    [
      [preview.modified.length, "modified"],
      [preview.added.length, "added"],
      [preview.removed.length, "removed"],
    ] as const
  )
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${n} ${label}`);
  return parts.length ? parts.join(", ") : "no changes";
}

/** Whether a planned item has file changes to show: a forced re-fetch also lists copies identical to their source. */
export function hasDiff(item: PlanItem): boolean {
  if (item.status !== "ready" || item.preview.kind !== "files") return false;
  return item.preview.newInstall || summarizeChanges(item.preview) !== "no changes";
}

/** How many of each type, in words: "1 skill and 2 agents". */
export function describeAmounts(items: { type: "skill" | "agent" | "prompt" }[]): string {
  const counted = (["skill", "agent", "prompt"] as const)
    .map((type) => ({ type, n: items.filter((i) => i.type === type).length }))
    .filter((t) => t.n > 0)
    .map((t) => `${t.n} ${t.type}${t.n === 1 ? "" : "s"}`);
  return listNames(counted);
}

/** Names joined for a sentence, the first few and how many more: "a, b and 3 more". */
export function listNames(names: string[], shown = 4): string {
  const visible = names.length > shown + 1 ? [...names.slice(0, shown), `${names.length - shown} more`] : names;
  if (visible.length < 2) return visible.join("");
  return `${visible.slice(0, -1).join(", ")} and ${visible.at(-1)}`;
}

/** The catalog whose copy sits at the destination when it isn't this item's, so installing replaces it; else null. */
export function replacedCatalog(item: PlanItem): string | null {
  if (item.installedFrom === null || item.installedFrom === item.catalog) return null;
  return item.installedFrom;
}

/**
 * The install button, described by the plan rather than by "is it installed somewhere", and a caution
 * per state rather than one blanket warning: a clean copy has no edits to lose, so saying it does would
 * train people to click through. Drift has its own acknowledgement.
 */
export function describeInstallAction(items: PlanItem[]): { label: string; caution: string | null } {
  // Another catalog's copy at the destination is replaced, not reinstalled.
  const present = items.filter((i) => i.state !== "absent" && replacedCatalog(i) === null);
  if (!present.length) return { label: "Install", caution: null };
  const everything = present.length === items.length;
  const label = everything ? "Reinstall" : "Install";
  if (everything && present.every((i) => i.state === "installed")) {
    return { label, caution: "Every copy already matches its source, so this only changes anything if the source has moved on since." };
  }
  return { label, caution: null };
}

/** What a catalog is and what writing to it costs, in words rather than field values. */
export function describeCatalog(catalog: CatalogRow): { what: string; note: string } {
  const what = catalog.kind === "local" ? "a file on this machine" : "a shared git repository";
  if (catalog.skipped) return { what, note: `Not loaded — ${catalog.skipped}` };
  if (!catalog.writable) return { what, note: "Registered as read-only, so nothing can be written to it." };
  if (catalog.kind !== "local") {
    const how =
      catalog.writeMode === "pr"
        ? "opens a pull request there, so it gets the same review as any other change"
        : "is committed and pushed to that repository";
    return { what, note: `Entries here are changed in the repository itself, where the change ${how}.` };
  }
  return { what, note: "Edits are saved straight to the file." };
}

/** "1st", "2nd", "3rd", "11th"… */
export function ordinal(n: number): string {
  const suffixes = ["th", "st", "nd", "rd"];
  const mod100 = n % 100;
  return `${n}${suffixes[(mod100 - 20) % 10] ?? suffixes[mod100] ?? suffixes[0]}`;
}
