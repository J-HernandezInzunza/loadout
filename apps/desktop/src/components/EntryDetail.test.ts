import type { EntryDetail as Detail, Frontmatter, Library } from "@loadout/core";
import { catalogRow, entryRecord, installedRecord, receipt, seededState } from "@loadout/core/testing";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { SESSION_TIMING } from "../catalog.ts";
import { useCatalogStore } from "../stores/catalog.ts";
import { useViewStore } from "../stores/views.ts";
import { mountView } from "../testing/mountView.ts";
import EntryDetail from "./EntryDetail.vue";

const ok = <T>(value: T) => ({ ok: true as const, value, warnings: [] });
const related = (name: string, extra: Partial<Detail["requires"][number]> = {}) => ({
  type: "skill" as const,
  name,
  catalog: "team",
  description: `${name} does a thing`,
  direct: true,
  installed: false,
  state: "not_installed" as const,
  ...extra,
});

function detail(extra: Partial<Detail> = {}): Detail {
  const entry = installedRecord("installed", { name: "tidy", catalog: "team" });
  return {
    name: "tidy",
    entry,
    copies: [{ catalog: "team", wins: true, subject: true, pinned: false, overrides: [], overriddenBy: null }],
    requires: [],
    unresolvedRequires: [],
    dependents: [],
    installs: [entry.receipt!],
    source: { raw: entry.source, kind: "github", org: "acme", repo: "skills", ref: { kind: "branch", name: "main" }, filePath: "skills/tidy/SKILL.md", parentPath: "skills/tidy", filename: "SKILL.md", cloneUrls: [] },
    ...extra,
  };
}

/** The seeded machine plus a personal copy of tidy, so both copies a page lists exist in the list. */
const seed = () => {
  const state = seededState();
  return { ...state, entries: [entryRecord({ name: "tidy", overriddenBy: "team" }), ...state.entries] };
};

async function mountDetail(
  shown: Detail | ((name: string, catalog?: string) => ReturnType<Library["show"]>) = detail(),
  stop = { name: "tidy", catalog: "team" },
  extra: Partial<Library> = {},
) {
  const asked: [string, string | undefined][] = [];
  const show = typeof shown === "function" ? shown : async () => ok(shown);
  const mounted = mountView(EntryDetail, {
    seed: seed(),
    props: { stop, back: "Loadout" },
    library: { show: async (name, o) => (asked.push([name, o?.catalog]), show(name, o?.catalog)), ...extra },
  });
  await useCatalogStore().reload();
  await flushPromises();
  return { ...mounted, asked };
}

type Wrapper = Awaited<ReturnType<typeof mountDetail>>["wrapper"];
const texts = (w: Wrapper, selector: string) => w.findAll(selector).map((e) => e.text().replace(/\s+/g, " "));
/** each match's child labels joined with spaces, as a reader sees them */
const labels = (w: Wrapper, selector: string) => w.findAll(selector).map((e) => e.findAll(":scope > *").map((c) => c.text()).join(" "));

