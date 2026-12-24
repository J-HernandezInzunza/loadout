// npm run record:preview [-- <story> ...]: plays the showcase's stories live, in light, exactly as `npm run record` films
// them, and saves nothing. It rebuilds only when the app's own code changed, so it's the quick way to see a change to a
// flow or to timing.ts. The captions and the pointer aren't there: the showcase site draws them over the film.
import { buildIfStale } from "./debug-build.ts";
import { play } from "./film.ts";
import { askedStories } from "./story.ts";

const stories = askedStories("record:preview");
buildIfStale();
for (const story of stories) {
  console.log(`\nPlaying ${story}. Leave Loadout's window in front, and watch.\n`);
  const status = play(story, "preview", { RECORD_THEME: "light" });
  if (status !== 0) process.exit(status);
}
