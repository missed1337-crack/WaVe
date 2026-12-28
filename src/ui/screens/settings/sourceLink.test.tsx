// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const open = vi.hoisted(() => vi.fn());
vi.mock("../../ports/i18n", async (original) => ({ ...(await original<object>()), useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../../ports/system", () => ({ openExternal: open }));

import { SourceLink } from "./SourceLink";
import { SearchQuery } from "./controls";

let root: Root;

beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  open.mockClear();
});

it("opens the source of WaVe on GitHub", () => {
  act(() => root.render(<SourceLink />));
  expect(document.querySelector("h3")?.textContent).toBe("ui.settings.source.title");
  const button = document.querySelector("button")!;
  expect(button.textContent).toBe("ui.settings.source.link");
  act(() => button.click());
  expect(open).toHaveBeenCalledWith("https://github.com/missed1337-crack/WaVe");
});

it("hides the group when a settings search matches none of it", () => {
  act(() =>
    root.render(
      <SearchQuery.Provider value="equalizer">
        <SourceLink />
      </SearchQuery.Provider>,
    ),
  );
  expect(document.body.textContent).toBe("");
});