describe("UI-22: the entry page loads", () => {
  it("the copy it was opened on, titled before the read returns, with type, catalog and status badges", async () => {
    let finish = () => {};
    const { wrapper, asked } = await mountDetail(() => new Promise((resolve) => (finish = () => resolve(ok(detail())))));
    expect(asked).toEqual([["tidy", "team"]]);
    expect(wrapper.find(".page-title__heading").text()).toBe("tidy");
    expect(wrapper.find(".busy").text()).toBe("Reading tidy…");

    finish();
    await flushPromises();
    expect(texts(wrapper, ".page-title > span")).toEqual(["skill", "team", "installed"]);
  });

  it("offers Install and set up in the header, or a quieter Reinstall once installed, both opening the install page", async () => {
    const fresh = await mountDetail(detail({ entry: entryRecord({ name: "tidy", catalog: "team" }), installs: [] }));
    const install = fresh.wrapper.find(".page-title__actions button");
    expect([install.text(), install.classes("ghost")]).toEqual(["Install and set up", false]);
    await install.trigger("click");
    expect(useViewStore().installFor).toBe("tidy");

    const installed = await mountDetail();
    const refresh = installed.wrapper.find(".page-title__actions button");
    expect([refresh.text(), refresh.classes("ghost")]).toEqual(["Reinstall", true]);
  });

  it("calls this copy not installed when the destination holds another catalog's, as the list does", async () => {
    const entry = installedRecord("installed", { name: "tidy", catalog: "team", overriddenBy: "personal" });
    const reads: unknown[] = [];
    const { wrapper } = await mountDetail(detail({ entry: { ...entry, receipt: receipt({ ...entry, catalog: "personal" }) } }), undefined, {
      frontmatter: async (name, o) => (reads.push(o.from), ok({ from: "source", commit: null, raw: null, fields: [] })),
    });
    expect(texts(wrapper, ".page-title .status-chip")).toEqual(["not installed"]);
    expect(wrapper.find(".entry-detail__overridden").text()).toBe("overridden by personal");
    expect(wrapper.find(".page-title__actions button").text()).toBe("Install and set up");
    expect(texts(wrapper, ".entry-detail__version > dt")).not.toContain("This machine");
    expect(reads).toEqual([]);
    expect(wrapper.find(".copies__foreign").text()).toBe("personal's copy");
  });

  it("again when the page moves to another catalog's copy of the same name", async () => {
    const { wrapper, asked } = await mountDetail();
    await wrapper.setProps({ stop: { name: "tidy", catalog: "personal" } });
    await flushPromises();
    expect(asked).toEqual([
      ["tidy", "team"],
      ["tidy", "personal"],
    ]);
  });

  it("shows why it couldn't, and Back walks the trail", async () => {
    const { wrapper } = await mountDetail(async () => ({ ok: false, error: { code: "NOT_FOUND", message: "no entry named 'tidy'", query: "tidy", candidates: [] }, warnings: [] }));
    const views = useViewStore();
    expect(wrapper.find(".status-banner--error pre").text()).toBe("no entry named 'tidy'");
    views.trail.push({ name: "tidy", catalog: "team" });
    await wrapper.find(".view__head button").trigger("click");
    expect(views.trail).toEqual([]);
  });
});

describe("UI-23: a switched-off entry", () => {
  it("says nothing loads it and when the change lands, with no parked path", async () => {
    const { wrapper } = await mountDetail(detail({ entry: installedRecord("installed", { name: "tidy", catalog: "team", disabled: true }) }));
    expect(wrapper.find(".entry-detail__timing").text()).toBe(`Switched off, so nothing loads it. ${SESSION_TIMING}`);
    expect(wrapper.text()).not.toContain("Parked at");
  });
});

