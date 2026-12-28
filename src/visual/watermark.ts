import { WAVE_MARK } from "@/data/look/waveMark";
import { fontFor } from "./type/raster";

const MARK_WIDTH = 1024;
const MARK_MIDDLE = 512;
const SIZE_SHARE = 0.038;
const BOTTOM_SHARE = 0.045;

export interface WatermarkPlace {
  centreX: number;
  bottom: number;
  size: number;
}

export function watermarkLayout(width: number, height: number): WatermarkPlace {
  const size = Math.round(Math.min(width, height) * SIZE_SHARE);
  return { centreX: width / 2, bottom: Math.round(height * (1 - BOTTOM_SHARE)), size };
}

type Ctx2d = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function drawWatermark(ctx: Ctx2d, width: number, height: number): void {
  const { centreX, bottom, size } = watermarkLayout(width, height);
  const title = "Made with WaVe";
  const markSize = size * 0.66;
  const gap = size * 0.24;
  const titleFont = fontFor({ family: "ui", weight: 700, italic: false, upper: false }, size * 0.46);
  ctx.save();
  ctx.font = titleFont;
  const titleWidth = ctx.measureText(title).width;
  const left = centreX - (markSize + gap + titleWidth) / 2;
  const middle = bottom - size / 2;

  const paintSign = () => {
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.save();
    ctx.translate(left, middle - markSize / 2);
    ctx.scale(markSize / MARK_WIDTH, markSize / MARK_WIDTH);
    ctx.translate(0, MARK_WIDTH / 2 - MARK_MIDDLE);
    ctx.fill(new Path2D(WAVE_MARK), "evenodd");
    ctx.restore();
    ctx.textBaseline = "middle";
    ctx.font = titleFont;
    ctx.fillText(title, left + markSize + gap, middle);
  };
  // a wide soft shadow for depth, then a tight one that outlines the letters on white
  ctx.shadowColor = "rgba(0, 0, 0, 0.32)";
  ctx.shadowBlur = size * 0.5;
  ctx.shadowOffsetY = size * 0.04;
  paintSign();
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = size * 0.1;
  ctx.shadowOffsetY = 0;
  paintSign();
  ctx.restore();
}
