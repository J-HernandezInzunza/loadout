import { createLibrary, type Host } from "@loadout/core";
import { createPinia } from "pinia";
import { createApp } from "vue";
// Before any component, so their scoped styles resolve against the tokens.
import "./assets/tokens.css";
import "./assets/app.css";
import App from "./App.vue";
import { createAuditLog } from "./host-tauri/audit.ts";
import { createTauriHost, tauriPaths } from "./host-tauri/index.ts";
import { auditLogKey, libraryKey, READABLE_MS, readableKey } from "./services.ts";
import { applyAppearance, storedAppearance } from "./theme.ts";

/** CLAUDE_CONFIG_DIR as the login-shell probe found it; Rust caches the probe in app data (src-tauri/src/path.rs). */
async function claudeConfigDir(host: Host): Promise<string | undefined> {
  try {
    const cached: unknown = JSON.parse(await host.fs.readText(`${host.paths.appData}/shell-env.json`));
    const dir = (cached as { claudeConfigDir?: unknown }).claudeConfigDir;
    return typeof dir === "string" ? dir : undefined;
  } catch {
    return undefined;
  }
}

// Here rather than in the toggle, which lives on one view and may not be the first shown.
void applyAppearance(storedAppearance());

const log = createAuditLog();
const host = createTauriHost(await tauriPaths(), log);
const configDir = await claudeConfigDir(host);
// A build without these reports that host's sign-in as unavailable.
const { LOADOUT_GITHUB_CLIENT_ID: githubClientId, LOADOUT_BITBUCKET_CLIENT_ID: bitbucketId, LOADOUT_BITBUCKET_CLIENT_SECRET: bitbucketSecret } = import.meta.env;
const library = createLibrary(host, {
  ...(configDir !== undefined && { claudeConfigDir: configDir }),
  ...(githubClientId && { githubClientId }),
  ...(bitbucketId && bitbucketSecret && { bitbucketClient: { id: bitbucketId, secret: bitbucketSecret } }),
});

createApp(App).use(createPinia()).provide(libraryKey, library).provide(auditLogKey, log).provide(readableKey, READABLE_MS).mount("#app");
