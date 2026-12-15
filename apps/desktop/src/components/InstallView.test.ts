import type { Library, PlanItem } from "@loadout/core";
import { entryRecord, installedRecord, seededState } from "@loadout/core/testing";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App.vue";
import { READABLE_MS } from "../services.ts";
import { useCatalogStore } from "../stores/catalog.ts";
import { useViewStore } from "../stores/views.ts";
import { mountView } from "../testing/mountView.ts";
import InstallView from "./InstallView.vue";

const ok = <T>(value: T) => ({ ok: true as const, value, warnings: [] });
const files = (extra: Partial<Extract<PlanItem["preview"], { kind: "files" }>> = {}) => ({ kind: "files" as const, newInstall: false, added: [], removed: [], modified: [], editedLocally: [], ...extra });

function item(name: string, extra: Partial<PlanItem> = {}): PlanItem {
  return {
    type: "skill",
    name,
    catalog: "team",
    catalogKey: "team",
    source: `https://github.com/acme/skills/blob/main/skills/${name}/SKILL.md`,
    ref: null,
    installedCommit: null,
    installedFrom: null,
    dest: `/Users/dev/.claude/skills/${name}`,
    requiredBy: [],
    provenance: { overrides: [], overriddenBy: null, pinned: false },
    state: "absent",
    needsConsent: false,
    status: "ready",
    preview: files({ newInstall: true }),
    destFingerprint: "x",
    ...extra,
  } as PlanItem;
}

const two = [entryRecord({ name: "tidy", overriddenBy: "team" }), installedRecord("installed", { name: "tidy", catalog: "team", pinned: true, overrides: ["personal"] })];

/** The install page for tidy over a fake recording each op; planInstall answers `plans` in turn. */
async function mountInstall(plans: PlanItem[][], extra: Partial<Library> = {}, entries = [entryRecord({ name: "tidy", catalog: "team" })]) {
  const calls: unknown[][] = [];
  let planned = 0;
  const mounted = mountView(InstallView, {
    seed: { ...seededState(), entries },
    props: { name: "tidy", back: "tidy" },
    library: {
      planInstall: async (req) => (calls.push(["planInstall", req.names, req.catalog]), ok({ items: plans[Math.min(planned++, plans.length - 1)]!, opDir: "/tmp/op", fingerprint: "f" } as never)),
      applyInstall: async (plan) => (calls.push(["applyInstall"]), ok({ installed: plan.items.filter((i) => i.status === "ready").map((i) => ({ type: i.type, name: i.name, dest: i.dest, preview: i.preview })), stopped: null, aborted: false })),
      discardPlan: async () => (calls.push(["discardPlan"]), ok(undefined)),
      planPin: async (req) => (calls.push(["planPin", req.catalog]), ok({ name: "tidy", catalog: req.catalog } as never)),
      applyPin: async (p, o) => (calls.push(["applyPin", p.catalog, o.switchInstalled]), ok({} as never)),
      ...extra,
    },
  });
  await useCatalogStore().reload();
  await flushPromises();
  return { ...mounted, calls };
}

type Wrapper = Awaited<ReturnType<typeof mountInstall>>["wrapper"];
const press = async (w: Wrapper, label: string) => {
  await w.findAll("button").find((b) => b.text() === label)!.trigger("click");
  await flushPromises();
};
const go = (w: Wrapper) => w.find(".install-preview__go");

