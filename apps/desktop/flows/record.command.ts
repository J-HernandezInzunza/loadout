// npm run record [-- <story> ...]: films the showcase's stories, each in light and dark, into showcase/recorded/<story>/:
// a film, the window's outline and a cue sheet per theme, the story's screenshots, and a manifest saying what was
// filmed and when. Nothing is drawn on the app: the showcase site adds the captions and pointer from the cue sheet.
// The screenshots are frames of the film, so both show the same moment.
import { execFileSync } from "node:child_process";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cueSheet, type CueSheet, type RawCues } from "./cues.ts";
import { discard, film, filmSize, prepare } from "./film.ts";
import { repo } from "./profile.ts";
import { askedStories, readShowcase } from "./story.ts";

const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" });
// The recorder only gets frames when the window changes, so the last state is held until the take's end.
const steady = "fps=30,tpad=stop=-1:stop_mode=clone";

function develop(mov: string, sheet: CueSheet, mp4: string): void {
  // H.264 needs even sides; a pixel of the frame's edge is under the outline's mask.
  const filters = `${steady},crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0,format=yuv420p`;
  const h264 = ["-c:v", "libx264", "-preset", "slow", "-crf", "12", "-movflags", "+faststart"];
  ffmpeg("-i", mov, "-vf", filters, "-t", String(sheet.duration), ...h264, mp4);
}

function takeShot(mov: string, outline: string, t: number, png: string): void {
  const graph = [
    `[0:v]${steady},trim=start=${t},scale=in_color_matrix=bt709,format=rgba[v]`,
    `[1:v]alphaextract[mask]`,
    `[v][mask]alphamerge[out]`,
  ].join(";");
  ffmpeg("-i", mov, "-i", outline, "-filter_complex", graph, "-map", "[out]", "-frames:v", "1", png);
}

const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
const { version } = JSON.parse(readFileSync(join(repo, "apps/desktop/package.json"), "utf8")) as { version: string };
const writeJson = (path: string, value: object) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

const { contract, themes, make } = readShowcase();
const stories = askedStories("record");
prepare();
for (const story of stories) {
  const finished = join(repo, "showcase/recorded", story);
  const folder = `${finished}.new`;
  const manifest = {
    contract,
    version,
    commit: git("rev-parse", "HEAD"),
    uncommitted: git("status", "--porcelain") !== "",
    recorded: new Date().toISOString(),
  };
  // Filmed beside the last recording, which it replaces once all of it is there. One that stops partway replaces nothing.
  rmSync(folder, { recursive: true, force: true });
  for (const theme of themes) {
    const take = film(story, theme, folder);
    const sheet = cueSheet(JSON.parse(readFileSync(take.cues, "utf8")) as RawCues, filmSize(take.mov));
    develop(take.mov, sheet, join(folder, `${theme}.mp4`));
    if (make.shots) {
      for (const cue of sheet.cues) if ("shot" in cue) takeShot(take.mov, take.outline, cue.t, join(folder, `${cue.shot}-${theme}.png`));
    }
    writeJson(join(folder, `${theme}.cues.json`), sheet);
    discard(take);
  }
  writeJson(join(folder, "manifest.json"), manifest);
  rmSync(finished, { recursive: true, force: true });
  renameSync(folder, finished);
}
console.log(`\nRecorded ${stories.join(", ")} to showcase/recorded/. Next, in tools-showcase: npm run showcase -- loadout ${stories.join(" ")}`);
