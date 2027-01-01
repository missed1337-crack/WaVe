import type { Template } from "../ports/visual";

// The part of a phone's screen above the player's title and buttons, as shares of its height
const TOP = 0.09;
const SPAN = 0.54;

/** A tall scene with its centre and lyrics moved up, clear of the player's controls. */
export function abovePlayer(template: Template): Template {
  const { focus, scale, lyricBox } = template.layouts.tall;
  const [x, y, width, height] = lyricBox;
  return {
    ...template,
    layouts: {
      ...template.layouts,
      // the centre counts from the bottom edge, the lyrics from the top one
      tall: { focus: [focus[0], 1 - (TOP + (1 - focus[1]) * SPAN)], scale: scale * 0.92, lyricBox: [x, TOP + y * SPAN, width, height * SPAN] },
    },
  };
}

// The part of a computer's scene above the name of the song
const WIDE_SPAN = 0.74;

/** A wide scene with its centre and lyrics moved up, clear of the name in its lower corner. */
export function aboveName(template: Template): Template {
  const { focus, scale, lyricBox } = template.layouts.wide;
  const [x, y, width, height] = lyricBox;
  return {
    ...template,
    layouts: {
      ...template.layouts,
      wide: { focus: [focus[0], 1 - (1 - focus[1]) * WIDE_SPAN], scale: scale * 0.9, lyricBox: [x, y * WIDE_SPAN, width, height * WIDE_SPAN] },
    },
  };
}
