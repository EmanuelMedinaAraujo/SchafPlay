import { lazy } from "react";

/**
 * Screens a player doesn't need to start a solo game load as separate chunks,
 * keeping them off the startup path: the main chunk shrinks by about a
 * quarter. The service worker precaches every chunk, so offline play is
 * unaffected, and prefetchScreens() pulls them in once the app is idle, so
 * opening one later doesn't wait on a fetch either. Each use sits in its own
 * <Suspense> boundary so a loading chunk never suspends (and remounts) the
 * rest of the app.
 */
const loaders = {
  RulesModal: () => import("./RulesModal"),
  SettingsScreen: () => import("./SettingsScreen"),
  StatsScreen: () => import("./StatsScreen"),
  AnalysisScreen: () => import("./AnalysisScreen"),
  PairingPanel: () => import("./PairingPanel"),
  HostLobby: () => import("./HostLobby"),
};

export const RulesModal = lazy(loaders.RulesModal);
export const SettingsScreen = lazy(loaders.SettingsScreen);
export const StatsScreen = lazy(loaders.StatsScreen);
export const AnalysisScreen = lazy(loaders.AnalysisScreen);
export const PairingPanel = lazy(loaders.PairingPanel);
export const HostLobby = lazy(loaders.HostLobby);

/** Prefetch no later than this after `load`, even if a font is still stalled. */
const FONT_WAIT_MS = 3000;

/**
 * Fetch every lazy screen's chunk in the background once the page and its
 * fonts have loaded and the app is idle, so the first visit's fonts don't
 * share their bandwidth with screens nobody has opened yet.
 */
export function prefetchScreens(): void {
  const run = () => Object.values(loaders).forEach((load) => void load().catch(() => undefined));
  const whenIdle = () => {
    if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 3000 });
    else setTimeout(run, 500);
  };
  const afterFonts = () =>
    void Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]).then(whenIdle);
  if (document.readyState === "complete") afterFonts();
  else window.addEventListener("load", afterFonts, { once: true });
}
