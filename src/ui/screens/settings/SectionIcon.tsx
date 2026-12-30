import type { CSSProperties, JSX } from "react";
import { Icon } from "../../icons/Icon";
import type { IconName } from "../../icons";
import type { SectionId } from "./sections";

const files = import.meta.glob<string>("./sectionGlyphs/*.svg", { query: "?raw", import: "default", eager: true });

const MARKS: Partial<Record<SectionId, IconName>> = {
  Wave: "radio",
  Import: "folder",
  Youtube: "youtube",
  Lastfm: "lastfm",
  Discord: "discord",
  About: "nuvo-mark",
};

/** The colour of a section's tile. */
const TONES: Record<SectionId, string> = {
  Language: "#2f7bff",
  Startup: "#19b56b",
  Updates: "#6b7488",
  Wave: "#ff3d5e",
  Import: "#ff8a1f",
  Playback: "#ff2d74",
  BetweenSongs: "#b04dff",
  Sound: "#ff5a36",
  Spatial: "#5a5cff",
  Lyrics: "#f0a400",
  Theme: "#8b45ff",
  Fonts: "#4d5b75",
  Background: "#12a5c9",
  Player: "#ef2f8f",
  Motion: "#00a88f",
  Notch: "#3b4050",
  Shortcuts: "#7a8296",
  Youtube: "#f0232f",
  Lastfm: "#d01f27",
  Listenbrainz: "#e0662a",
  Discord: "#5865f2",
  Privacy: "#2d6bf0",
  Storage: "#7c6cf5",
  Network: "#1d9bf0",
  Tools: "#8a6d4f",
  About: "#14161c",
};

const GLYPHS = new Map(
  Object.entries(files).map(([path, svg]) => [path.slice("./sectionGlyphs/".length, -".svg".length), { __html: svg.replace(/^<svg[^>]*>|<\/svg>\s*$/g, "") }]),
);

export function SectionIcon({ id }: { id: SectionId }): JSX.Element {
  const mark = MARKS[id];
  if (mark) return <Icon name={mark} size={18} />;
  return (
    <svg
      viewBox="0 0 24 24"
      width={18}
      height={18}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={id}
      focusable="false"
      // the markup is our own SVG files, bundled at build time
      dangerouslySetInnerHTML={GLYPHS.get(id)}
    />
  );
}

/** The same sign on its coloured tile. */
export function SectionTile({ id, className }: { id: SectionId; className: string }): JSX.Element {
  return (
    <span className={className} style={{ "--tone": TONES[id] } as CSSProperties}>
      <SectionIcon id={id} />
    </span>
  );
}

export function ClearGlyph(): JSX.Element {
  return <Icon name="clear-circle" size={14} />;
}
