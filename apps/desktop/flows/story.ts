// The showcase contract's files (showcase/): which assets this app makes, and each story's words. How a story plays
// is its flow, named after it: showcase/stories/install/ is played by install.flow.ts.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Theme = "light" | "dark";

export interface Showcase {
  contract: 1;
  tool: string;
  make: { shots: boolean; demos: boolean; gifs: boolean };
  /** whether the site zooms toward each click */
  zoom: boolean;
  themes: Theme[];
  stories: string[];
}

export interface Scene {
  id: string;
  caption: string;
  shot?: { name: string; alt: string };
}

export interface Story {
  title: string;
  summary: string;
  scenes: Scene[];
}

const read = (path: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../showcase/${path}`, import.meta.url)), "utf8"));

export const readShowcase = () => read("showcase.json") as Showcase;
export const readStory = (id: string) => read(`stories/${id}/story.json`) as Story;
