import type { GitRef, Library, PlanItem } from "@loadout/core";
import { receipt } from "@loadout/core/testing";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
const summary = (w: Wrapper) => w.find(".sync__summary").text().replace(/\s+/g, " ");

describe("UI-38: sync", () => {
  it("checks on open and writes nothing until confirmed, listing what it would update and what it leaves alone", async () => {
    const { wrapper, calls } = await mountSync([
      { items: [item("tidy"), item("lint", { requiredBy: ["tidy"], state: "absent" })], upToDate: [{ ...ref("notes"), status: "up-to-date", ref: null, commit: null }], unmanaged: [{ ...ref("grill"), dest: "/Users/dev/.claude/skills/grill", origin: "foreign" }] },
    ]);
    expect(calls).toEqual([["planSync", false]]);
    expect(summary(wrapper)).toBe("2 to update · 1 already up to date · nothing has been written");
    expect(wrapper.findAll(".sync__item--changed .sync__name").map((n) => n.text())).toEqual(["tidy", "lint"]);
    expect(wrapper.text()).toContain("Loadout didn't install the copies at these destinations, so sync never overwrites them.");

    await press(wrapper, "Sync");
    expect(calls).toEqual([["planSync", false], ["applySync"]]);
    expect(summary(wrapper)).toBe("2 updated · 1 already up to date");
  });

  it("names each entry's version: a branch's move, a held commit, and what's already up to date", async () => {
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
    expect(wrapper.findAll(".sync__item--changed .sync__version").map((v) => v.text())).toEqual(["follows main · 3c4d5e6 → 7a8b9c0"]);
    expect(wrapper.findAll(".sync__item--quiet .sync__head").map((h) => h.findAll("span").map((x) => x.text()).join(" "))).toEqual([
      "design held at commit fe3b143",
      "grill follows main, at 1a2b3c4",
    ]);
    expect(wrapper.text()).toContain("Already up to date · 2");
  });

  it("calls a copy it would update behind its source, not already installed, and one a forced re-fetch listed unchanged", async () => {
    const { wrapper } = await mountSync([
      {
        items: [item("notes"), item("tidy", { state: "drifted" }), item("lint", { requiredBy: ["notes"], state: "absent" }), item("same", { preview: files() })],
        upToDate: [],
        unmanaged: [],
        loadouts: [{ name: "review", items: [item("grill")], upToDate: [] }],
      },
    ]);
    const chips = wrapper.findAll(".sync__item .status-chip").map((c) => `${c.text()} / ${c.classes().find((k) => k.startsWith("status-chip--"))}`);
    expect(chips).toEqual([
      "update available / status-chip--attention",
      "edited locally / status-chip--attention",
      "new / status-chip--absent",
      "no changes / status-chip--installed",
      "update available / status-chip--attention",
    ]);
  });

  it("says everything is up to date when there is nothing to do, and Force re-fetch plans again forced", async () => {
    const { wrapper, calls } = await mountSync([{ items: [], upToDate: [{ ...ref("tidy"), status: "unmoved", ref: null, commit: null }], unmanaged: [] }]);
    expect(summary(wrapper)).toContain("Everything is up to date");
    expect(wrapper.findAll("button").map((b) => b.text())).not.toContain("Sync");
    await press(wrapper, "Force re-fetch");
    expect(calls).toEqual([["planSync", false], ["discardPlan"], ["planSync", true]]);
  });

  it("counts what a forced re-fetch found matching its source as up to date, dimmed, and leaves it out of Synced", async () => {
    const { wrapper } = await mountSync([{ items: [item("tidy"), item("same", { preview: files() })], upToDate: [], unmanaged: [] }]);
    expect(summary(wrapper)).toBe("1 to update · 1 already up to date · nothing has been written");
    expect(wrapper.findAll(".sync__item").map((li) => [li.find(".sync__name").text(), li.classes("sync__item--quiet")])).toEqual([
      ["tidy", false],
      ["same", true],
    ]);

    await press(wrapper, "Sync");

    expect(summary(wrapper)).toBe("1 updated · 1 already up to date");
    expect(wrapper.findAll(".sync__item--changed .sync__name").map((n) => n.text())).toEqual(["tidy"]);
    expect(wrapper.find(".sync__unchanged-summary").text()).toBe("1 entries unchanged");
  });

  it("says everything is up to date when a forced re-fetch found nothing changed, still listing what it checked", async () => {
    const { wrapper } = await mountSync([{ items: [item("same", { preview: files() })], upToDate: [], unmanaged: [] }]);
    expect(summary(wrapper)).toBe("Everything is up to date · 1 already up to date · nothing has been written");
    expect(wrapper.find(".sync__item--quiet .sync__name").text()).toBe("same");
    expect(wrapper.findAll("button").map((b) => b.text())).not.toContain("Sync");
  });

  it("gates replacing local edits behind an acknowledgement", async () => {
    const { wrapper } = await mountSync([{ items: [item("tidy", { state: "drifted" })], upToDate: [], unmanaged: [] }]);
    expect(wrapper.find(".sync__warning").text()).toBe("tidy has local edits; syncing replaces them with the catalog's copy.");
    const sync = () => wrapper.findAll("button").find((b) => b.text() === "Sync")!;
    expect(sync().attributes("disabled")).toBeDefined();
    await wrapper.find(".sync__ack input").setValue(true);
    expect(sync().attributes("disabled")).toBeUndefined();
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
    await press(wrapper, "Sync");
    expect(summary(wrapper)).toBe("1 updated · 1 already up to date · 1 failed · 1 gone from disk");
    expect(wrapper.find(".sync__item--error .sync__detail").text()).toBe("clone failed for acme/skills: Permission denied (publickey).");
    expect(wrapper.find(".sync__note").text()).toContain("The record was kept and nothing was deleted.");
    expect(wrapper.find(".sync__item--gone .sync__path").text()).toBe(gone.dest);
    expect(wrapper.findAll(".sync__file").map((f) => f.text())).toEqual(["~ SKILL.md", "+ new.md"]);
    expect(wrapper.text()).toContain("was not installed · required by tidy");
  });

  it("drops the report on a failure, and Back closes the view, discarding an unapplied plan", async () => {
    const { wrapper, calls } = await mountSync([{ items: [item("tidy")], upToDate: [], unmanaged: [] }], {
      applySync: async () => ({ ok: false, error: { code: "STALE_PLAN", message: "planned destinations changed" }, warnings: [] }),
    });
    await press(wrapper, "Sync");
    expect(wrapper.find(".status-banner--error pre").text()).toBe("planned destinations changed");
    expect(wrapper.find(".sync__summary").exists()).toBe(false);

    await press(wrapper, "Check again");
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

    expect(summary(wrapper)).toBe("1 to update · 1 already up to date · nothing has been written");
    expect(wrapper.find(".sync__loadout .sync__section").text()).toBe("In loadout review · 1");
    expect(wrapper.findAll(".sync__loadout .sync__name").map((n) => n.text())).toEqual(["lint"]);

    await press(wrapper, "Sync");

    expect(calls).toEqual([["planSync", false], ["applySync"]]);
    expect(summary(wrapper)).toBe("1 updated · 1 already up to date");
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
    expect(summary(wrapper)).toBe("1 to update · 2 already up to date · nothing has been written");

    await press(wrapper, "Sync");

    expect(summary(wrapper)).toBe("1 updated · 2 already up to date");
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

    await press(wrapper, "Sync");

    expect(summary(wrapper)).toBe("Nothing changed · 0 already up to date · 1 failed");
    const failed = wrapper.find(".sync__loadout .sync__item--error");
    expect([failed.find(".sync__name").text(), failed.find(".sync__detail").text()]).toEqual(["lint", "clone failed: Permission denied"]);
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
