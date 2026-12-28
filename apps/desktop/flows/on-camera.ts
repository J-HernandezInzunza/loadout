// What a flow does on camera: hold still, leave time for the pointer, mark a scene. A flow runs in one of three modes:
//
//   off       `npm run flows`: every function here does nothing, and the flow runs at full speed
//   record    `npm run record` (M16.12): plays at the pace timing.ts sets while the recorder films the app's window
//             (S17). Nothing is drawn in the page: a cue sheet notes where a pointer, captions and zooms belong
//   preview   `npm run record:preview`: plays exactly as a recording does, for someone watching. Nothing films it
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import type { Browser } from "./app.ts";
import type { CueKind, RawCues } from "./cues.ts";
import { readStory } from "./story.ts";
import { timing } from "./timing.ts";

export type Mode = "off" | "record" | "preview";

const mode = (process.env.FLOW_MODE || "off") as Mode;
/** Whether the flow plays at the pace timing.ts sets, rather than at full speed. */
export const paced = mode !== "off";

const cues: RawCues["cues"] = [];
const cue = (kind: CueKind) => cues.push({ ...kind, at: Date.now() });

/** The window in points, as the app is configured to open it. */
const appWindow = (() => {
  const config = readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8");
  return (JSON.parse(config) as { app: { windows: { width: number; height: number }[] } }).app.windows[0]!;
})();

interface Display {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs one of Tauri's window commands on the app's window. */
type WindowCommand = <T>(command: string) => Promise<T>;

/**
 * Brings the window to the front. macOS can refuse to make the app the active one, leaving its window buttons grey,
 * so a recording, whose takes have to match, keeps trying and asks for a click.
 */
async function bringToFront(windowCommand: WindowCommand): Promise<void> {
  await windowCommand("set_focus");
  await pause(600);
  if (mode !== "record" || (await windowCommand<boolean>("is_focused"))) return;
  console.log("\nmacOS left another app active. Click the title bar of the Loadout window to go on.\n");
  const deadline = Date.now() + 60_000;
  while (!(await windowCommand<boolean>("is_focused"))) {
    if (Date.now() > deadline) throw new Error("Loadout never became the active app, so its window buttons would film grey");
    await pause(1000);
    await windowCommand("set_focus");
  }
  await pause(600);
}

/**
 * The display to record on: RECORD_DISPLAY's, else the sharpest, then the biggest. The window is centred there at
 * its configured size, since macOS may have opened it on another display and shrunk it to fit, and brought to the
 * front, since the recorder films whatever is drawn over its region.
 */
async function stage(browser: Browser, windowCommand: WindowCommand): Promise<void> {
  const displays = JSON.parse(execFileSync(process.env.RECORDER!, ["displays"], { encoding: "utf8" })) as Display[];
  const chosen = process.env.RECORD_DISPLAY
    ? displays.find((d) => String(d.id) === process.env.RECORD_DISPLAY)
    : [...displays].sort((a, b) => b.scale - a.scale || b.width * b.height - a.width * a.height)[0];
  if (!chosen) throw new Error(`no display ${process.env.RECORD_DISPLAY ?? ""}: ${displays.map((d) => d.id).join(", ")}`);
  const { width, height } = appWindow;
  await browser.setWindowRect(Math.round(chosen.x + (chosen.width - width) / 2), Math.round(chosen.y + (chosen.height - height) / 2), width, height);
  const placed = await browser.getWindowRect();
  if (Math.abs(placed.width - width) > 1 || Math.abs(placed.height - height) > 1) {
    throw new Error(`the window is ${placed.width}x${placed.height} on display ${chosen.id}, not ${width}x${height}: RECORD_DISPLAY=<id> picks another (${displays.map((d) => d.id).join(", ")})`);
  }
  await bringToFront(windowCommand);
}

/** What the pointer needs of an element: where it is. */
interface Placed {
  getLocation(): Promise<{ x: number; y: number }>;
  getSize(): Promise<{ width: number; height: number }>;
}

/** Where the pointer last went, in the page. */
let pointer: { x: number; y: number } | undefined;

const middleOf = async (el: Placed) => {
  const { x, y } = await el.getLocation();
  const { width, height } = await el.getSize();
  return { x: x + width / 2, y: y + height / 2 };
};

/**
 * How far the list around an element has to scroll to bring it to the middle, or as near as the list goes: where
 * WebDriver's own click would put it, in one jump. With a time, in ms, the list also starts scrolling there.
 */
const distanceToMiddle = (browser: Browser, el: Placed, ms = 0) =>
  browser.execute(
    (el: HTMLElement, ms: number) => {
      const scrolls = (box: HTMLElement) => box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY);
      let list = el.parentElement;
      // A dialog covers the page it's in, so nothing outside it scrolls for what's in it.
      while (list && !scrolls(list)) list = list.tagName === "DIALOG" ? null : list.parentElement;
      if (!list) return 0;
      const box = list;
      const row = el.getBoundingClientRect();
      const wanted = row.top + row.height / 2 - (box.getBoundingClientRect().top + box.clientHeight / 2);
      const from = box.scrollTop;
      const distance = Math.min(Math.max(wanted, -from), box.scrollHeight - box.clientHeight - from);
      const start = performance.now();
      const step = () => {
        const done = Math.min(1, (performance.now() - start) / ms);
        // Slow at both ends, as a hand on a trackpad scrolls.
        box.scrollTop = from + (distance * (1 - Math.cos(Math.PI * done))) / 2;
        if (done < 1) requestAnimationFrame(step);
      };
      if (ms > 0 && Math.abs(distance) >= 1) requestAnimationFrame(step);
      return distance;
    },
    el as unknown as HTMLElement,
    ms,
  );

