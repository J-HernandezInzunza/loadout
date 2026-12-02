import { describe, expect, it } from "vitest";
import { commitUrl, heldAt, refPhrase, versionLine } from "./version.ts";

const sha = "fe3b143d813e0d9f0b22531e4e4c5f239745d643";
const held = { kind: "commit" as const, sha };
const main = { kind: "branch" as const, name: "main" };

describe("version wording", () => {
  it("chips only a held source, and never says pinned", () => {
    expect([heldAt(held), heldAt(main), heldAt(null)]).toEqual(["held at fe3b143", null, null]);
    expect([refPhrase(held), refPhrase(main)]).toEqual(["held at commit fe3b143", "follows main"]);
  });

  it("names a branch's move between commits, where its copy is, or just the branch", () => {
    expect(versionLine(main, "3c4d5e6aaaa", "7a8b9c0bbbb")).toBe("follows main · 3c4d5e6 → 7a8b9c0");
    expect(versionLine(main, "1a2b3c4dddd", "1a2b3c4dddd")).toBe("follows main, at 1a2b3c4");
    expect(versionLine(main, null, "7a8b9c0bbbb")).toBe("follows main, at 7a8b9c0");
    expect(versionLine(main, "1a2b3c4dddd", null)).toBe("follows main, at 1a2b3c4");
    expect(versionLine(main, null, null)).toBe("follows main");
  });

  it("names only the commit for a held source, and nothing for a local one", () => {
    expect(versionLine(held, null, sha)).toBe("held at commit fe3b143");
    expect(versionLine(null, null, null)).toBeNull();
  });

  it("links a commit on its host", () => {
    expect(commitUrl({ kind: "github", org: "o", repo: "r" }, sha)).toBe(`https://github.com/o/r/commit/${sha}`);
    expect(commitUrl({ kind: "bitbucket", org: "o", repo: "r" }, sha)).toBe(`https://bitbucket.org/o/r/commits/${sha}`);
  });
});
