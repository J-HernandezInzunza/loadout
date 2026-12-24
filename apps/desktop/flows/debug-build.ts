// The debug app that flows drive, rebuilt only when it has to be, so `npm run record:preview` starts quickly without
// ever playing an old app.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { debugApp, repo } from "./profile.ts";

/** What the app is built from. A folder here counts whole, but for its tests and what the build itself writes. */
const sources = [
  "apps/desktop/src",
  "apps/desktop/src-tauri",
  "apps/desktop/index.html",
  "apps/desktop/package.json",
  "apps/desktop/vite.config.ts",
  "apps/desktop/.env.local",
  "packages/core/src",
  "packages/core/package.json",
  "package-lock.json",
].map((path) => join(repo, path));
const ignored = /^(target|gen|\.DS_Store)$|\.test\.ts$/;

/** When the newest thing under these paths changed. A folder's own time counts too, since a deleted file shows only there. */
export function lastChange(paths: string[]): number {
  const times = paths.filter((path) => existsSync(path)).map((path) => {
    const stat = statSync(path);
    if (!stat.isDirectory()) return stat.mtimeMs;
    return Math.max(stat.mtimeMs, lastChange(readdirSync(path).filter((name) => !ignored.test(name)).map((name) => join(path, name))));
  });
  return Math.max(0, ...times);
}

/** Why the app has to be built before a flow can use it, or nothing when it doesn't. */
export function staleness(app: string, paths: string[]): string | undefined {
  if (!existsSync(app)) return "there's no debug build yet";
  // `npm run app:dev` builds to the same place, without the server flows drive the app through.
  if (!readFileSync(app).includes("wdio-webdriver")) return "the last build can't be driven by a flow";
  if (lastChange(paths) > statSync(app).mtimeMs) return "the app's code changed since the last build";
  return undefined;
}

export function buildIfStale(): void {
  const why = staleness(debugApp, sources);
  if (!why) return;
  console.log(`\nBuilding the debug app first, since ${why}.\n`);
  const began = new Date();
  execFileSync("npm", ["run", "app:build:debug"], { cwd: repo, stdio: "inherit" });
  // Cargo leaves the app as it was when a change made no difference to it, and it would look out of date every time.
  if (statSync(debugApp).mtime < began) utimesSync(debugApp, began, began);
}