/** Scrolls an element to the middle of its list, at the pace timing.ts sets. */
export async function scrollToMiddle(browser: Browser, el: Placed): Promise<void> {
  if (!paced) return;
  const distance = await distanceToMiddle(browser, el, timing.scrolling);
  // The script returns as the scroll starts, so it's given its time here, and a moment to finish.
  if (Math.abs(distance) >= 1) await pause(timing.scrolling + 100);
}

/**
 * Takes the pointer to where an element's text will be, just under it, then scrolls the list until it's there. `row`
 * is what gets clicked next, with `pressHere`, so it's what the list is scrolled to.
 */
export async function scrollUnderPointer(browser: Browser, row: Placed, text: Placed): Promise<void> {
  if (!paced) return;
  const distance = await distanceToMiddle(browser, row);
  const { x, y } = await middleOf(text);
  const { height } = await text.getSize();
  await pause(timing.glide);
  pointer = { x, y: y + height / 2 - distance + 2 };
  cue({ point: pointer });
  await pause(timing.settle);
  await scrollToMiddle(browser, row);
}

/** Leaves the pointer the time to get to the element's centre, without clicking. */
export async function pointTo(browser: Browser, el: Placed): Promise<void> {
  if (!paced) return;
  await scrollToMiddle(browser, el);
  await pause(timing.afterScroll);
  pointer = await middleOf(el);
  await pause(timing.glide);
  cue({ point: pointer });
}

/** The same, and notes the click, which is left to the caller. */
export async function pointAndNoteClick(browser: Browser, el: Placed): Promise<void> {
  if (!paced) return;
  await scrollToMiddle(browser, el);
  await pause(timing.afterScroll);
  pointer = await middleOf(el);
  await pause(timing.glide);
  cue({ click: pointer });
}

/** Notes a click where the pointer already is. */
export function clickHere(): void {
  if (!paced) return;
  if (!pointer) throw new Error("the pointer hasn't been anywhere yet, so it can't click where it is");
  cue({ click: pointer });
}

/** After a click: time for the change to land on screen. */
export const settle = () => (paced ? pause(timing.settle) : Promise.resolve());

/**
 * A page held on screen before the next step, for one of `read`'s times; nothing at full speed. It's noted for the
 * site, which sets the waits between two scenes itself and would otherwise cut this one short.
 */
export async function linger(ms: number): Promise<void> {
  if (!paced) return;
  cue({ hold: ms / 1000 });
  await pause(ms);
}

/**
 * Marks where one of the story's scenes starts: its caption, in showcase/stories/<flow>/story.json, lights up here. It
 * goes before the step the caption is about, so whoever watches reads what's coming and then sees it happen.
 */
export async function scene(id: string): Promise<void> {
  if (!paced) return;
  const { scenes } = readStory(process.env.RECORD_STORY!);
  if (!scenes.some((s) => s.id === id)) throw new Error(`the story has no scene "${id}": ${scenes.map((s) => s.id).join(", ")}`);
  // What the scene opens on is on screen before its caption.
  await pause(timing.settle);
  cue({ scene: id });
  await pause(timing.scene);
}

/** Marks a moment to keep as a screenshot, which is pulled from the film. */
export async function shot(name: string): Promise<void> {
  if (!paced) return;
  await pause(timing.settle);
  cue({ shot: name });
}

/**
 * Stages the window and starts the recorder on the app's process; the returned stop holds the last state a moment,
 * then stops it and writes down the cues. A preview holds the same first and last moments, with no recorder.
 */
export async function startFilming(browser: Browser, appPid: number, windowCommand: WindowCommand): Promise<() => Promise<void>> {
  if (!paced) return async () => {};
  if (mode === "preview") {
    await bringToFront(windowCommand);
    await pause(timing.lead);
    return async () => {
      await pause(timing.tail);
    };
  }
  await stage(browser, windowCommand);
  const page = await browser.execute(() => ({ width: innerWidth, height: innerHeight }));
  const recorder: ChildProcess = spawn(process.env.RECORDER!, ["record", String(appPid), `${process.env.RECORD_TO}.mov`], { stdio: ["ignore", "ignore", "pipe"] });
  let said = "";
  recorder.stderr!.on("data", (d: Buffer) => (said += d.toString()));
  // Listened for now, since the recorder can die partway, long before the stop.
  const exited = new Promise<number | null>((r) => recorder.once("exit", (code) => r(code)));
  // The flow starts once the film has, however slowly the recorder does, or its first scene would be missing.
  const firstFrame = () => Number(/first frame at (\d+)/.exec(said)?.[1] ?? 0);
  const deadline = Date.now() + 10_000;
  while (!firstFrame()) {
    if (recorder.exitCode !== null) throw new Error(said.trim() || `the recorder quit (exit ${recorder.exitCode})`);
    if (Date.now() > deadline) {
      recorder.kill("SIGKILL");
      throw new Error(`the recorder gave no frame within 10 s. ${said.trim()}`);
    }
    await pause(50);
  }
  await pause(timing.lead);
  return async () => {
    await pause(timing.tail);
    const end = Date.now();
    recorder.kill("SIGINT");
    const code = await Promise.race([exited, pause(20_000).then(() => "timeout" as const)]);
    if (code === "timeout") {
      recorder.kill("SIGKILL");
      throw new Error(`the recorder didn't stop within 20 s: ${said.trim()}`);
    }
    if (code !== 0) throw new Error(`the recorder failed (exit ${code}): ${said.trim()}`);
    const raw: RawCues = { start: firstFrame(), end, page, cues };
    writeFileSync(`${process.env.RECORD_TO}.raw.json`, JSON.stringify(raw));
  };
}
