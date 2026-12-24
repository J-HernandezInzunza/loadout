// showcase/capture [story ...] --out <folder>: films each showcase story once per theme, clean, and writes what the
// showcase polishes: a film, the window's outline, a cue sheet and the shots of each take, and a manifest saying
// which version of the app they show. The shots are frames of the film, so both show the same moment.
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { cueSheet, type CueSheet, type RawCues } from "./cues.ts";
import { discard, film, filmSize, prepare, repo } from "./film.ts";
import { readShowcase } from "./story.ts";

const showcase = readShowcase();
const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: "string" } } });
const unknown = positionals.filter((id) => !showcase.stories.includes(id));
if (!values.out || unknown.length) {
  console.error(`usage: showcase/capture [story ...] --out <folder>   (stories: ${showcase.stories.join(", ")})`);
  process.exit(1);
}
const out = resolve(values.out);
const stories = positionals.length ? positionals : showcase.stories;

const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" });
// The recorder only gets frames when the window changes, so the last state is held until the take's end.
const steady = "fps=30,tpad=stop=-1:stop_mode=clone";

function develop(mov: string, sheet: CueSheet, mp4: string): void {
  // H.264 needs even sides; a pixel of the frame's edge is under the outline's mask.
  ffmpeg("-i", mov, "-vf", `${steady},crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0,format=yuv420p`, "-t", String(sheet.duration), "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-movflags", "+faststart", mp4);
}

function takeShot(mov: string, outline: string, t: number, png: string): void {
  const graph = `[0:v]${steady},trim=start=${t},scale=in_color_matrix=bt709,format=rgba[v];[1:v]alphaextract[mask];[v][mask]alphamerge[out]`;
  ffmpeg("-i", mov, "-i", outline, "-filter_complex", graph, "-map", "[out]", "-frames:v", "1", png);
}

const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
const { version } = JSON.parse(readFileSync(join(repo, "apps/desktop/package.json"), "utf8")) as { version: string };
const released = git("tag", "--points-at", "HEAD").split("\n").includes(`v${version}`) && git("status", "--porcelain") === "";

// It says a capture finished, so the last one's can't stay while this one runs.
rmSync(join(out, "manifest.json"), { force: true });
prepare();
for (const story of stories) {
  for (const theme of showcase.themes) {
    const name = `${story}-${theme}`;
    const take = film(story, out, name, { RECORD: "capture", RECORD_THEME: theme });
    const sheet = cueSheet(JSON.parse(readFileSync(take.cues, "utf8")) as RawCues, filmSize(take.mov));
    develop(take.mov, sheet, join(out, `${name}.mp4`));
    ffmpeg("-i", take.outline, join(out, `${name}.outline.png`));
    if (showcase.make.shots) {
      for (const cue of sheet.cues) if ("shot" in cue) takeShot(take.mov, take.outline, cue.t, join(out, `${cue.shot}-${theme}.png`));
    }
    writeFileSync(join(out, `${name}.cues.json`), `${JSON.stringify(sheet, null, 2)}\n`);
    discard(take);
  }
}
const manifest = { contract: showcase.contract, tool: showcase.tool, version, commit: git("rev-parse", "HEAD"), released, stories };
writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`\nCaptured ${stories.join(", ")} in ${showcase.themes.join(" and ")} to ${out}`);
