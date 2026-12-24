// What a flow does on camera: hold still, glide the cursor, mark a scene. A flow runs in one of four modes:
//
//   off       `npm run flows`: nothing films, so every function here does nothing and the flow runs at full speed
//   record    `npm run record` (M16.12): plays at the pace timing.ts sets while the recorder films the app's window
//             (S17). The cursor, its click ring and the chapter cards are drawn in the page, in one overlay in the top
//             layer, since WebDriver's clicks move no pointer
//   capture   `showcase/capture`: plays at the same pace, but films the app clean. Nothing is drawn in the page, and a
//             cue sheet notes where a pointer, captions and zooms belong
//   preview   `npm run record:preview`: plays exactly as a capture does, for someone watching. Nothing films it
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser } from "./app.ts";
import type { CueKind, RawCues } from "./cues.ts";
import { appWindow } from "./film.ts";
import { readStory } from "./story.ts";
import { timing } from "./timing.ts";

export type Mode = "off" | "record" | "capture" | "preview";

const mode = (process.env.FLOW_MODE || "off") as Mode;
/** Whether the flow plays at the pace timing.ts sets, rather than at full speed. */
export const paced = mode !== "off";

const cues: RawCues["cues"] = [];
const cue = (kind: CueKind) => cues.push({ ...kind, at: Date.now() });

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
 * so a capture, whose takes have to match, keeps trying and asks for a click.
 */
