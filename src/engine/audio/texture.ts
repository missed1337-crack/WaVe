import url from "./texture.worklet.ts?worker&url";

export type Texture = "crusher" | "vinyl";
let current = { crusher: false, vinyl: false, bits: 8, hold: 4, mix: 100, wear: 50 };
const listeners = new Set<() => void>();
export const textures = () => current;
export function observeTextures(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function toggleTexture(key: Texture) {
  current = { ...current, [key]: !current[key] };
  listeners.forEach(fn => fn());
}
export function adjustTexture(key: "bits" | "hold" | "mix" | "wear", value: number) {
  const [min,max] = key === "bits" ? [2,16] : key === "hold" ? [1,24] : [0,100];
  if (!Number.isFinite(value)) return;
  current = { ...current, [key]: Math.max(min, Math.min(max, Math.round(value))) };
  listeners.forEach(fn => fn());
}

const loaded = new WeakMap<AudioContext, Promise<void>>();
export function connectTextures(ctx: AudioContext, input: AudioNode, output: AudioNode) {
  const clean = ctx.createGain(), wet = ctx.createGain();
  wet.gain.value = 0;
  input.connect(clean).connect(output);
  wet.connect(output);
  let node: AudioWorkletNode | null = null;
  let disposed = false, loading = false;
  async function setup() {
    loading = true;
    try {
      if (!loaded.has(ctx)) loaded.set(ctx, ctx.audioWorklet.addModule(url));
      await loaded.get(ctx);
      if (disposed) return;
      node = new AudioWorkletNode(ctx, "wave-texture", { outputChannelCount: [2] });
      input.connect(node).connect(wet);
      update();
    } catch (error) {
      loaded.delete(ctx);
      console.warn("WaVe audio effect unavailable", error);
    } finally { loading = false; }
  }
  function update() {
    const active = current.crusher || current.vinyl;
    if (!node) {
      if (active && !loading) void setup();
      return;
    }
    node.port.postMessage(current);
    clean.gain.setTargetAtTime(active ? 0 : 1, ctx.currentTime, .008);
    wet.gain.setTargetAtTime(active ? 1 : 0, ctx.currentTime, .008);
  }
  update();
  const stop = observeTextures(update);
  return () => {
    disposed = true;
    stop();
    node?.port.close();
    node?.disconnect();
    wet.disconnect();
    clean.disconnect();
  };
}
