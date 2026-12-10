import { useEffect, useState } from "react";
import { Language } from "../types";
import { translations } from "../lib/i18n";
import { GameRecord, useRecentGames } from "../persistence";
import GameHistoryItem, { VISIBLE_GAMES } from "./GameHistoryItem";
import ReplayScreen from "./ReplayScreen";
import { HistoryIcon } from "./icons";

interface AnalysisScreenProps {
  language: Language;
  /** Lets App drop its chrome while a replay is on screen (#85). */
  onReplayActiveChange?: (active: boolean) => void;
}

interface Selection {
  game: GameRecord;
  /** Index into `game.rounds`; the replay continues into later rounds itself. */
  roundIndex: number;
}

/** Analysis view (#85): a row per recorded list, expanding into its rounds. */
export default function AnalysisScreen({ language, onReplayActiveChange }: AnalysisScreenProps) {
  const t = translations[language];
  // Only the listed games are read in full; the store may hold up to 2000.
  const games = useRecentGames(VISIBLE_GAMES);
  const [selection, setSelection] = useState<Selection | null>(null);

  // The replay runs chrome-free; hand the chrome back on unmount too.
  useEffect(() => {
    onReplayActiveChange?.(selection !== null);
  }, [onReplayActiveChange, selection]);
  useEffect(() => () => onReplayActiveChange?.(false), [onReplayActiveChange]);

  if (selection) {
    return (
      <ReplayScreen
        game={selection.game}
        startRoundIndex={selection.roundIndex}
        language={language}
        onBack={() => setSelection(null)}
      />
    );
  }

  return (
    <main className="home-screen stats-screen analysis-screen">
      <div className="stats-header">
        <h2>
          <HistoryIcon size={18} />
          {t.analysis}
        </h2>
      </div>
      <p className="muted stats-panel-hint">{t.analysisIntro}</p>

      <section className="panel stats-games-panel">
        <h2>{t.statsRecent}</h2>
        {games.length === 0 ? (
          <p className="muted">{t.analysisEmpty}</p>
        ) : (
          <div className="stats-game-list">
            {games.map((game) => (
              <GameHistoryItem
                key={game.id}
                game={game}
                language={language}
                onReplay={(roundIndex) => setSelection({ game, roundIndex })}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
