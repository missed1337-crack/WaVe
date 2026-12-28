import { useEffect } from "react";
import waveLogo from "@/wave.png";
import { FRAME_SIZES } from "./iconFrames";

const ICON_SIZE = 512;

export async function iconPng(src: string, size = ICON_SIZE): Promise<string> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return "";
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, size, size);
  return canvas.toDataURL("image/png");
}

// Drawing blocks the main thread, so it waits until after the first paint
function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback !== "function") {
    run();
    return () => undefined;
  }
  const handle = requestIdleCallback(run, { timeout: 3000 });
  return () => cancelIdleCallback(handle);
}

export function useAppIconSync(): void {
  useEffect(() => {
    let live = true;
    const cancel = whenIdle(() => {
      Promise.all([iconPng(waveLogo), ...FRAME_SIZES.map((size) => iconPng(waveLogo, size))])
        .then(([png, ...frames]) => {
          if (!live || !png || frames.includes("")) return;
          void window.nuvoShell?.applyIcon(png, { stock: true, frames }).catch(() => undefined);
          let favicon = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
          if (!favicon) {
            favicon = document.createElement("link");
            favicon.rel = "icon";
            document.head.appendChild(favicon);
          }
          favicon.href = png;
        })
        .catch(() => undefined);
    });
    return () => {
      live = false;
      cancel();
    };
  }, []);
}
