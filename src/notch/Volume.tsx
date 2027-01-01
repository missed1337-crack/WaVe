import { useTranslation } from "@/i18n";
import { Icon } from "@/ui/icons/Icon";
import type { IconName } from "@/ui/icons";
import { useDrag } from "./lib/drag";
import type { Volume } from "./lib/volume";

const glyph = (level: number): IconName => (level === 0 ? "volume-mute" : level < 40 ? "volume-low" : "volume-high");
const at = (level: number) => ({ transform: `translateX(${level - 100}%)` });

/** The whole tile is the slider; its icon turns the sound off and back to where it was. */
export function VolumeTile({ volume, onHold }: { volume: Volume; onHold: (holding: boolean) => void }) {
  const { t } = useTranslation();
  const { level } = volume;
  const hold = (held: boolean) => {
    volume.hold(held);
    onHold(held);
  };
  const drag = useDrag({
    onDrag: (share) => {
      hold(true);
      volume.set(share * 100);
    },
    onEnd: () => hold(false),
  });
  return (
    <div className="volume" data-control="">
      <div
        className="volume-track"
        role="slider"
        aria-label={t("ui.volume.title")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={level}
        aria-valuetext={`${level}%`}
        {...drag}
      >
        <span className="volume-fill" style={at(level)} />
        <span className="volume-number">{level}%</span>
      </div>
      <button type="button" className="volume-mute" aria-label={t(level === 0 ? "ui.volume.unmute" : "ui.volume.mute")} onClick={volume.toggleMute}>
        <Icon name={glyph(level)} size={20} />
      </button>
    </div>
  );
}

/** What the wheel has just set, in place of the song on the small island. */
export function VolumeReadout({ level }: { level: number }) {
  return (
    <span className="readout" aria-hidden="true">
      <Icon name={glyph(level)} size={18} />
      <span className="readout-rail">
        <span style={at(level)} />
      </span>
      <b>{level}%</b>
    </span>
  );
}