describe("UI-28: the install hand-off", () => {
  it("opens the install page from the entry page, with Back naming the entry", async () => {
    const { wrapper } = mountView(App, { library: { launch: async () => ok({ state: "ready" as const, catalogs: [] }) } });
    await flushPromises();
    useViewStore().trail.push({ name: "tidy", catalog: "team" });
    await flushPromises();
    await wrapper.find(".page-title__actions button").trigger("click");
    await flushPromises();
    expect(wrapper.find(".page-title__heading").text()).toBe("Install and set up");
    expect(wrapper.find(".entry-install__name").text()).toBe("tidy");
    expect(wrapper.find(".view__head button").text()).toBe("← tidy");
  });

  /** The app over both catalogs' copies of tidy, opened on one copy's page; planInstall records the catalog it was asked for. */
  async function openFrom(catalog: string) {
    const planned: (string | undefined)[] = [];
    const { wrapper } = mountView(App, {
      seed: { ...seededState(), entries: two },
      library: {
        launch: async () => ok({ state: "ready" as const, catalogs: [] }),
        planInstall: async (req) => (planned.push(req.catalog), ok({ items: [item("tidy")], opDir: "/tmp/op", fingerprint: "f" } as never)),
        discardPlan: async () => ok(undefined),
      },
    });
    await flushPromises();
    useViewStore().trail.push({ name: "tidy", catalog });
    await flushPromises();
    await wrapper.find(".page-title__actions button").trigger("click");
    await flushPromises();
    const picked = (wrapper.find(".install-preview__source").element as HTMLSelectElement).value;
    return { wrapper, planned, picked };
  }

  it("starts on the copy the entry page was about when another catalog overrides it, and on the default otherwise", async () => {
    const overridden = await openFrom("personal");
    expect([overridden.picked, overridden.planned]).toEqual(["personal", ["personal"]]);
    expect(overridden.wrapper.find(".install-preview__remember").text()).toContain("Always use personal for tidy.");

    const afterwards = () => overridden.wrapper.findAll(".install-preview__facts dd").at(-1)!.text();
    expect(afterwards()).toBe("Listed on this machine. Sync puts team's copy back unless you tick Always use personal.");
    await overridden.wrapper.find(".install-preview__remember input").setValue(true);
    expect(afterwards()).toBe("Listed on this machine, brought up to date by Sync, removable any time.");

    const winner = await openFrom("team");
    expect([winner.picked, winner.planned]).toEqual(["", [undefined]]);
  });
});

describe("UI-32: the source picker", () => {
  it("is absent when one catalog holds the name", async () => {
    const { wrapper } = await mountInstall([[item("tidy")]]);
    expect(wrapper.find(".install-preview__source").exists()).toBe(false);
  });

  it("lists each holder, the default marked, and plans the chosen copy", async () => {
    const { wrapper, calls } = await mountInstall([[item("tidy")]], {}, two);
    expect(wrapper.findAll(".install-preview__source option").map((o) => o.text())).toEqual(["personal", "team · default, pinned"]);
    await wrapper.find(".install-preview__source").setValue("personal");
    await flushPromises();
    expect(wrapper.find(".install-preview__remember").text()).toContain("Always use personal for tidy.");
    expect(calls).toEqual([["planInstall", ["tidy"], undefined], ["discardPlan"], ["planInstall", ["tidy"], "personal"]]);
  });

  it("pins before installing when asked to remember, and a refused pin writes nothing", async () => {
    const choosePersonal = async (w: Wrapper) => {
      await w.find(".install-preview__source").setValue("personal");
      await flushPromises();
      await w.find(".install-preview__remember input").setValue(true);
      await w.find(".install-preview__go").trigger("click");
      await flushPromises();
    };
    const previewed = ["planInstall", "discardPlan", "planInstall"];

    const refused = await mountInstall([[item("tidy")]], { planPin: async () => ({ ok: false, error: { code: "REFUSED", message: "no" }, warnings: [] }) }, two);
    await choosePersonal(refused.wrapper);
    expect(refused.calls.map((c) => c[0])).toEqual(previewed);
    expect(refused.wrapper.find(".status-banner--error pre").text()).toBe("no");

    const pinned = await mountInstall([[item("tidy")]], {}, two);
    await choosePersonal(pinned.wrapper);
    expect(pinned.calls.map((c) => c[0])).toEqual([...previewed, "planPin", "applyPin", "applyInstall"]);
    expect(pinned.calls[4]).toEqual(["applyPin", "personal", false]);
  });
});