async function bringToFront(windowCommand: WindowCommand): Promise<void> {
  await windowCommand("set_focus");
  await pause(600);
  if (mode !== "capture" || (await windowCommand<boolean>("is_focused"))) return;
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

/** The overlay: injected once per app, raised above any modal <dialog> before each move. */
function injectOverlay(browser: Browser) {
  return browser.execute(() => {
    const layer = document.createElement("div");
    layer.id = "__record";
    layer.popover = "manual";
    Object.assign(layer.style, { position: "fixed", inset: "0", margin: "0", padding: "0", border: "0", background: "transparent", width: "100vw", height: "100vh", maxWidth: "none", maxHeight: "none", overflow: "visible", pointerEvents: "none" });
    document.body.append(layer);
    layer.showPopover();
    const cursor = document.createElement("div");
    cursor.id = "__record_cursor";
    cursor.innerHTML = '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2 L2 22 L7.5 17 L11 25.5 L14.5 24 L11 15.8 L18.5 15.8 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(cursor.style, { position: "absolute", left: "0", top: "0", zIndex: "3", transform: `translate(${innerWidth / 2}px, ${innerHeight * 0.6}px)`, transition: "transform 650ms cubic-bezier(.25,.8,.3,1)", filter: "drop-shadow(0 1px 1.5px rgba(0,0,0,.35))" });
    layer.append(cursor);
    const style = document.createElement("style");
    style.textContent = "@keyframes __record_ring{from{transform:translate(-50%,-50%) scale(.3);opacity:.55}to{transform:translate(-50%,-50%) scale(1.6);opacity:0}}";
    document.head.append(style);
  });
}

/** Re-showing the overlay puts it above a dialog opened since, and resets the cursor's transition: reading its style keeps the glide. */
function raise(browser: Browser) {
  return browser.execute(() => {
    const layer = document.getElementById("__record")!;
    layer.hidePopover();
    layer.showPopover();
    void getComputedStyle(document.getElementById("__record_cursor")!).transform;
  });
}

/** What pointAt needs of an element: where it is. */
interface Placed {
  getLocation(): Promise<{ x: number; y: number }>;
  getSize(): Promise<{ width: number; height: number }>;
}

/** Scrolls an element smoothly into view, or to the middle of it, and waits for it to stop: a click would jump there. */
export async function bringIntoView(browser: Browser, el: Placed, block: "nearest" | "center" = "nearest"): Promise<void> {
  if (!paced) return;
  await browser.execute(async (el: HTMLElement, block: "nearest" | "center") => {
    el.scrollIntoView({ behavior: "smooth", block });
    let top = NaN;
    for (let still = 0; still < 6; ) {
      await new Promise(requestAnimationFrame);
      const now = el.getBoundingClientRect().top;
      still = now === top ? still + 1 : 0;
      top = now;
    }
  }, el as unknown as HTMLElement, block);
}

async function glide(browser: Browser, x: number, y: number): Promise<void> {
  if (mode === "record") {
    await raise(browser);
    await browser.execute((x: number, y: number) => {
      document.getElementById("__record_cursor")!.style.transform = `translate(${x - 2}px, ${y - 2}px)`;
    }, x, y);
  }
  await pause(timing.glide);
}

/** Glides the cursor to just under an element, to show it without covering it. */
export async function pointUnder(browser: Browser, el: Placed): Promise<void> {
  if (!paced) return;
  const { x, y } = await el.getLocation();
  const { width, height } = await el.getSize();
  const under = { x: x + width / 2, y: y + height + 2 };
  await glide(browser, under.x, under.y);
  cue({ point: under });
}

/** Glides the cursor to the element's centre, rings it, and leaves the click to the caller; a capture notes the click. */
export async function pointAt(browser: Browser, el: Placed): Promise<void> {
  if (!paced) return;
  await bringIntoView(browser, el);
  await pause(timing.scroll);
  const { x, y } = await el.getLocation();
  const { width, height } = await el.getSize();
  const cx = x + width / 2;
  const cy = y + height / 2;
  await glide(browser, cx, cy);
  cue({ click: { x: cx, y: cy } });
  if (mode !== "record") return;
  await browser.execute((cx: number, cy: number) => {
    const ring = document.createElement("div");
    Object.assign(ring.style, { position: "absolute", left: `${cx}px`, top: `${cy}px`, width: "34px", height: "34px", borderRadius: "50%", background: "rgba(37,99,235,.45)", zIndex: "2", animation: "__record_ring 450ms ease-out forwards" });
    document.getElementById("__record")!.append(ring);
    setTimeout(() => ring.remove(), 500);
  }, cx, cy);
}

/** After a click: time for the change to land on screen. */
export const settle = () => (paced ? pause(timing.settle) : Promise.resolve());

/** A page held on screen before the next step, for one of `read`'s times; nothing at full speed. */
export const linger = (ms: number) => (paced ? pause(ms) : Promise.resolve());

/** A chapter card with a title and a line, over a blurred page, in record mode only. */
export async function chapter(browser: Browser, title: string, line: string): Promise<void> {
  if (mode !== "record") return;
  await raise(browser);
  await browser.execute((title: string, line: string, shown: number) => {
    const card = document.createElement("div");
    const t = document.createElement("div");
    t.textContent = title;
    t.style.font = "600 28px -apple-system, system-ui";
    const l = document.createElement("div");
    l.textContent = line;
    Object.assign(l.style, { font: "400 16px -apple-system, system-ui", opacity: "0.85", marginTop: "8px" });
    card.append(t, l);
    Object.assign(card.style, { position: "absolute", inset: "0", display: "grid", placeContent: "center", textAlign: "center", color: "#fff", background: "rgba(20,24,40,.55)", backdropFilter: "blur(6px)", zIndex: "1", opacity: "0", transition: "opacity 300ms" });
    document.getElementById("__record")!.append(card);
    requestAnimationFrame(() => (card.style.opacity = "1"));
    setTimeout(() => {
      card.style.opacity = "0";
      setTimeout(() => card.remove(), 350);
    }, shown);
  }, title, line, timing.chapter - 500);
  await pause(timing.chapter);
}

/**
 * Marks where one of the story's scenes starts (showcase/stories/<flow>/story.json, which holds its caption). In
 * record mode the first one shows the story's title card instead.
 */
export async function scene(browser: Browser, id: string): Promise<void> {
  if (!paced) return;
  const story = readStory(process.env.RECORD_STORY!);
  const index = story.scenes.findIndex((s) => s.id === id);
  if (index < 0) throw new Error(`the story has no scene "${id}": ${story.scenes.map((s) => s.id).join(", ")}`);
  if (mode === "record") {
    if (index === 0) await chapter(browser, story.title, story.summary);
    return;
  }
  // What the scene opens on is on screen before its caption.
  await pause(timing.settle);
  cue({ scene: id });
  await pause(timing.scene);
}

/** Marks a moment to keep as a screenshot: a capture pulls it from the film. */
export async function shot(name: string): Promise<void> {
  if (!paced || mode === "record") return;
  await pause(timing.settle);
  cue({ shot: name });
}

/**
 * Stages the window and starts the recorder on the app's process; the returned stop holds the last state a moment,
 * then stops it, and in capture mode writes down the cues. A preview holds the same first and last moments, with no
 * recorder.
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
  if (mode === "record") await injectOverlay(browser);
  const page = await browser.execute(() => ({ width: innerWidth, height: innerHeight }));
  const out = join(process.env.RECORD_OUT!, `${process.env.RECORD_NAME}.mov`);
  const recorder: ChildProcess = spawn(process.env.RECORDER!, ["record", String(appPid), out], { stdio: ["ignore", "ignore", "pipe"] });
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
    if (mode !== "capture") return;
    const raw: RawCues = { start: firstFrame(), end, page, cues };
    writeFileSync(join(process.env.RECORD_OUT!, `${process.env.RECORD_NAME}.raw.json`), JSON.stringify(raw));
  };
}
