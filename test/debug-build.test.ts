// `npm run record:preview` skips the build when it can, so it has to notice everything that would make it play an old app.
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { staleness } from "../apps/desktop/flows/debug-build.ts";

describe("staleness", () => {
  let dir: string;
  let app: string;
  let source: string;
  const at = (path: string, seconds: number) => utimesSync(path, seconds, seconds);
  const write = (path: string, seconds: number, text = "") => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    at(path, seconds);
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "debug-build-"));
    app = join(dir, "loadout");
    source = join(dir, "src");
    write(join(source, "components/EntryList.vue"), 100);
    at(join(source, "components"), 100);
    at(source, 100);
    write(app, 200, "…wdio-webdriver…");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("keeps a build newer than all the app's code", () => {
    expect(staleness(app, [source, join(dir, "missing.local")])).toBeUndefined();
  });

  it("builds when there's nothing built", () => {
    rmSync(app);
    expect(staleness(app, [source])).toBe("there's no debug build yet");
  });

  it("builds over an app that flows can't drive, as app:dev leaves", () => {
    write(app, 200, "a dev build");
    expect(staleness(app, [source])).toBe("the last build can't be driven by a flow");
  });

  it("builds when a file changed, however deep, or was deleted", () => {
    const changed = "the app's code changed since the last build";
    at(join(source, "components/EntryList.vue"), 300);
    expect(staleness(app, [source])).toBe(changed);
    rmSync(join(source, "components/EntryList.vue"));
    expect(staleness(app, [source])).toBe(changed);
  });

  it("ignores the app's tests and what the build writes", () => {
    for (const path of ["components/EntryList.test.ts", "target/debug/loadout", "gen/schemas/acl.json"]) write(join(source, path), 300);
    for (const folder of [source, join(source, "components")]) at(folder, 100);
    expect(staleness(app, [source])).toBeUndefined();
  });
});
