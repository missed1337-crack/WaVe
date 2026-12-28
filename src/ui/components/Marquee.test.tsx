// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Marquee, MARQUEE_GAP_PX } from "./Marquee";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
let width = 0;
const cancel = vi.fn();
const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => ({ currentTime: 0, cancel }));

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
  Object.assign(HTMLElement.prototype, { animate });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  animate.mockClear();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});
const show = (id: string) => act(async () => root.render(<Marquee id={id}>{(copy) => <i data-copy={copy}>{id}</i>}</Marquee>));

it("moves a line that does not fit, for ever, and leaves a short one alone", async () => {
  width = 90;
  await show("short");
  expect(animate).not.toHaveBeenCalled();
  expect(host.textContent).toBe("short");

  width = 260;
  await show("long");
  expect(animate.mock.lastCall![0][1]).toEqual({ transform: `translateX(${-260 - MARQUEE_GAP_PX}px)` });
  expect(animate.mock.lastCall![1].iterations).toBe(Infinity);
  expect(host.querySelectorAll('[aria-hidden="true"] [data-copy="true"]')).toHaveLength(1);

  width = 90;
  await show("short");
  expect(cancel).toHaveBeenCalled();
  expect(host.textContent).toBe("short");
});
