import { useEffect, useState } from "react";
import { GameRecord, GameSummary, StatsMode } from "./GameHistoryStore";
import { gameHistoryStore } from "./store";

/** One read of the store per mount (and per change of `key`): history can't change while a screen is open. */
function useStoreRead<T>(load: () => Promise<T>, initial: T, key: string): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    let active = true;
    load().then((result) => active && setValue(result));
    return () => {
      active = false;
    };
    // `load` is a fresh closure every render; `key` names what it reads.
  }, [key]);
  return value;
}

/** The newest `limit` stored games (of one mode, if given), newest first. */
export function useRecentGames(limit: number, mode?: StatsMode): GameRecord[] {
  return useStoreRead(() => gameHistoryStore.loadRecentGames(limit, mode), [], `${limit}:${mode ?? "all"}`);
}

/** A summary of every stored game, newest first. */
export function useGameSummaries(): GameSummary[] {
  return useStoreRead(() => gameHistoryStore.loadSummaries(), [], "summaries");
}
