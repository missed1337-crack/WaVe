import { navigateWithTransition } from "../shell/navigate";
import { useEffect } from "react";
import { useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { closeTopLayer } from "../components/layers";
import { usePlayerStore } from "../ports/player";
import { useShellStore } from "../shell/shellStore";

const TABS = ["/", "/search", "/library", "/profile", "/stats"];

export const isTabRoute = (pathname: string): boolean => TABS.includes(pathname);

/** A tab goes home, a page inside one goes where the user came from. Home itself has nowhere to go. */
export function goBack(navigate: NavigateFunction, pathname: string): boolean {
  if (pathname === "/") return false;
  if (pathname === "/search") navigateWithTransition(navigate, "/", true);
  else if (isTabRoute(pathname)) void navigate("/", { replace: true });
  else if (window.history.length > 1) void navigate(-1);
  else void navigate("/library", { replace: true });
  return true;
}

declare global {
  interface Window {
    /** Called by MainActivity for the back gesture; false lets the app step aside. */
    nuvoBack?: () => boolean;
  }
}

export function usePhoneBack(active: boolean): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!active) return;
    window.nuvoBack = () => {
      if (closeTopLayer()) return true;
      const shell = useShellStore.getState();
      const player = usePlayerStore.getState();
      if (shell.queueOpen) shell.setQueueOpen(false);
      else if (player.fullscreen) player.setFullscreen(false);
      else if (shell.nowOpen) shell.setNowOpen(false);
      else return goBack(navigate, pathname);
      return true;
    };
    return () => {
      delete window.nuvoBack;
    };
  }, [active, navigate, pathname]);
}
