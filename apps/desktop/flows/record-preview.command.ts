// npm run record:preview [-- <story> ...]: plays the showcase's stories live, in light, at the pace a capture films them.
// It films and saves nothing, and rebuilds only when the app's own code changed, so it's the quick way to see a change to
// a flow or to timing.ts. The captions and the pointer aren't there: the showcase draws them over the film.
import { buildIfStale } from "./debug-build.ts";
import { play } from "./film.ts";
import { readShowcase } from "./story.ts";

const { stories } = readShowcase();
const asked = process.argv.slice(2);
if (asked.some((id) => !stories.includes(id))) {
  console.error(`usage: npm run record:preview [-- <story> ...]   (stories: ${stories.join(", ")})`);
  process.exit(1);
}
buildIfStale();
for (const story of asked.length ? asked : stories) {
  console.log(`\nPlaying ${story}. Leave Loadout's window in front, and watch.\n`);
  const status = play(story, "preview", { RECORD_THEME: "light" });
  if (status !== 0) process.exit(status);
}
