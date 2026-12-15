import type { GitRef, Library, PlanItem } from "@loadout/core";
import { receipt } from "@loadout/core/testing";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { READABLE_MS } from "../services.ts";
import { useViewStore } from "../stores/views.ts";
import { mountView } from "../testing/mountView.ts";
import SyncView from "./SyncView.vue";

const ok = <T>(value: T) => ({ ok: true as const, value, warnings: [] });
const ref = (name: string) => ({ type: "skill" as const, name, catalog: "team" });
const files = (extra = {}) => ({ kind: "files" as const, newInstall: false, added: [], removed: [], modified: [], editedLocally: [], ...extra });

function item(name: string, extra: Partial<PlanItem> = {}): PlanItem {
  return { ...ref(name), ref: null, installedCommit: null, dest: `/Users/dev/.claude/skills/${name}`, requiredBy: [], state: "installed", needsConsent: false, status: "ready", preview: files({ modified: ["SKILL.md"] }), ...extra } as PlanItem;
}

type UpToDate = (ReturnType<typeof ref> & { status: "up-to-date" | "unmoved"; ref: GitRef | null; commit: string | null })[];
type Plan = {
  items: PlanItem[];
  upToDate: UpToDate;
  unmanaged: (ReturnType<typeof ref> & { dest: string; origin: "foreign" })[];
  loadouts?: { name: string; items: PlanItem[]; upToDate: UpToDate; leftovers?: [] }[];
};

async function mountSync(plans: Plan[], library: Partial<Library> = {}) {
  const calls: unknown[][] = [];
  let planned = 0;
  const mounted = mountView(SyncView, {
    library: {
      planSync: async (req) => (calls.push(["planSync", req?.force ?? false]), ok({ loadouts: [], ...plans[Math.min(planned++, plans.length - 1)]!, opDir: "/tmp/op", fingerprint: "f" } as never)),
      discardPlan: async () => (calls.push(["discardPlan"]), ok(undefined)),
      applySync: async (plan) => (
        calls.push(["applySync"]),
        ok({
          synced: plan.items.map((i) => ({ ...ref(i.name), dest: i.dest, preview: i.preview })),
          upToDate: plan.upToDate,
          failed: [],
          dependencies: [],
          unmanaged: plan.unmanaged,
          missing: [],
          loadouts: plan.loadouts.map((l) => ({
            name: l.name,
            synced: l.items.map((i) => ({ ...ref(i.name), dest: i.dest, preview: i.preview })),
            upToDate: l.upToDate,
            failed: [],
            removed: [],
          })),
        })
      ),
      ...library,
    },
  });
  await flushPromises();
  return { ...mounted, calls };
}

type Wrapper = Awaited<ReturnType<typeof mountSync>>["wrapper"];
const press = async (w: Wrapper, label: string) => {
  await w.findAll("button").find((b) => b.text() === label)!.trigger("click");
  await flushPromises();
};
const headline = (w: Wrapper) => w.find(".sync__headline").text();
/** the summary's facts as "Label: value" */
const facts = (w: Wrapper) => {
  const values = w.findAll(".sync__facts dd").map((dd) => dd.text().replace(/\s+/g, " "));
  return w.findAll(".sync__facts dt").map((dt, i) => `${dt.text()}: ${values[i]}`);
};
const updating = (w: Wrapper) => w.findAll(".sync__group .sync__name").map((n) => n.text());
const folded = (w: Wrapper) => w.findAll(".sync__folded .sync__head").map((h) => h.findAll("span").map((s) => s.text()).join(" "));

