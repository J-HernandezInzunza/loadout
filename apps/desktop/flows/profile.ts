// Debug profiles (M16.09, M16.10): a folder whose `home/` the app runs with as HOME. The app's `.claude`, app
// data and fs scope all follow HOME (S17). Its tokens don't go to the Keychain: macOS 26 won't give a moved HOME
// a keychain that is both its default and unlockable, so a debug build keeps them in the profile's owner-only
// `secrets.json` instead, which LOADOUT_PROFILE_SECRETS names (src-tauri/src/secrets.rs). Run as a script
// (npm run app:profile -- <dir>), it builds the debug app, makes and seeds the profile when new, and opens it.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createNodeHost } from "@loadout/host-node";
import { seedDemo } from "@loadout/sandbox";

export const repo = fileURLToPath(new URL("../../..", import.meta.url));
export const debugApp = join(repo, "apps/desktop/src-tauri/target/debug/loadout");
const identifier = (JSON.parse(readFileSync(join(repo, "apps/desktop/src-tauri/tauri.conf.json"), "utf8")) as { identifier: string }).identifier;

export function profileLayout(dir: string) {
  const root = resolve(dir);
  const home = join(root, "home");
  // Beside home, not in it, so nothing the app or a skill does in its HOME comes across it.
  return { root, home, secrets: join(root, "secrets.json") };
}

/** Makes the profile's home; a profile already made is left as it is. */
export function initProfile(dir: string): ReturnType<typeof profileLayout> {
  const p = profileLayout(dir);
  mkdirSync(p.home, { recursive: true });
  return p;
}

/** Stores a secret where the app on this profile reads it, as its secret_set would. */
export function setProfileSecret(dir: string, key: string, value: string): void {
  const { secrets } = profileLayout(dir);
  const stored = existsSync(secrets) ? (JSON.parse(readFileSync(secrets, "utf8")) as Record<string, string>) : {};
  writeFileSync(secrets, JSON.stringify({ ...stored, [key]: value }, null, 2), { mode: 0o600 });
  // mode applies only when the file is created.
  chmodSync(secrets, 0o600);
}

/**
 * Fills a new profile with the demo machine (M16.10), through the core over the profile's home and app data
 * as the app finds them. Git runs with the real user's credentials, which the seed's push to the demo repo
 * needs; the profile's home gets its own git identity, for the commits the app makes there.
 */
export async function seedProfile(dir: string): Promise<void> {
  const p = profileLayout(dir);
  writeFileSync(join(p.home, ".gitconfig"), "[user]\n\tname = Loadout Demo\n\temail = demo@loadout.invalid\n");
  await seedDemo(profileHost(dir));
}

/**
 * The environment the app starts with: what launchd gives a Finder launch, with the profile's HOME. Nothing
 * else from the calling shell, so a variable such as CLAUDE_CONFIG_DIR can't point the app back at the real
 * user's files; the app repairs PATH from the profile's login shell, as it does when launched from Finder.
 */
export function profileEnv(dir: string, from: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const p = profileLayout(dir);
  const kept = ["USER", "LOGNAME", "SHELL", "TMPDIR", "LANG", "__CF_USER_TEXT_ENCODING"].flatMap((k) => (from[k] ? [[k, from[k]]] : []));
  return { ...Object.fromEntries(kept), HOME: p.home, PATH: "/usr/bin:/bin:/usr/sbin:/sbin", LOADOUT_PROFILE_SECRETS: p.secrets };
}

/** Starts the built debug app on the profile; flows stop it themselves. */
export function startApp(dir: string, stdio: "inherit" | "ignore" = "inherit"): ChildProcess {
  const p = profileLayout(dir);
  if (!existsSync(p.home)) throw new Error(`${p.root} is not a profile yet: npm run app:profile -- <dir> makes one`);
  if (!existsSync(debugApp)) throw new Error(`no debug build at ${debugApp}: npm run app:build:debug`);
  // The app caches what the login shell reported; probing afresh keeps that the profile's own.
  rmSync(join(p.home, "Library/Application Support", identifier, "shell-env.json"), { force: true });
  return spawn(debugApp, [], { env: profileEnv(dir), stdio });
}

/** The core over the profile's home and app data, as the app finds them. */
export function profileHost(dir: string) {
  const { home } = profileLayout(dir);
  return createNodeHost({ home, appData: join(home, "Library/Application Support", identifier) });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  if (!arg) {
    console.error("usage: npm run app:profile -- <dir>   (builds the debug app, makes and seeds <dir> when new, opens it)");
    process.exit(1);
  }
  // npm runs scripts from the repo root; a relative folder means the one the command was typed in.
  const dir = resolve(process.env.INIT_CWD ?? ".", arg);
  // The same debug build flows use, its WebDriver server included (M16.11).
  execFileSync("npm", ["run", "app:build:debug"], { cwd: repo, stdio: "inherit" });
  const p = profileLayout(dir);
  if (!existsSync(p.home)) {
    const made = !existsSync(dir);
    initProfile(dir);
    try {
      await seedProfile(dir);
    } catch (e) {
      // Half-seeded, the next run would take it for a profile: remove what this run made, the folder itself
      // when this run made that too.
      rmSync(made ? dir : p.home, { recursive: true, force: true });
      rmSync(p.secrets, { force: true });
      throw e;
    }
    console.log(`seeded ${p.root}`);
  }
  startApp(dir).on("exit", (code) => process.exit(code ?? 0));
}
