import type { LyricLine } from "./lib/playback";

const LONG_LINE = 46;

/** The line being sung, large and whole, between the one before it and the one after. */
export function LyricsPage({ lines, index }: { lines: LyricLine[]; index: number }) {
  const text = (at: number) => lines[at]?.text.trim() ?? "";
  const now = text(index);
  return (
    <div className="lyrics" key={index}>
      <p className="lyrics-line" data-part="before">
        {text(index - 1)}
      </p>
      <p className="lyrics-line" data-part="now" data-long={now.length > LONG_LINE || undefined}>
        {now || (
          <span className="lyrics-rest" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </p>
      <p className="lyrics-line" data-part="after">
        {text(index + 1)}
      </p>
    </div>
  );
}
