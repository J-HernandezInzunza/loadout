import { catalogRow, entryRecord, installedRecord } from "@loadout/core/testing";
import { describe, expect, it } from "vitest";
import { rowsFor, SESSION_TIMING } from "../catalog.ts";
import { mountView } from "../testing/mountView.ts";
import EntryList from "./EntryList.vue";

const catalogs = [catalogRow({ id: "personal" }), catalogRow({ id: "team", precedence: 2 })];

function mountList(records: Parameters<typeof rowsFor>[1], showOrigin = true) {
  return mountView(EntryList, { props: { rows: rowsFor({ type: null, from: null, state: "any", hideOverridden: false }, records), catalogs, showOrigin } }).wrapper;
}

describe("UI-18: an entry card", () => {
  it("shows type, name, origin, pins, precedence, badge, description and requires", () => {
    const list = mountList([
      installedRecord("installed", { name: "tidy", catalog: "team", pinned: true, overrides: ["personal"], requires: ["skill:lint", "prompt: style"] }),
      entryRecord({ name: "tidy", catalog: "personal", overriddenBy: "team", description: "Personal tidy" }),
    ]);
    const [winner, loser] = list.findAll(".entry-list__item");
    expect(winner!.find(".entry-list__type").text()).toBe("skill");
    const head = (card: typeof winner) => card!.findAll(".entry-list__head > span").map((s) => s.text());
    expect(head(winner)).toEqual(["tidy", "team", "pinned", "overrides personal", "installed"]);
    expect(winner!.find(".entry-list__pinned .chip-icon--pin").exists()).toBe(true);
    expect(winner!.find(".entry-list__desc").text()).toBe("tidy does a thing");
    expect(winner!.find(".entry-list__requires").text()).toBe("requires: skill:lint, prompt: style");
    expect(head(loser)).toEqual(["tidy", "personal", "overridden by team", "not installed"]);
    expect(loser!.find(".entry-list__requires").exists()).toBe(false);
  });

  it("puts the type under the switch on a card with one, and on the name's line on a card without", () => {
    const list = mountList([installedRecord("installed", { name: "tidy", catalog: "team" }), entryRecord({ name: "lint", catalog: "team" })]);
    const [withSwitch, without] = list.findAll(".entry-list__item");
    const lead = (card: typeof withSwitch) => [...card!.element.children].map((el) => el.className).filter((c) => /switch|type/.test(c));
    expect(lead(withSwitch)).toEqual(["entry-list__switch", "entry-list__type entry-list__type--under"]);
    expect(lead(without)).toEqual(["entry-list__type"]);
  });

  it("opens the copy that was clicked, with its catalog, through a button named for it", async () => {
    const list = mountList([entryRecord({ name: "tidy", catalog: "team" }), entryRecord({ name: "tidy", catalog: "personal", overriddenBy: "team" })]);
    const open = list.findAll(".entry-list__open");
    expect(open.map((b) => b.attributes("aria-label"))).toEqual(["Open tidy", "Open tidy"]);
    await open[1]!.trigger("click");
    expect(list.emitted("select")).toEqual([[{ name: "tidy", catalog: "personal" }]]);
  });

  it("chips an entry held at a commit, apart from catalog pins and even with one catalog; one following a branch has none", () => {
    const sha = "fe3b143d813e0d9f0b22531e4e4c5f239745d643";
    const list = mountList([installedRecord("installed", { name: "design", ref: { kind: "commit", sha } }), installedRecord("installed", { name: "grill" })], false);
    const chips = list.findAll(".entry-list__item").map((card) => card.find(".entry-list__held").exists() && card.find(".entry-list__held").text());
    expect(chips).toEqual(["held at fe3b143", false]);
    expect(list.find(".entry-list__held .chip-icon--lock").exists()).toBe(true);
    expect(list.find(".entry-list__pinned").exists()).toBe(false);
  });

  it("leaves origin and pins off when only one catalog is registered", () => {
    const list = mountList([entryRecord({ name: "tidy", pinned: true })], false);
    expect(list.find(".entry-list__origin").exists()).toBe(false);
    expect(list.find(".entry-list__pinned").exists()).toBe(false);
  });

  it("dashes and dims a switched-off card, whose tooltip says when the change lands and nothing about parking", () => {
    const list = mountList([installedRecord("installed", { name: "off", disabled: true }), installedRecord("installed", { name: "on" })]);
    const [off, on] = list.findAll(".entry-list__card");
    expect(off!.classes()).toContain("entry-list__card--off");
    expect(off!.find(".entry-list__open").attributes("title")).toBe(`disabled\n${SESSION_TIMING}`);
    expect(on!.find(".entry-list__open").attributes("title")).toBeUndefined();
  });
});