describe("the preview starts itself", () => {
  /** planInstall answers only when the test resolves it, so previews can overlap. */
  function mountHeld(entries = two) {
    const pending: ((items: PlanItem[]) => void)[] = [];
    const discarded: string[] = [];
    const mounted = mountInstall([], {
      planInstall: () =>
        new Promise((resolve) => pending.push((items) => resolve(ok({ items, opDir: `/tmp/op${pending.length}`, fingerprint: "f" } as never)))),
      discardPlan: async (plan) => (discarded.push(plan.items[0]!.catalog), ok(undefined)),
    }, entries);
    return { mounted, pending, discarded };
  }

  it("opens on the preview, with Install ready and nothing to press first", async () => {
    const { wrapper, calls } = await mountInstall([[item("tidy")]]);
    expect(calls).toEqual([["planInstall", ["tidy"], undefined]]);
    expect(go(wrapper).text()).toBe("Install tidy");
    const labels = wrapper.findAll(".install-preview button").map((b) => b.text());
    expect(labels).toEqual(["Re-check", "View changes", "Install tidy"]);
  });

  it("drops a preview another source overtook, showing only the newer one", async () => {
    const { mounted, pending, discarded } = mountHeld();
    const { wrapper } = await mounted;
    await wrapper.find(".install-preview__source").setValue("personal");
    await flushPromises();
    pending[1]!([item("tidy", { catalog: "personal" })]);
    await flushPromises();
    pending[0]!([item("tidy", { catalog: "team" })]);
    await flushPromises();
    expect(discarded).toEqual(["team"]);
    expect(wrapper.find(".busy").exists()).toBe(false);
    expect(go(wrapper).exists()).toBe(true);
  });

  it("discards a preview that lands after the page closed", async () => {
    const { mounted, pending, discarded } = mountHeld([entryRecord({ name: "tidy", catalog: "team" })]);
    const { wrapper } = await mounted;
    wrapper.unmount();
    pending[0]!([item("tidy")]);
    await flushPromises();
    expect(discarded).toEqual(["team"]);
  });
});

describe("a check that answers at once", () => {
  afterEach(() => vi.useRealTimers());

  it("stays on screen for the readable minimum before the preview replaces it", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const { wrapper } = mountView(InstallView, {
      seed: { ...seededState(), entries: [entryRecord({ name: "tidy", catalog: "team" })] },
      props: { name: "tidy", back: "tidy" },
      readable: READABLE_MS,
      library: { planInstall: async () => ok({ items: [item("tidy")], opDir: "/tmp/op", fingerprint: "f" } as never) },
    });
    await flushPromises();
    expect(wrapper.find(".install-preview__summary .busy").exists()).toBe(true);

    await vi.advanceTimersByTimeAsync(READABLE_MS - 1);
    expect(go(wrapper).exists()).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await flushPromises();
    expect(go(wrapper).text()).toBe("Install tidy");
  });

  it("holds an install that finishes at once in its installing state, shown in the button, then shows what it installed", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const { wrapper } = mountView(InstallView, {
      seed: { ...seededState(), entries: [entryRecord({ name: "tidy", catalog: "team" })] },
      props: { name: "tidy", back: "tidy" },
      readable: READABLE_MS,
      library: {
        planInstall: async () => ok({ items: [item("tidy")], opDir: "/tmp/op", fingerprint: "f" } as never),
        applyInstall: async (plan) => ok({ installed: plan.items.map((i) => ({ type: i.type, name: i.name, dest: i.dest, preview: i.preview })), stopped: null, aborted: false }),
      },
    });
    await vi.advanceTimersByTimeAsync(READABLE_MS);
    await flushPromises();
    await go(wrapper).trigger("click");
    await flushPromises();
    expect([go(wrapper).attributes("aria-busy"), go(wrapper).attributes("aria-label"), go(wrapper).attributes("disabled")]).toEqual(["true", "Installing…", ""]);
    expect(wrapper.find(".busy").exists()).toBe(false);
    expect(wrapper.find(".install-preview__done").exists()).toBe(false);

    await vi.advanceTimersByTimeAsync(READABLE_MS);
    await flushPromises();
    expect(wrapper.find(".install-preview__done").text()).toBe("Installed 1 item.");
  });
});

