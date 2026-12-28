// The showcase contract (showcase/): the stories there are filmed here, and the site shows their words, so each needs a
// flow that plays its scenes, and a caption and alt text for everything shown. That goes for one that showcase.json
// doesn't list too, so it's ready to come back.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cueSheet } from "../apps/desktop/flows/cues.ts";
import { readShowcase, readStory } from "../apps/desktop/flows/story.ts";

const path = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const showcase = readShowcase();
const stories = readdirSync(path("showcase/stories"), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);

describe("showcase/", () => {
  it("names a record command that exists", () => {
    const { scripts } = JSON.parse(readFileSync(path("package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(Object.keys(scripts).map((name) => `npm run ${name}`)).toContain(showcase.record);
  });

  it("lists only stories that are there", () => {
    expect(showcase.stories.filter((id) => !stories.includes(id))).toEqual([]);
  });

  it.each(stories)("the %s story is played by its flow, scene by scene", (id) => {
    const flow = path(`apps/desktop/flows/${id}.flow.ts`);
    expect(existsSync(flow)).toBe(true);
    const source = readFileSync(flow, "utf8");
    const played = (call: RegExp) => [...source.matchAll(call)].map((m) => m[1]);
    const { scenes, shots = [] } = readStory(id);
    expect(played(/\bscene\("([^"]+)"\)/g)).toEqual(scenes.map((s) => s.id));
    expect(played(/\bshot\("([^"]+)"\)/g)).toEqual(shots.map((s) => s.name));
  });

  it.each(stories)("the %s story has every word the site shows", (id) => {
    const { title, scenes, shots = [] } = readStory(id);
    const words = [title, ...scenes.map((s) => s.caption), ...shots.map((s) => s.alt)];
    expect(words.filter((w) => !w?.trim())).toEqual([]);
  });
});

describe("cueSheet", () => {
  // A 1100×760 window at 2x: a 28-point title bar above a 732-point page.
  const film = { width: 2200, height: 1520 };
  const raw = { start: 10_000, end: 22_500, page: { width: 1100, height: 732 } };

  it("times cues from the film's first frame", () => {
    const sheet = cueSheet({ ...raw, cues: [{ at: 11_400, scene: "browse" }, { at: 15_250, shot: "install" }] }, film);
    expect(sheet).toEqual({ size: film, duration: 12.5, cues: [{ t: 1.4, scene: "browse" }, { t: 5.25, shot: "install" }] });
  });

  it("places a click in the filmed window, below its title bar", () => {
    const { cues } = cueSheet({ ...raw, cues: [{ at: 12_000, click: { x: 550, y: 352 } }] }, film);
    expect(cues).toEqual([{ t: 2, click: { x: 0.5, y: 0.5 } }]);
  });

  it("places what the pointer only shows the same way", () => {
    const { cues } = cueSheet({ ...raw, cues: [{ at: 12_000, point: { x: 275, y: 162 } }] }, film);
    expect(cues).toEqual([{ t: 2, point: { x: 0.25, y: 0.25 } }]);
  });

  it("passes on how long a page is held to be read", () => {
    const { cues } = cueSheet({ ...raw, cues: [{ at: 12_000, hold: 0.5 }] }, film);
    expect(cues).toEqual([{ t: 2, hold: 0.5 }]);
  });
});
