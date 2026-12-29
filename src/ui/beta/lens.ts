const SIDE = 128;
/** How much of the pane, from each edge, bends the light. */
const EDGE = 0.22;

let made: string | null = null;

/** A picture that says how far every point of a pane looks aside: not at all in the middle, strongly at the edges. */
export function lensMap(): string {
  if (made) return made;
  const canvas = Object.assign(document.createElement("canvas"), { width: SIDE, height: SIDE });
  const context = canvas.getContext("2d");
  if (!context) return "";
  const picture = context.createImageData(SIDE, SIDE);
  const pull = (at: number) => {
    const from = at / (SIDE - 1);
    const near = Math.max(0, 1 - Math.min(from, 1 - from) / EDGE);
    return (from < 0.5 ? 1 : -1) * near ** 2;
  };
  for (let y = 0; y < SIDE; y += 1)
    for (let x = 0; x < SIDE; x += 1) picture.data.set([128 + pull(x) * 127, 128 + pull(y) * 127, 128, 255], (y * SIDE + x) * 4);
  context.putImageData(picture, 0, 0);
  made = canvas.toDataURL("image/png");
  return made;
}