describe("the summary", () => {
  const facts = (w: Wrapper) => w.findAll(".install-preview__facts dd").map((d) => d.text());

  it("says what Install will do: how much goes into the Claude directory, from which commit, and what happens after", async () => {
    const { wrapper } = await mountInstall([
      [
        item("lint", { type: "agent", requiredBy: ["tidy"] }),
        item("tidy", {
          ref: { kind: "branch", name: "main" },
          fetched: { commit: "7a8b9c0bbbb", files: { "SKILL.md": "a", "notes.md": "b" } } as unknown as NonNullable<PlanItem["fetched"]>,
        }),
      ],
    ]);
    expect(wrapper.find(".install-preview__headline").text()).toBe("Installing puts 1 skill and 1 agent in your Claude directory");
    expect(facts(wrapper)).toEqual([
      "acme/skills, follows main, at 7a8b9c0",
      "/Users/dev/.claude/skills/tidy",
      "Listed on this machine, brought up to date by Sync, removable any time.",
    ]);
    expect(wrapper.findAll(".install-preview__changes").map((c) => c.text())).toEqual(["2 files"]);
  });

  it("is titled by the entry while it checks, and says Reinstalling when every copy is already there", async () => {
    const answers: ((items: PlanItem[]) => void)[] = [];
    const checking = await mountInstall([], {
      planInstall: () => new Promise((resolve) => answers.push((items) => resolve(ok({ items, opDir: "/tmp/op", fingerprint: "f" } as never)))),
    });
    expect(checking.wrapper.find(".install-preview__headline").text()).toBe("Install tidy");
    expect(checking.wrapper.find(".install-preview__summary .busy").exists()).toBe(true);
    answers[0]!([item("tidy", { state: "installed" })]);
    await flushPromises();
    expect(checking.wrapper.find(".install-preview__headline").text()).toBe("Reinstalling refreshes 1 skill in your Claude directory");
  });

  it("offers Re-check in the summary when the check failed", async () => {
    let fails = true;
    let checks = 0;
    const { wrapper } = await mountInstall([[item("tidy")]], {
      planInstall: async () => {
        checks++;
        if (fails) return { ok: false, error: { code: "GIT_FAILED", message: "could not reach github.com" }, warnings: [] };
        return ok({ items: [item("tidy")], opDir: "/tmp/op", fingerprint: "f" } as never);
      },
    });
    expect(wrapper.find(".status-banner--error pre").text()).toBe("could not reach github.com");
    fails = false;
    await wrapper.find(".install-preview__retry").trigger("click");
    await flushPromises();
    expect(checks).toBe(2);
    expect(go(wrapper).text()).toBe("Install tidy");
  });
});

describe("another catalog's copy at the destination", () => {
  it("says the install replaces it, names whose copy is there, and installs rather than reinstalls", async () => {
    const { wrapper } = await mountInstall([[item("tidy", { catalog: "personal", state: "installed", installedFrom: "team" })]]);
    expect(wrapper.find(".install-preview__headline").text()).toBe("Installing replaces team's tidy with personal's");
    expect(wrapper.find(".install-preview__replaces").text()).toBe("team's copy");
    expect(wrapper.find(".install-preview__item-head .status-chip").exists()).toBe(false);
    expect(go(wrapper).text()).toBe("Install tidy");
    expect(wrapper.find(".install-preview__caution").exists()).toBe(false);
  });
});