describe("UI-24: the source card", () => {
  it("names a remote source's host, repo and file, and the branch it follows with the commit installed", async () => {
    const { wrapper } = await mountDetail();
    expect(texts(wrapper, ".entry-detail__source > span")).toEqual(["acme/skills on GitHub", "skills/tidy/SKILL.md"]);
    expect(wrapper.findAll("h3")[0]!.text()).toBe("Source and version");
    const commit = detail().entry.receipt!.commit!;
    expect(texts(wrapper, ".entry-detail__version > dt")).toEqual(["Source", "Version", "Updates", "This machine", "Frontmatter", "Catalog"]);
    expect(texts(wrapper, ".entry-detail__version > dd").slice(1, 4)).toEqual(["Follows main", "Sync brings the newest commit on main.", `Installed at ${commit.slice(0, 7)}`]);
  });

  it("says a source held at a commit stays there, and opens that commit on its host", async () => {
    const sha = "fe3b143d813e0d9f0b22531e4e4c5f239745d643";
    const base = detail();
    const source = { ...base.source, ref: { kind: "commit" as const, sha } } as Detail["source"];
    const opened: string[] = [];
    mockIPC((cmd, payload) => {
      if (cmd === "plugin:opener|open_url") opened.push((payload as { url: string }).url);
    });
    const { wrapper } = await mountDetail(detail({ source }));
    expect(texts(wrapper, ".entry-detail__version dd").slice(1, 3)).toEqual([
      "Held at commit fe3b143 View the commit",
      "None by itself: Sync keeps this commit until the catalog names another.",
    ]);
    await wrapper.findAll("button").find((b) => b.text() === "View the commit")!.trigger("click");
    await flushPromises();
    expect(opened).toEqual([`https://github.com/acme/skills/commit/${sha}`]);
    clearMocks();
  });

  it("shows a local source as its path, and an unparseable one verbatim", async () => {
    const local = await mountDetail(detail({ source: { raw: "~/skills/tidy/SKILL.md", kind: "local", path: "/Users/dev/skills/tidy/SKILL.md" } }));
    expect(local.wrapper.find(".entry-detail__origin").text()).toBe("~/skills/tidy/SKILL.md");
    expect(local.wrapper.find(".entry-detail__path").exists()).toBe(false);
    const odd = await mountDetail(detail({ source: { raw: "not a source", kind: "unknown", error: "unrecognized" } }));
    expect(odd.wrapper.find(".entry-detail__origin").text()).toBe("not a source");
  });
});

describe("UI-25: On this machine", () => {
  it("lists the copy at the destination; silent about its catalog when it is the page's own", async () => {
    const { wrapper } = await mountDetail();
    expect(wrapper.find(".copies__heading").text()).toBe("On this machine (1)");
    expect(wrapper.find(".copies__dest").text()).toBe("/Users/dev/.claude/skills/tidy");
    expect(wrapper.find(".copies__foreign").exists()).toBe(false);
  });

  it("says when the copy there came from another catalog, or wasn't installed by Loadout", async () => {
    const entry = installedRecord("installed", { name: "tidy", catalog: "team" });
    const foreign = await mountDetail(detail({ entry: { ...entry, receipt: receipt({ ...entry, catalog: "personal" }) } }));
    expect(foreign.wrapper.find(".copies__foreign").text()).toBe("personal's copy");

    const byHand = await mountDetail(detail({ entry: installedRecord("unmanaged", { name: "tidy", catalog: "team" }) }));
    expect(byHand.wrapper.find(".copies__unmanaged").text()).toBe("Loadout didn't install this copy, so it has no record of what it holds");
  });

  it("is left out when nothing is installed, as the header's chip says so", async () => {
    const { wrapper } = await mountDetail(detail({ entry: entryRecord({ name: "tidy", catalog: "team" }), installs: [] }));
    expect(wrapper.find(".copies").exists()).toBe(false);
    expect(texts(wrapper, ".page-title .status-chip")).toEqual(["not installed"]);
  });
});

