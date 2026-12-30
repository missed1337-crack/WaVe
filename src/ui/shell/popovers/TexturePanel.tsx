import { useSyncExternalStore } from "react";
import { useTranslation } from "../../ports/i18n";
import { textures, observeTextures, toggleTexture, adjustTexture } from "../../ports/sound";
import { Slider } from "../../components/Slider";
import { LabeledSwitch } from "./controls";
import styles from "./popovers.module.css";

export function TexturePanel({ effect }: { effect: "crusher" | "vinyl" }) {
  const { locale } = useTranslation();
  const ru = locale === "ru";
  const fx = useSyncExternalStore(observeTextures, textures);
  const on = fx[effect];
  const slider = (key: "bits" | "hold" | "mix" | "wear", text: string, min: number, max: number, value: string) => (
    <div className={styles.textureSlider}>
      <span>{text}</span><output>{value}</output>
      <Slider min={min} max={max} step={1} value={fx[key]} disabled={!on} label={text} hideValue format={() => value} onChange={next => adjustTexture(key, next)} />
    </div>
  );
  return <div className={styles.panel}>
    <LabeledSwitch label={ru ? "Включить эффект" : "Enable effect"} checked={on} onChange={() => toggleTexture(effect)} />
    {effect === "crusher" ? <>
      {slider("bits", ru ? "Разрядность" : "Bit depth", 2, 16, fx.bits + (ru ? " бит" : " bit"))}
      {slider("hold", ru ? "Удержание семпла" : "Sample hold", 1, 24, (ru ? "1 из " : "1 in ") + fx.hold)}
      {slider("mix", ru ? "Микс" : "Mix", 0, 100, fx.mix + "%")}
    </> : <>
      {slider("wear", ru ? "Износ" : "Wear", 0, 100, fx.wear + "%")}
      <small>{ru ? "Чем больше износ, тем мягче высокие частоты и заметнее треск пластинки." : "More wear softens the highs and brings out record crackle."}</small>
    </>}
  </div>;
}
