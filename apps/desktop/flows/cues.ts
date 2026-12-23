// A take's cue sheet: when each scene starts, where the pointer goes and clicks, and when each shot is taken, so the showcase
// can add captions, zooms and a pointer later without them being filmed.

interface Place {
  x: number;
  y: number;
}

/** `point` is where the pointer goes without clicking. */
export type CueKind = { scene: string } | { shot: string } | { click: Place } | { point: Place };

/** As a flow notes them: wall-clock times, and places in the page's own pixels. */
export interface RawCues {
  /** when the recorder's first frame was drawn */
  start: number;
  end: number;
  /** the page's size, without the title bar */
  page: { width: number; height: number };
  cues: (CueKind & { at: number })[];
}

/** As the showcase reads them: seconds into the take, and places as fractions of the filmed window. */
export interface CueSheet {
  size: { width: number; height: number };
  /** the film's pixels per point */
  scale: number;
  duration: number;
  cues: (CueKind & { t: number })[];
}

const round = (n: number, places: number) => Number(n.toFixed(places));

export function cueSheet(raw: RawCues, film: { width: number; height: number }): CueSheet {
  const scale = film.width / raw.page.width;
  // The film has the title bar and the page doesn't, so a place sits lower in the film by its height.
  const titleBar = film.height / scale - raw.page.height;
  const place = ({ x, y }: Place): Place => ({ x: round(x / raw.page.width, 4), y: round((y + titleBar) / (raw.page.height + titleBar), 4) });
  const seconds = (at: number) => round((at - raw.start) / 1000, 3);
  return {
    size: film,
    scale: round(scale, 3),
    duration: seconds(raw.end),
    cues: raw.cues.map(({ at, ...cue }) => {
      const t = seconds(at);
      if ("click" in cue) return { t, click: place(cue.click) };
      if ("point" in cue) return { t, point: place(cue.point) };
      return { t, ...cue };
    }),
  };
}