describe("UI-29: copies and pins", () => {
  const copies = (pinned: boolean): Detail["copies"] => [
    { catalog: "personal", wins: !pinned, subject: false, pinned: false, overrides: pinned ? [] : ["team"], overriddenBy: pinned ? "team" : null },
    { catalog: "team", wins: pinned, subject: true, pinned, overrides: pinned ? ["personal"] : [], overriddenBy: pinned ? null : "personal" },
  ];

  it("says which copy installs and why, with each copy's source", async () => {
    const { wrapper } = await mountDetail(detail({ copies: copies(false) }));
    expect(wrapper.findAll(".entry-detail__section").map((h) => h.text())).toContain("Where this comes from (2 catalogs)");
    expect(wrapper.find(".entry-detail__copies-lead").text()).toContain("Decided by catalog order.");
    expect(labels(wrapper, ".entry-detail__copy-head")).toEqual(["personal installs first by catalog order Pin to this", "team overridden by personal Use this one"]);
    expect(wrapper.find(".entry-detail__copy-head .status-chip--installed").text()).toBe("installs");
    expect(texts(wrapper, ".entry-detail__copy-source")).toEqual([
      "https://github.com/acme/skills/blob/main/skills/tidy/SKILL.md",
      "https://github.com/acme/skills/blob/main/skills/tidy/SKILL.md",
    ]);
  });

  it("names the pin when there is one, and leaves the section out when one catalog holds the name", async () => {
    const pinned = await mountDetail(detail({ copies: copies(true) }));
    expect(pinned.wrapper.find(".entry-detail__copies-lead").text()).toContain("Pinned to team, so its copy installs whatever the catalog order says.");
    expect(labels(pinned.wrapper, ".entry-detail__copy-head")[1]).toBe("team pinned installs, whatever the catalog order says Clear pin");

    const single = await mountDetail();
    expect(single.wrapper.find(".copy-chooser").exists()).toBe(false);
  });

  it("edits this copy's entry from the source card's Catalog row, where Loadout writes to the catalog", async () => {
    const { wrapper } = await mountDetail();
    const catalogRow = wrapper.findAll(".entry-detail__version > dd").at(-1)!;
    expect(catalogRow.findAll(":scope > *").map((c) => c.text())).toEqual(["Edit this entry", "team"]);
    await catalogRow.find("button").trigger("click");
    expect(useViewStore().current).toEqual({ kind: "catalogs", catalog: "team", entry: "tidy" });
  });
});

describe("UI-31: dependencies", () => {
  it("splits declared from inherited, lists dependents and what doesn't resolve, with one installed test for every pill", async () => {
    const { wrapper } = await mountDetail(
      detail({
        requires: [related("base", { direct: false, installed: true, state: "unmanaged" }), related("lint", { installed: true, state: "drifted" })],
        dependents: [related("deploy", { installed: true, state: "installed" }), related("ship", { direct: false })],
        unresolvedRequires: [
          { ref: "skill:gone", requiredBy: "tidy", reason: "not_found" },
          { ref: "lint", requiredBy: "tidy", reason: "malformed" },
          { ref: "skill:tidy", requiredBy: "lint", reason: "cycle" },
        ],
      }),
    );
    const sections = wrapper.findAll(".entry-detail__section").map((h) => h.text());
    expect(sections).toEqual(expect.arrayContaining(["Requires (1)", "Also installed, via those (1)", "Required by (2)", "Unresolved (3)"]));
    expect(labels(wrapper, ".entry-detail__dep-head")).toEqual(["lint installed", "base installed", "deploy installed", "ship via another entry not installed"]);
    expect(texts(wrapper, ".entry-detail__broken-why")).toEqual(["no catalog defines it", "not a valid type:name reference", "circular dependency"]);
    expect(wrapper.find(".entry-detail__broken .entry-detail__req-desc").text()).toBe("Required by tidy. This entry will install without it.");

    await wrapper.findAll(".entry-detail__dep")[0]!.trigger("click");
    expect(useViewStore().trail).toEqual([{ name: "lint", catalog: "team" }]);
  });
});

describe("App: an entry opened from the list", () => {
  it("is the page on screen, with Back named after the previous stop", async () => {
    const { wrapper } = mountView((await import("../App.vue")).default, { seed: { ...seededState(), catalogs: [catalogRow({ id: "team" })] } });
    await flushPromises();
    useViewStore().trail.push({ name: "tidy", catalog: "team" }, { name: "lint", catalog: "team" });
    await flushPromises();
    expect(wrapper.find(".page-title__heading").text()).toBe("lint");
    expect(wrapper.find(".view__head button").text()).toBe("← tidy");
  });
});