describe("UI-34: the preview", () => {
  it("lists each destination with its state, dependencies tagged, and which files change, flagging the ones you edited", async () => {
    const { wrapper } = await mountInstall([
      [
        item("lint", { requiredBy: ["tidy"] }),
        item("tidy", { state: "drifted", preview: files({ modified: ["SKILL.md", "notes.md"], added: ["new.md"], removed: ["old.md"], editedLocally: ["SKILL.md"] }) }),
      ],
    ]);
    const heads = wrapper.findAll(".install-preview__item-head").map((h) => h.findAll(":scope > *").map((c) => c.text()));
    expect(heads).toEqual([
      ["lint", "skill", "dependency", "new", "View changes"],
      ["tidy", "skill", "edited locally", "2 modified, 1 added, 1 removed", "View changes"],
    ]);
    expect(wrapper.find(".status-chip--absent").text()).toBe("new");
    expect(wrapper.find(".status-chip--attention").text()).toBe("edited locally");
    expect(wrapper.findAll(".install-preview__files li").map((l) => l.text().replace(/\s+/g, " "))).toEqual(["~ SKILL.md · you edited this", "~ notes.md", "+ new.md", "- old.md"]);
    expect(wrapper.find(".install-preview__scope").text()).toBe("Every project on this machine can use what's there. Nothing has been written yet.");
  });

  it("names each item's version: held at a commit, or the branch with the commit it installs", async () => {
    const sha = "fe3b143d813e0d9f0b22531e4e4c5f239745d643";
    const { wrapper } = await mountInstall([
      [
        item("design", { requiredBy: ["tidy"], ref: { kind: "commit", sha }, fetched: { commit: sha, files: {} } as unknown as NonNullable<PlanItem["fetched"]> }),
        item("tidy", { state: "installed", ref: { kind: "branch", name: "main" }, installedCommit: "3c4d5e6aaaa", fetched: { commit: "7a8b9c0bbbb", files: {} } as unknown as NonNullable<PlanItem["fetched"]> }),
      ],
    ]);
    expect(wrapper.findAll(".install-preview__version").map((v) => v.text())).toEqual(["held at commit fe3b143", "follows main · 3c4d5e6 → 7a8b9c0"]);
  });

  it("falls back to the destinations when the source can't be fetched", async () => {
    const { wrapper } = await mountInstall([[item("tidy", { state: "installed", preview: { kind: "destination-only" } })]]);
    expect(wrapper.text()).toContain("Couldn't fetch the source, so only the destinations are shown");
    expect(wrapper.find(".status-chip--installed").text()).toBe("already installed");
    expect(wrapper.find(".install-preview__files").exists()).toBe(false);
  });

});

