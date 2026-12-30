import { useEffect } from "react";
import { useTheme } from "next-themes";
import { usePlayerStore } from "@/engine/compat";
import { coverAccent } from "@/data/covers/accent";
import { readCoverPixels } from "@/data/covers/colors";
import { activeTheme, useAppearanceStore } from "@/data/look/appearance/appearanceStore";
import { fixContrast, themeTokens } from "@/data/look/appearance/deriveTheme";
import { accentTokens, systemTokens, useLight, useSystem, withAccent } from "./accent";
import { applyPresetTokens, applyTokens } from "./apply";
import { getPreset, resolvePresetMode, type PresetMode } from "./presets";
import { useLookStore } from "./lookStore";

export function useLookSync(): void {
  const { resolvedTheme, setTheme } = useTheme();
  const presetId = useLookStore((s) => s.preset);
  const accent = useLookStore((s) => s.accent);
  const light = useLight((s) => s.colour);
  const system = useSystem((s) => s.on);
  const editing = useAppearanceStore((s) => s.draft !== null);
  const clearPanels = useLookStore((s) => s.clearPanels);
  const coverGlow = useLookStore((s) => s.coverGlow);
  const accentFromCover = useLookStore((s) => s.accentFromCover);
  const coverUrl = usePlayerStore((s) => s.currentTrack?.coverUrl ?? "");
  const custom = useAppearanceStore(activeTheme);
  const mode: PresetMode = resolvedTheme === "light" ? "light" : "dark";

  useEffect(() => {
    document.documentElement.dataset.coverGlow = coverGlow ? "on" : "off";
  }, [coverGlow]);

  useEffect(() => {
    const { themeBeforePreset, setThemeBeforePreset } = useLookStore.getState();
    if (custom || themeBeforePreset === null) return;
    setTheme(themeBeforePreset);
    setThemeBeforePreset(null);
  }, [setTheme, custom]);

  useEffect(() => {
    const root = document.documentElement;
    let cancelled = false;
    const preset = getPreset(presetId);
    root.dataset.preset = system ? "system" : custom ? `custom:${custom.id}` : preset.id;
    if (system) applyTokens(root, `system:${mode}`, systemTokens(mode, accent));
    else if (custom) applyTokens(root, `custom:${custom.id}`, withAccent(themeTokens(custom, mode), editing ? null : accent, true));
    else applyPresetTokens(root, preset, resolvePresetMode(preset, mode), accent, light);
    const updatePanels = (colour: string | null) => {
      root.dataset.panels = system ? "default" : clearPanels || /^#(?:fff|ffffff)$/i.test(accent ?? colour ?? "") ? "clear" : colour ? "tinted" : "default";
    };
    updatePanels(editing ? null : accent);
    if (accentFromCover && coverUrl) {
      readCoverPixels(coverUrl)
        .then((pixels) => {
          if (cancelled) return;
          const field = root.style.getPropertyValue("--n-field").trim() || (mode === "light" ? "#ffffff" : "#000000");
          const colour = fixContrast(coverAccent(pixels, mode === "light"), field, 3);
          updatePanels(colour);
          root.style.setProperty("--n-accent", colour);
          if (root.style.getPropertyValue("--n-control"))
            for (const [name, value] of Object.entries(accentTokens(colour, field))) root.style.setProperty(`--${name}`, value);
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [presetId, mode, custom, system, editing, accent, light, accentFromCover, coverUrl, clearPanels]);
}
