// What the commands that play a flow at a pace to watch share: the recorder, the debug app, and playing a flow while the recorder films it.
// The files, in the order they come into play:
//
//   record.command.ts           `npm run record`: one finished video of a flow, with a cursor, title cards and a wallpaper
//   capture.command.ts          `showcase/capture`: the showcase's stories, clean, for the site to polish
//   record-preview.command.ts   `npm run record:preview`: the same stories, live and not filmed, to try a change quickly
//   film.ts                     this one: runs a flow under Vitest, in a process of its own, with the recorder ready
//   on-camera.ts                in that process: what the flow does on camera, at the pace timing.ts sets
//   recorder/                   the Swift program that films the window
//   cues.ts, story.ts           a capture's cue sheet, and the showcase's words
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Mode } from "./on-camera.ts";

export const repo = fileURLToPath(new URL("../../..", import.meta.url));
/** The window in points, as the app is configured to open it. */
export const appWindow = (JSON.parse(readFileSync(join(repo, "apps/desktop/src-tauri/tauri.conf.json"), "utf8")) as { app: { windows: { width: number; height: number }[] } }).app.windows[0]!;
const flows = fileURLToPath(new URL(".", import.meta.url));
const recorder = join(repo, "apps/desktop/demo/.bin/recorder");
const recorderSource = join(flows, "recorder/recorder.swift");

export const flowNames = () => readdirSync(flows).filter((f) => f.endsWith(".flow.ts")).map((f) => f.replace(".flow.ts", ""));

function need(program: string, hint: string): void {
  if (spawnSync("which", [program]).status !== 0) throw new Error(`${program} is needed: ${hint}`);
}

/** Compiled on demand, and again when its source changes. */
function buildRecorder(): void {
  if (existsSync(recorder) && statSync(recorder).mtimeMs > statSync(recorderSource).mtimeMs) return;
  need("swiftc", "xcode-select --install (the Command Line Tools)");
  mkdirSync(join(recorder, ".."), { recursive: true });
  const built = spawnSync("swiftc", ["-O", "-parse-as-library", recorderSource, "-o", recorder], { encoding: "utf8" });
  if (built.status !== 0) {
    throw new Error(`the recorder didn't compile, so Swift can't build against the macOS SDK here (reinstalling the Command Line Tools fixes a broken one, S17):\n${built.stderr}`);
  }
}

/** Builds what filming needs, and says how to leave the screen alone while it runs. */
export function prepare(): void {
  need("ffmpeg", "brew install ffmpeg");
  buildRecorder();
  execFileSync("npm", ["run", "app:build:debug"], { cwd: repo, stdio: "inherit" });
  console.log("\nRecording: turn on Do Not Disturb, since anything drawn over the window is filmed, and leave the mouse alone. It goes to the menu bar while a flow plays, and comes back after.\n");
}

export interface Take {
  /** the ProRes film, whose frames come only when the window changes */
  mov: string;
  /** a still of the window alone, whose transparency is its outline */
  outline: string;
  /** a capture's cues, as the flow noted them */
  cues: string;
}

/** Plays one flow while the recorder films it, as `<out>/<name>.*`; exits when the flow fails. */
export function film(flow: string, out: string, name: string, mode: Mode, env: Record<string, string> = {}): Take {
  const take = { mov: join(out, `${name}.mov`), outline: join(out, `${name}.outline.png`), cues: join(out, `${name}.raw.json`) };
  mkdirSync(out, { recursive: true });
  discard(...Object.values(take));
  // Out of the way before the app opens, since the app highlights whatever is under the mouse.
  const mouse = execFileSync(recorder, ["mouse"], { encoding: "utf8" }).trim().split(" ");
  const status = play(flow, mode, { ...env, RECORD_OUT: out, RECORD_NAME: name, RECORDER: recorder });
  execFileSync(recorder, ["mouse", ...mouse]);
  if (status !== 0) process.exit(status);
  return take;
}

/** Runs one flow under Vitest in this mode, and gives its exit status. */
export function play(flow: string, mode: Mode, env: Record<string, string>): number {
  const run = spawnSync("npx", ["vitest", "run", "--config", join(flows, "vitest.config.ts"), `${flow}.flow.ts`], {
    cwd: repo,
    stdio: "inherit",
    env: { ...process.env, ...env, FLOW_MODE: mode, RECORD_STORY: flow },
  });
  return run.status ?? 1;
}

export function discard(...files: string[]): void {
  for (const file of files) rmSync(file, { force: true });
}

export function filmSize(mov: string): { width: number; height: number } {
  const probed = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", mov], { encoding: "utf8" });
  const [width, height] = probed.trim().split(",").map(Number) as [number, number];
  return { width, height };
}
