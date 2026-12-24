/**
 * Every pace a filmed flow keeps, in ms: retune here and film it again. A click's own beats are short; how long a page
 * stays on screen is a `linger` the flow asks for, so each pause in a film is one chosen for it. The showcase draws the
 * pointer and captions over a capture later, at its own pace (showcase/film/timing.ts in tools-showcase).
 */
export const timing = {
  /** the first frame held before the flow's first step */
  lead: 400,
  /** a capture's scene opening, for its caption to be read before anything moves */
  scene: 1200,
  /** an element at rest in view before the cursor sets off */
  scroll: 450,
  /** the cursor travelling to what it clicks. In a capture, it's the time the site's pointer has to get there: 750 */
  glide: 750,
  /** after a click, for the change to land before the next step */
  settle: 300,
  /** `npm run record`'s chapter cards on screen, their fades included */
  chapter: 2300,
  /** the last state held before the film stops */
  tail: 1500,
};

/** How long a page stays on screen before the next step, for `linger`. */
export const read = {
  /** a quick look before moving on */
  peek: 500,
  /** a change worth seeing land */
  glance: 1000,
  /** a page that says what something is */
  page: 1250,
  /** a page to check before acting on it */
  review: 1500,
};
