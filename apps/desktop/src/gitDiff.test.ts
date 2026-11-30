import { describe, expect, it } from "vitest";
import { splitGitDiff } from "./gitDiff.ts";

describe("splitGitDiff", () => {
  it("splits per file, named by the new path, the old one for a deletion, and the header for a binary", () => {
    const edited = "diff --git a/skills/a/SKILL.md b/skills/a/SKILL.md\nindex 1..2 100644\n--- a/skills/a/SKILL.md\n+++ b/skills/a/SKILL.md\n@@ -1 +1 @@\n-a\n+b\n";
    const deleted = "diff --git a/skills/a/old.md b/skills/a/old.md\ndeleted file mode 100644\n--- a/skills/a/old.md\n+++ /dev/null\n@@ -1 +0,0 @@\n-old\n";
    const binary = "diff --git a/skills/a/logo.png b/skills/a/logo.png\nnew file mode 100644\nBinary files /dev/null and b/skills/a/logo.png differ\n";

    expect(splitGitDiff(edited + deleted + binary)).toEqual([
      { file: "skills/a/SKILL.md", diff: edited, hunks: true },
      { file: "skills/a/old.md", diff: deleted, hunks: true },
      { file: "skills/a/logo.png", diff: binary, hunks: false },
    ]);
    expect(splitGitDiff("")).toEqual([]);
  });
});