describe("content Loadout didn't install (Q8 A)", () => {
  const unmanaged = [item("lint", { requiredBy: ["tidy"], state: "installed" }), item("tidy", { state: "unmanaged", needsConsent: true })];
  const mountWithOverwrite = () => {
    const overwrites: unknown[] = [];
    const mounted = mountInstall([unmanaged], {
      applyInstall: async (plan, o) => (overwrites.push(o?.overwrite), ok({ installed: plan.items.map((i) => ({ type: i.type, name: i.name, dest: i.dest, preview: i.preview })), stopped: null, aborted: false })),
    });
    return { mounted, overwrites };
  };
  const replaceOffers = (w: Wrapper) => w.findAll(".install-preview__item").map((li) => li.findAll("button").some((b) => b.text() === "Replace with the catalog's copy"));

  it("offers the catalog's copy in its place only where Loadout didn't install, and blocks Install until then", async () => {
    const { mounted } = mountWithOverwrite();
    const { wrapper } = await mounted;
    expect(wrapper.findAll(".install-preview__item")[1]!.text()).toContain("This holds a copy Loadout didn't install, so Loadout leaves it alone unless you replace it.");
    expect(replaceOffers(wrapper)).toEqual([false, true]);
    expect(go(wrapper).attributes("disabled")).toBeDefined();
  });

  it("asks first, and installs over it only after Replace it, naming that destination alone", async () => {
    const { mounted, overwrites } = mountWithOverwrite();
    const { wrapper, calls } = await mounted;
    await press(wrapper, "Replace with the catalog's copy");
    expect(wrapper.find(".install-preview__consent").text()).toContain("This deletes what is at /Users/dev/.claude/skills/tidy, which Loadout didn't install");
    expect(go(wrapper).attributes("disabled")).toBeDefined();
    expect(calls.some(([op]) => op === "applyInstall")).toBe(false);

    await press(wrapper, "Replace it");
    expect(wrapper.find(".install-preview__consent").text()).toContain("Installing deletes what is here now and puts the catalog's copy in its place.");
    expect(go(wrapper).attributes("disabled")).toBeUndefined();
    await go(wrapper).trigger("click");
    await flushPromises();
    expect(overwrites).toEqual([{ unmanaged: ["/Users/dev/.claude/skills/tidy"] }]);
  });

  it("Keep it, asked or after agreeing, leaves the copy alone and Install blocked", async () => {
    const { mounted } = mountWithOverwrite();
    const { wrapper } = await mounted;
    await press(wrapper, "Replace with the catalog's copy");
    await press(wrapper, "Keep it");
    expect(replaceOffers(wrapper)).toEqual([false, true]);
    await press(wrapper, "Replace with the catalog's copy");
    await press(wrapper, "Replace it");
    await press(wrapper, "Keep it");
    expect(go(wrapper).attributes("disabled")).toBeDefined();
  });

  it("forgets the agreement when it previews again", async () => {
    const { mounted } = mountWithOverwrite();
    const { wrapper } = await mounted;
    await press(wrapper, "Replace with the catalog's copy");
    await press(wrapper, "Replace it");
    await press(wrapper, "Re-check");
    expect(replaceOffers(wrapper)).toEqual([false, true]);
    expect(go(wrapper).attributes("disabled")).toBeDefined();
  });
});

describe("UI-35: the drift gate", () => {
  it("keeps Install disabled until overwriting the edited copies is acknowledged, dependencies included", async () => {
    const { wrapper } = await mountInstall([[item("lint", { requiredBy: ["tidy"], state: "drifted" }), item("tidy", { state: "installed" })]]);
    expect(wrapper.find(".install-preview__ack").text()).toBe("Overwrite 1 locally edited copy, discarding those edits.");
    expect(go(wrapper).attributes("disabled")).toBeDefined();
    await wrapper.find(".install-preview__ack input").setValue(true);
    expect(go(wrapper).attributes("disabled")).toBeUndefined();
  });

  it("doesn't gate a copy Loadout installed and nobody edited", async () => {
    const { wrapper } = await mountInstall([[item("tidy", { state: "installed" })]]);
    expect(wrapper.find(".install-preview__ack").exists()).toBe(false);
    expect(go(wrapper).attributes("disabled")).toBeUndefined();
  });
});