describe("the frontmatter", () => {
  const sha = "3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d";
  const read = (extra: Partial<Frontmatter> = {}): Frontmatter => ({
    from: "installed",
    commit: sha,
    raw: "name: tidy\ndescription: Tidies up",
    fields: [
      { key: "name", value: "tidy" },
      { key: "description", value: "Tidies up" },
      { key: "allowed-tools", value: "Read, Grep" },
    ],
    ...extra,
  });
  const notInstalled = () => detail({ entry: entryRecord({ name: "tidy", catalog: "team", description: "Tidies up" }), installs: [] });
  const press = async (w: Wrapper, label: string) => {
    await w.findAll("button").find((b) => b.text() === label)!.trigger("click");
    await flushPromises();
  };

  it("reads the installed copy without asking, under the catalog's labelled description", async () => {
    const asks: unknown[] = [];
    const { wrapper } = await mountDetail(detail(), undefined, { frontmatter: async (name, o) => (asks.push([name, o.catalog, o.from]), ok(read())) });
    expect(asks).toEqual([["tidy", "team", "installed"]]);
    expect(labels(wrapper, ".entry-detail__about")).toEqual([`Catalog description ${detail().entry.description}`]);
    expect(wrapper.find(".entry-detail__frontmatter-note").text()).toBe("From the copy installed on this machine, at 3c4d5e6.");
    expect(labels(wrapper, ".entry-detail__fields")).toEqual(["name tidy description Tidies up allowed-tools Read, Grep"]);
    expect(wrapper.findAll("button").some((b) => b.text() === "Load from source")).toBe(false);
  });

  it("loads from the source only when asked, and offers again after a failure", async () => {
    const asks: unknown[] = [];
    let fails = true;
    const { wrapper } = await mountDetail(notInstalled(), undefined, {
      frontmatter: async (_name, o) => {
        asks.push(o.from);
        if (fails) return { ok: false, error: { code: "GIT_FAILED", message: "could not reach github.com" }, warnings: [] };
        return ok(read({ from: "source" }));
      },
    });
    expect(asks).toEqual([]);
    expect(labels(wrapper, ".entry-detail__frontmatter")).toEqual(["Load from source Reads SKILL.md from acme/skills. Nothing is installed."]);

    await press(wrapper, "Load from source");
    expect(wrapper.find(".entry-detail__frontmatter-failure").text()).toBe("Couldn't read it: could not reach github.com");

    fails = false;
    await press(wrapper, "Load from source");
    expect(asks).toEqual(["source", "source"]);
    expect(wrapper.find(".entry-detail__frontmatter-note").text()).toBe("From the source, at 3c4d5e6.");
  });

  it("says when the file has none, and shows a block that isn't a mapping as written", async () => {
    const none = await mountDetail(detail(), undefined, { frontmatter: async () => ok(read({ commit: null, raw: null, fields: [] })) });
    expect(labels(none.wrapper, ".entry-detail__frontmatter")).toEqual(["From the copy installed on this machine. No frontmatter in this file."]);

    const odd = await mountDetail(detail(), undefined, { frontmatter: async () => ok(read({ raw: "name: [unclosed", fields: null })) });
    expect(odd.wrapper.find(".entry-detail__raw").text()).toBe("name: [unclosed");
  });

  it("drops a read that lands after the page moved to another copy", async () => {
    const pending: ((r: Frontmatter) => void)[] = [];
    const { wrapper } = await mountDetail(detail(), undefined, {
      frontmatter: () => new Promise((resolve) => pending.push((r) => resolve(ok(r)))),
    });
    await wrapper.setProps({ stop: { name: "tidy", catalog: "personal" } });
    await flushPromises();
    pending[1]!(read({ commit: "aaaaaaa1111" }));
    await flushPromises();
    pending[0]!(read({ commit: "bbbbbbb2222" }));
    await flushPromises();
    expect(wrapper.find(".entry-detail__frontmatter-note").text()).toBe("From the copy installed on this machine, at aaaaaaa.");
  });
});