describe("UI-38: sync", () => {
  it("checks on open and writes nothing until confirmed, saying what it would update and what it leaves alone, then ends on Done", async () => {
    const { wrapper, calls } = await mountSync([
      { items: [item("tidy"), item("lint", { requiredBy: ["tidy"], state: "absent" })], upToDate: [{ ...ref("notes"), status: "up-to-date", ref: null, commit: null }], unmanaged: [{ ...ref("grill"), dest: "/Users/dev/.claude/skills/grill", origin: "foreign" }] },
    ]);
    expect(calls).toEqual([["planSync", false]]);
    expect(headline(wrapper)).toBe("Syncing updates 2 skills");
    expect(wrapper.find(".sync__scope").text()).toBe("Each installed copy was checked against its source. Nothing has been written yet.");
    expect(facts(wrapper)).toEqual(["Updates: tidy and lint", "Leaves: 1 already up to date"]);
    expect(updating(wrapper)).toEqual(["tidy", "lint"]);
    expect(wrapper.text()).toContain("Loadout didn't install the copies at these destinations, so sync never overwrites them.");

    await press(wrapper, "Sync 2 entries");
    expect(calls).toEqual([["planSync", false], ["applySync"]]);
    expect(headline(wrapper)).toBe("Synced 2 skills");
    expect(wrapper.find(".sync__summary").classes()).toContain("sync__summary--ok");
    expect(facts(wrapper)).toEqual(["Updated: tidy and lint", "Left: 1 already up to date"]);

    useViewStore().sync = true;
    await press(wrapper, "Done");
    expect(useViewStore().sync).toBe(false);
  });

  it("names each entry's version: a branch's move, a held commit, and what's already up to date, folded away", async () => {
    const held = { kind: "commit" as const, sha: "fe3b143d813e0d9f0b22531e4e4c5f239745d643" };
    const main = { kind: "branch" as const, name: "main" };
    const { wrapper } = await mountSync([
      {
        items: [item("tidy", { ref: main, installedCommit: "3c4d5e6aaaa", fetched: { commit: "7a8b9c0bbbb" } as NonNullable<PlanItem["fetched"]> }), item("local", { ref: null, installedCommit: null })],
        upToDate: [
          { ...ref("design"), status: "up-to-date", ref: held, commit: held.sha },
          { ...ref("grill"), status: "unmoved", ref: main, commit: "1a2b3c4dddd" },
        ],
        unmanaged: [],
      },
    ]);
    expect(wrapper.findAll(".sync__group .sync__version").map((v) => v.text())).toEqual(["follows main · 3c4d5e6 → 7a8b9c0"]);
    expect(wrapper.find(".sync__folded-summary").text()).toBe("2 already up to date");
    expect(folded(wrapper)).toEqual(["design held at commit fe3b143", "grill follows main, at 1a2b3c4"]);
  });

  it("calls a copy behind its source update available in the accent tone, apart from edited and new ones", async () => {
    const { wrapper } = await mountSync([
      {
        items: [item("notes"), item("tidy", { state: "drifted" }), item("lint", { requiredBy: ["notes"], state: "absent" }), item("same", { preview: files() })],
        upToDate: [],
        unmanaged: [],
        loadouts: [{ name: "review", items: [item("grill")], upToDate: [] }],
      },
    ]);
    const chips = wrapper.findAll(".sync__group .status-chip").map((c) => `${c.text()} / ${c.classes().find((k) => k.startsWith("status-chip--"))}`);
    expect(chips).toEqual([
      "update available / status-chip--update",
      "edited locally / status-chip--attention",
      "new / status-chip--absent",
      "update available / status-chip--update",
    ]);
    expect(wrapper.findAll(".sync__group .sync__type").map((t) => t.text())).toEqual(["skill", "skill", "skill", "skill"]);
  });

  it("says everything is up to date when there is nothing to do, and Fetch everything again plans again forced", async () => {
    const { wrapper, calls } = await mountSync([{ items: [], upToDate: [{ ...ref("tidy"), status: "unmoved", ref: null, commit: null }], unmanaged: [] }]);
    expect(headline(wrapper)).toBe("Everything is up to date");
    expect(wrapper.find(".sync__go").exists()).toBe(false);
    expect(wrapper.find(".sync__refetch").text().replace(/\s+/g, " ")).toBe(
      "Checked by comparing each copy's commit with its source. Not what you expected? Fetch everything again downloads every source and compares the files.",
    );
    await press(wrapper, "Fetch everything again");
    expect(calls).toEqual([["planSync", false], ["discardPlan"], ["planSync", true]]);
  });

  it("folds what a forced re-fetch found matching its source in with what's up to date, and leaves it out of what changed", async () => {
    const { wrapper } = await mountSync([{ items: [item("tidy"), item("same", { preview: files() })], upToDate: [], unmanaged: [] }]);
    expect(headline(wrapper)).toBe("Syncing updates 1 skill");
    expect(updating(wrapper)).toEqual(["tidy"]);
    expect(folded(wrapper)).toEqual(["same"]);

    await press(wrapper, "Sync 1 entry");

    expect(facts(wrapper)).toEqual(["Updated: tidy", "Left: 1 already up to date"]);
    expect(wrapper.findAll(".sync__item--changed .sync__name").map((n) => n.text())).toEqual(["tidy"]);
    expect(wrapper.find(".sync__folded-summary").text()).toBe("1 unchanged");
  });

  it("says everything is up to date when a forced re-fetch found nothing changed, still listing what it checked", async () => {
    const { wrapper } = await mountSync([{ items: [item("same", { preview: files() })], upToDate: [], unmanaged: [] }]);
    expect(headline(wrapper)).toBe("Everything is up to date");
    expect(folded(wrapper)).toEqual(["same"]);
    expect(wrapper.find(".sync__go").exists()).toBe(false);
  });

  it("names the local edits it would overwrite, and gates Sync behind an acknowledgement", async () => {
    const { wrapper } = await mountSync([{ items: [item("tidy", { state: "drifted" })], upToDate: [], unmanaged: [] }]);
    expect(facts(wrapper)).toEqual(["Updates: tidy", "Overwrites: local edits in tidy, which can't be recovered afterwards"]);
    const sync = () => wrapper.find(".sync__go");
    expect([sync().text(), sync().attributes("disabled")]).toEqual(["Sync 1 entry", ""]);
    await wrapper.find(".sync__ack input").setValue(true);
    expect(sync().attributes("disabled")).toBeUndefined();

    await press(wrapper, "Sync 1 entry");
    expect(facts(wrapper)).toEqual(["Updated: tidy", "Overwrote: local edits in tidy", "Left: 0 already up to date"]);
  });

  it("reports failures verbatim, receipts gone from disk with what to do, dependencies it installed, and counts touched files as updated", async () => {
    const gone = receipt({ type: "skill", name: "old", catalog: "team", source: "s" });
    const { wrapper } = await mountSync([{ items: [item("tidy"), item("same", { preview: files() })], upToDate: [], unmanaged: [] }], {
      applySync: async () =>
        ok({
          synced: [
            { ...ref("tidy"), dest: "/d/tidy", preview: files({ modified: ["SKILL.md"], added: ["new.md"] }) },
            { ...ref("same"), dest: "/d/same", preview: files() },
          ],
          upToDate: [],
          failed: [{ ...ref("lint"), reason: "clone failed for acme/skills: Permission denied (publickey)." }],
          dependencies: [{ ...ref("base"), requiredBy: ["tidy"] }],
          unmanaged: [],
          missing: [gone],
          loadouts: [],
        }),
    });
    await press(wrapper, "Sync 1 entry");
    expect(headline(wrapper)).toBe("Synced 1 skill");
    expect(wrapper.find(".sync__summary").classes()).toContain("sync__summary--attention");
    expect(facts(wrapper)).toEqual(["Updated: tidy", "Failed: 1, listed below", "Gone from disk: 1, listed below", "Left: 1 already up to date"]);
    expect(wrapper.find(".sync__item--error .sync__detail").text()).toBe("clone failed for acme/skills: Permission denied (publickey).");
    expect(wrapper.find(".sync__note").text()).toContain("The record was kept and nothing was deleted.");
    expect(wrapper.find(".sync__item--gone .sync__path").text()).toBe(gone.dest);
    expect(wrapper.findAll(".sync__file").map((f) => f.text())).toEqual(["~ SKILL.md", "+ new.md"]);
    expect(wrapper.text()).toContain("was not installed · required by tidy");
  });

  it("says nothing was written when Sync fails as a whole, offers Re-check, and Back closes the view, discarding an unapplied plan", async () => {
    const { wrapper, calls } = await mountSync([{ items: [item("tidy")], upToDate: [], unmanaged: [] }], {
      applySync: async () => ({ ok: false, error: { code: "STALE_PLAN", message: "planned destinations changed" }, warnings: [] }),
    });
    await press(wrapper, "Sync 1 entry");
    expect(wrapper.find(".status-banner--error pre").text()).toBe("planned destinations changed");
    expect(headline(wrapper)).toBe("Nothing was written");

    await wrapper.find(".sync__retry").trigger("click");
    await flushPromises();
    expect(calls.filter((c) => c[0] === "planSync")).toHaveLength(2);
    useViewStore().sync = true;
    await wrapper.find(".view__head button").trigger("click");
    expect(useViewStore().sync).toBe(false);
    wrapper.unmount();
    await flushPromises();
    expect(calls.at(-1)).toEqual(["discardPlan"]);
  });

  it("counts and lists loadout members too, so a run where only they changed has something to sync", async () => {
    const lint = item("lint", { dest: "/l/review/.claude/skills/lint" });
    const { wrapper, calls } = await mountSync([{ items: [], upToDate: [], unmanaged: [], loadouts: [{ name: "review", items: [lint], upToDate: [{ ...ref("notes"), status: "unmoved", ref: null, commit: null }] }] }]);

    expect(headline(wrapper)).toBe("Syncing updates 1 skill");
    expect(wrapper.find(".sync__loadout .sync__section").text()).toBe("In loadout review · 1");
    expect(wrapper.findAll(".sync__loadout .sync__name").map((n) => n.text())).toEqual(["lint"]);

    await press(wrapper, "Sync 1 entry");

    expect(calls).toEqual([["planSync", false], ["applySync"]]);
    expect(facts(wrapper)).toEqual(["Updated: lint", "Left: 1 already up to date"]);
    expect(wrapper.find(".sync__loadout .sync__section").text()).toBe("Loadout review · 1 synced");
  });

  it("reports a loadout member a forced re-fetch found unchanged as up to date, and a loadout where nothing changed not at all", async () => {
    const lint = item("lint", { dest: "/l/review/.claude/skills/lint" });
    const same = item("same", { dest: "/l/review/.claude/skills/same", preview: files() });
    const docs = item("docs", { dest: "/l/docs/.claude/skills/docs", preview: files() });
    const { wrapper } = await mountSync([
      {
        items: [],
        upToDate: [],
        unmanaged: [],
        loadouts: [
          { name: "review", items: [lint, same], upToDate: [] },
          { name: "docs", items: [docs], upToDate: [] },
        ],
      },
    ]);
    expect(headline(wrapper)).toBe("Syncing updates 1 skill");
    expect(folded(wrapper)).toEqual(["same", "docs"]);

    await press(wrapper, "Sync 1 entry");

    expect(facts(wrapper)).toEqual(["Updated: lint", "Left: 2 already up to date"]);
    expect(wrapper.findAll(".sync__loadout .sync__section").map((h) => h.text())).toEqual(["Loadout review · 1 synced"]);
    expect(wrapper.findAll(".sync__loadout .sync__name").map((n) => n.text())).toEqual(["lint"]);
  });

  it("reports a loadout member that failed, with why", async () => {
    const lint = item("lint", { dest: "/l/review/.claude/skills/lint" });
    const { wrapper } = await mountSync([{ items: [], upToDate: [], unmanaged: [], loadouts: [{ name: "review", items: [lint], upToDate: [] }] }], {
      applySync: async () =>
        ok({
          synced: [],
          upToDate: [],
          failed: [],
          dependencies: [],
          unmanaged: [],
          missing: [],
          loadouts: [{ name: "review", synced: [], upToDate: [], failed: [{ ...ref("lint"), reason: "clone failed: Permission denied" }], removed: [] }],
        }),
    });

    await press(wrapper, "Sync 1 entry");

    expect(headline(wrapper)).toBe("Nothing changed");
    expect(facts(wrapper)).toEqual(["Failed: 1, listed below", "Left: 0 already up to date"]);
    const failed = wrapper.find(".sync__loadout .sync__item--error");
    expect([failed.find(".sync__name").text(), failed.find(".sync__detail").text()]).toEqual(["lint", "clone failed: Permission denied"]);
  });

  it("holds a check that answers at once on screen for the readable minimum", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { wrapper } = mountView(SyncView, {
        readable: READABLE_MS,
        library: { planSync: async () => ok({ items: [item("tidy")], upToDate: [], unmanaged: [], loadouts: [], opDir: "/tmp/op", fingerprint: "f" } as never) },
      });
      await flushPromises();
      expect(headline(wrapper)).toBe("Checking every installed entry against its source");

      await vi.advanceTimersByTimeAsync(READABLE_MS);
      await flushPromises();
      expect(headline(wrapper)).toBe("Syncing updates 1 skill");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the plan on screen while it syncs, the Sync button saying so, until the run's held minimum has passed", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const held = mountView(SyncView, {
        readable: READABLE_MS,
        library: {
          planSync: async () => ok({ items: [item("tidy")], upToDate: [], unmanaged: [], loadouts: [], opDir: "/tmp/op", fingerprint: "f" } as never),
          applySync: async (plan) => ok({ synced: plan.items.map((i) => ({ ...ref(i.name), dest: i.dest, preview: i.preview })), upToDate: [], failed: [], dependencies: [], unmanaged: [], missing: [], loadouts: [] }),
        },
      }).wrapper;
      await vi.advanceTimersByTimeAsync(READABLE_MS);
      await flushPromises();
      await held.find(".sync__go").trigger("click");
      await flushPromises();
      expect(headline(held)).toBe("Syncing updates 1 skill");
      const sync = held.find(".sync__go");
      expect([sync.attributes("aria-busy"), sync.attributes("aria-label"), sync.attributes("disabled"), sync.text()]).toEqual(["true", "Syncing…", "", "Sync 1 entry"]);
      expect(held.find(".sync__actions .busy").exists()).toBe(false);

      await vi.advanceTimersByTimeAsync(READABLE_MS);
      await flushPromises();
      expect(headline(held)).toBe("Synced 1 skill");
    } finally {
      vi.useRealTimers();
    }
  });

  describe("an item's changes", () => {
    // jsdom has <dialog> but not showModal, the call that makes it modal.
    beforeEach(() => {
      HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
      });
    });
    afterEach(() => Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal"));

    it("opens from a row with file changes as a diff per file, warning that a drifted copy's edits are among the removed lines", async () => {
      const tidy = item("tidy", { state: "drifted", preview: files({ modified: ["SKILL.md"], removed: ["notes.md"], editedLocally: ["SKILL.md"] }) });
      const asked: string[] = [];
      const { wrapper } = await mountSync([{ items: [tidy, item("lint", { status: "unreachable", preview: { kind: "destination-only" } }), item("same", { preview: files() })], upToDate: [], unmanaged: [] }], {
        diffPlanItem: async (_plan, dest) => (
          asked.push(dest),
          ok([
            { file: "SKILL.md", change: "modified" as const, diff: "--- a/SKILL.md\n+++ b/SKILL.md\n@@ -1,2 +1,2 @@\n one\n-mine\n+theirs\n" },
            { file: "notes.md", change: "removed" as const, skipped: "binary" as const },
          ])
        ),
      });
      expect(wrapper.findAll(".sync__view")).toHaveLength(1);

      await press(wrapper, "View changes");

      expect(asked).toEqual([tidy.dest]);
      const dialog = wrapper.find(".modal-dialog");
      expect(dialog.find(".modal-dialog__title").text()).toBe("Changes to tidy");
      expect(dialog.find(".plan-diff__lead").text()).toContain("Your local edits are among the − lines and will be lost.");
      const [skill, notes] = dialog.findAll(".diff-file");
      expect(skill!.find(".diff-file__name").text().replace(/\s+/g, " ")).toBe("SKILL.md modified edited locally");
      expect(skill!.findAll(".diff-file__line").map((l) => [l.classes().at(-1), l.text()])).toEqual([
        ["diff-file__line--hunk", "@@ -1,2 +1,2 @@"],
        ["diff-file__line--same", "one"],
        ["diff-file__line--del", "-mine"],
        ["diff-file__line--add", "+theirs"],
      ]);
      expect(notes!.find(".plan-diff__skipped").text()).toBe("Not text, so there is nothing to show line by line.");

      await press(wrapper, "Close");
      expect(wrapper.find(".modal-dialog").exists()).toBe(false);
    });

    it("says why when the copies can't be read", async () => {
      const { wrapper } = await mountSync([{ items: [item("tidy")], upToDate: [], unmanaged: [] }], {
        diffPlanItem: async () => ({ ok: false as const, error: { code: "STALE_PLAN" as const, message: "tidy changed on disk since the check" }, warnings: [] }),
      });

      await press(wrapper, "View changes");

      expect(wrapper.find(".modal-dialog .status-banner--error pre").text()).toBe("tidy changed on disk since the check");
    });
  });
});