describe("UI-36: installing", () => {
  it("says Install, or Reinstall when every destination is already there, with the caution for clean copies", async () => {
    const fresh = await mountInstall([[item("tidy")]]);
    expect(go(fresh.wrapper).text()).toBe("Install tidy");

    const again = await mountInstall([[item("tidy", { state: "installed" })]]);
    expect(go(again.wrapper).text()).toBe("Reinstall tidy");
    expect(again.wrapper.find(".install-preview__caution").text()).toBe("Every copy already matches its source, so this only changes anything if the source has moved on since.");
  });

  it("reports what it installed, item by item, with the files that changed", async () => {
    const { wrapper } = await mountInstall([[item("lint", { requiredBy: ["tidy"] }), item("tidy", { state: "installed", preview: files({ modified: ["SKILL.md"], added: ["a.md", "b.md"] }) })]]);
    await go(wrapper).trigger("click");
    await flushPromises();
    expect(wrapper.find(".install-preview__done").text()).toBe("Installed 2 items.");
    expect(wrapper.findAll(".install-preview__changes").map((s) => s.text())).toEqual(["new install", "1 modified, 2 added"]);
    expect(wrapper.findAll(".install-preview__files li").map((l) => l.text())).toEqual(["~ SKILL.md", "+ a.md", "+ b.md"]);
  });

  it("ends on Done, which goes back to the list past the entry pages that led here, even after a stop", async () => {
    const { wrapper } = await mountInstall([[item("tidy")]], { applyInstall: async () => ok({ installed: [], stopped: { name: "tidy", reason: "boom" }, aborted: false }) as never });
    const views = useViewStore();
    views.trail.push({ name: "lint", catalog: "team" }, { name: "tidy", catalog: "team" });
    views.installFor = "tidy";
    await go(wrapper).trigger("click");
    await flushPromises();
    expect(go(wrapper).text()).toBe("Done");
    await press(wrapper, "Done");
    expect(views.current).toEqual({ kind: "list" });
  });

  it("re-plans when the destination changed since the preview", async () => {
    let applies = 0;
    const { wrapper, calls } = await mountInstall([[item("tidy")]], {
      applyInstall: async () => (applies++ === 0 ? { ok: false, error: { code: "STALE_PLAN", message: "changed" }, warnings: [] } : ok({ installed: [], stopped: null, aborted: false })),
    });
    await go(wrapper).trigger("click");
    await flushPromises();
    expect(calls.filter((c) => c[0] === "planInstall")).toHaveLength(2);
    expect(wrapper.find(".status-banner--warning").text()).toBe("Something changed since the preview, so here is a fresh one.");
    expect(go(wrapper).exists()).toBe(true);
  });

  it("says where it stopped, keeping what installed before it", async () => {
    const { wrapper } = await mountInstall([[item("tidy")]], { applyInstall: async () => ok({ installed: [], stopped: { name: "tidy", reason: "disk full" }, aborted: false }) });
    await go(wrapper).trigger("click");
    await flushPromises();
    expect(wrapper.find(".status-banner--error").text()).toContain("Stopped at tidy; what installed before it stays installed.");
  });

  it("discards an unapplied plan when the page closes", async () => {
    const { wrapper, calls } = await mountInstall([[item("tidy")]]);
    wrapper.unmount();
    await flushPromises();
    expect(calls.at(-1)).toEqual(["discardPlan"]);
  });
});

describe("an item's changes", () => {
  // jsdom has <dialog> but not showModal, the call that makes it modal.
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
  });
  afterEach(() => Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal"));

  it("opens from a copy Loadout didn't install, before agreeing to replace it, as what replacing it deletes", async () => {
    const asked: string[] = [];
    const tidy = item("tidy", { state: "unmanaged", needsConsent: true, preview: files({ modified: ["SKILL.md"] }) });
    const { wrapper } = await mountInstall([[tidy, item("lint", { status: "unreachable", preview: { kind: "destination-only" } })]], {
      diffPlanItem: async (_plan, dest) => (asked.push(dest), ok([{ file: "SKILL.md", change: "modified" as const, diff: "@@ -1 +1 @@\n-hand-made\n+catalog\n" }])),
    });
    expect(wrapper.findAll(".install-preview__view")).toHaveLength(1);

    await press(wrapper, "View changes");

    expect(asked).toEqual([tidy.dest]);
    const dialog = wrapper.find(".modal-dialog");
    expect(dialog.find(".plan-diff__lead").text().replace(/\s+/g, " ")).toBe(
      "From the copy on disk (−) to what installing writes (+). Loadout didn't install this copy, so the − lines are what replacing it deletes.",
    );
    expect(dialog.findAll(".diff-file__line").map((l) => l.text())).toEqual(["@@ -1 +1 @@", "-hand-made", "+catalog"]);
  });
});
