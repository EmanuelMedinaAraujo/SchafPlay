import { ReactNode, useEffect, useMemo, useState } from "react";
import { GameType, Language } from "../types";
import { signed, translations } from "../lib/i18n";
import { Contract } from "../game/types";
import { StatsMode, StatsTotals, emptyTotals, gameHistoryStore, useGameSummaries, useRecentGames } from "../persistence";
import GameHistoryItem, { VISIBLE_GAMES } from "./GameHistoryItem";
import { BotIcon, ChartColumnIcon, UsersIcon } from "./icons";

interface StatsScreenProps {
  language: Language;
}

type Filter = "all" | StatsMode;

/** Newest lists plotted in the trend chart (oldest → newest, left → right). */
const TREND_GAMES = 20;

/** Contract families shown in the per-contract table, in bidding-priority order. */
type ContractFamily = "SAUSPIEL" | "WENZ" | "SOLO" | "TOUT";
const CONTRACT_FAMILIES: ContractFamily[] = ["SAUSPIEL", "WENZ", "SOLO", "TOUT"];

interface ContractStats {
  played: number;
  won: number;
  /** Sum of the declarer side's card points (Augen), for the average. */
  points: number;
}

function contractFamily(contract: Contract): ContractFamily {
  if (contract.isTout) return "TOUT";
  if (contract.type === GameType.SAUSPIEL) return "SAUSPIEL";
  if (contract.type === GameType.WENZ) return "WENZ";
  return "SOLO";
}

/** "75%", or a dash when there is nothing to divide by. */
function winRate(won: number, played: number): string {
  return played > 0 ? `${Math.round((won / played) * 100)}%` : "—";
}

function StatTile({ label, tone = "", children }: { label: string; tone?: string; children: ReactNode }) {
  return (
    <div className={`stat-tile ${tone}`}>
      <small>{label}</small>
      <strong>{children}</strong>
    </div>
  );
}

export default function StatsScreen({ language }: StatsScreenProps) {
  const t = translations[language];
  const [filter, setFilter] = useState<Filter>("all");
  const [totals, setTotals] = useState<StatsTotals>(emptyTotals);
  // Aggregates read the small per-game summaries; only the listed games are read in full.
  const summaries = useGameSummaries();
  const visible = useRecentGames(VISIBLE_GAMES, filter === "all" ? undefined : filter);

  useEffect(() => {
    let active = true;
    gameHistoryStore.loadTotals().then((value) => active && setTotals(value));
    return () => {
      active = false;
    };
  }, []);

  const played = filter === "all" ? totals.played : filter === "solo" ? totals.soloPlayed : totals.mpPlayed;
  const won = filter === "all" ? totals.won : filter === "solo" ? totals.soloWon : totals.mpWon;
  const lost = Math.max(0, played - won);

  // Every derived figure below reads from this; the visible list is capped separately.
  const filtered = useMemo(
    () => summaries.filter((game) => filter === "all" || game.mode === filter),
    [summaries, filter],
  );

  const roundsPlayed = useMemo(() => filtered.reduce((sum, game) => sum + game.roundCount, 0), [filtered]);
  const pointsBalance = useMemo(
    () => filtered.reduce((sum, game) => sum + (game.finalScores[game.localPlayerId] ?? 0), 0),
    [filtered],
  );

  // Rounds where the local player was the declarer, grouped by contract family.
  const contractStats = useMemo(() => {
    const stats: Record<ContractFamily, ContractStats> = {
      SAUSPIEL: { played: 0, won: 0, points: 0 },
      WENZ: { played: 0, won: 0, points: 0 },
      SOLO: { played: 0, won: 0, points: 0 },
      TOUT: { played: 0, won: 0, points: 0 },
    };
    for (const game of filtered) {
      for (const round of game.declared) {
        const family = contractFamily(round.contract);
        stats[family].played += 1;
        if (round.won) stats[family].won += 1;
        stats[family].points += round.points;
      }
    }
    return stats;
  }, [filtered]);

  const anyDeclared = CONTRACT_FAMILIES.some((family) => contractStats[family].played > 0);

  // Final list score of the local player, oldest → newest, for the trend.
  const trendValues = useMemo(
    () =>
      filtered
        .slice(0, TREND_GAMES)
        .map((game) => game.finalScores[game.localPlayerId] ?? 0)
        .reverse(),
    [filtered],
  );

  const familyLabel = (family: ContractFamily): string =>
    family === "SAUSPIEL"
      ? t.gameTypes[GameType.SAUSPIEL]
      : family === "WENZ"
        ? t.gameTypes[GameType.WENZ]
        : family === "SOLO"
          ? t.statsFamilySolo
          : t.tout;

  return (
    <main className="home-screen stats-screen">
      <div className="stats-header">
        <h2>
          <ChartColumnIcon size={18} />
          {t.stats}
        </h2>
        <div className="mode-switch" role="tablist">
          {(["all", "multiplayer", "solo"] as Filter[]).map((option) => (
            <button
              key={option}
              className={filter === option ? "active" : ""}
              onClick={() => setFilter(option)}
              role="tab"
              aria-selected={filter === option}
              type="button"
            >
              {option === "multiplayer" && <UsersIcon />}
              {option === "solo" && <BotIcon />}
              {option === "all" ? t.statsAll : option === "multiplayer" ? t.statsMultiplayer : t.soloGame}
            </button>
          ))}
        </div>
      </div>

      <div className="stat-tiles">
        <StatTile label={t.statsPlayed}>{played}</StatTile>
        <StatTile label={t.statsWon} tone="won">{won}</StatTile>
        <StatTile label={t.statsLost} tone="lost">{lost}</StatTile>
        <StatTile label={t.statsWinRate}>{winRate(won, played)}</StatTile>
        <StatTile label={t.rounds}>{roundsPlayed}</StatTile>
        <StatTile label={t.statsPointsBalance} tone={pointsBalance > 0 ? "won" : pointsBalance < 0 ? "lost" : ""}>
          {signed(pointsBalance)}
        </StatTile>
      </div>

      {filtered.length > 0 && (
        <div className="stats-analysis">
          <section className="panel stats-trend-panel">
            <h2>{t.statsTrend}</h2>
            <p className="muted stats-panel-hint">{t.statsTrendHint}</p>
            {trendValues.length >= 2 ? (
              <TrendChart values={trendValues} ariaLabel={t.statsTrendHint} />
            ) : (
              <p className="muted">{t.statsTrendEmpty}</p>
            )}
          </section>

          <section className="panel stats-contracts-panel">
            <h2>{t.statsContracts}</h2>
            <p className="muted stats-panel-hint">{t.statsContractsHint}</p>
            {anyDeclared ? (
              <table className="stats-contract-table">
                <thead>
                  <tr>
                    <th>{t.statsContractType}</th>
                    <th>{t.statsPlayed}</th>
                    <th>{t.statsWon}</th>
                    <th>{t.statsWinRate}</th>
                    <th>{t.statsContractAvgPoints}</th>
                  </tr>
                </thead>
                <tbody>
                  {CONTRACT_FAMILIES.map((family) => {
                    const stats = contractStats[family];
                    return (
                      <tr key={family} className={stats.played === 0 ? "empty" : ""}>
                        <td>{familyLabel(family)}</td>
                        <td>{stats.played}</td>
                        <td>{stats.won}</td>
                        <td>{winRate(stats.won, stats.played)}</td>
                        <td>{stats.played > 0 ? Math.round(stats.points / stats.played) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="muted">{t.statsEmpty}</p>
            )}
          </section>
        </div>
      )}

      <section className="panel stats-games-panel">
        <h2>{t.statsRecent}</h2>
        {visible.length === 0 ? (
          <p className="muted">{t.statsEmpty}</p>
        ) : (
          <div className="stats-game-list">
            {visible.map((game) => (
              <GameHistoryItem key={game.id} game={game} language={language} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

/** Hand-rolled SVG column chart — no chart library (offline-first, react-only). */
function TrendChart({ values, ariaLabel }: { values: number[]; ariaLabel: string }) {
  const W = 600;
  const H = 130;
  const PAD_X = 34; // room for the min/max/zero labels on the left
  const PAD_Y = 10;

  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(1, max - min);
  const y = (value: number) => PAD_Y + ((max - value) / span) * (H - 2 * PAD_Y);
  const zeroY = y(0);

  const plotW = W - PAD_X - 4;
  const step = plotW / values.length;
  const barW = Math.max(3, Math.min(26, step - 3));

  return (
    <svg
      className="stats-trend-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={ariaLabel}
      preserveAspectRatio="xMidYMid meet"
    >
      {/* min/max gridlines + zero baseline, recessive */}
      {max > 0 && (
        <>
          <line className="grid" x1={PAD_X} y1={y(max)} x2={W - 4} y2={y(max)} />
          <text className="axis" x={PAD_X - 6} y={y(max) + 3.5}>
            {signed(max)}
          </text>
        </>
      )}
      {min < 0 && (
        <>
          <line className="grid" x1={PAD_X} y1={y(min)} x2={W - 4} y2={y(min)} />
          <text className="axis" x={PAD_X - 6} y={y(min) + 3.5}>
            {signed(min)}
          </text>
        </>
      )}
      <line className="zero" x1={PAD_X} y1={zeroY} x2={W - 4} y2={zeroY} />
      <text className="axis" x={PAD_X - 6} y={zeroY + 3.5}>
        0
      </text>

      {values.map((value, i) => {
        const x = PAD_X + i * step + (step - barW) / 2;
        const top = value >= 0 ? y(value) : zeroY;
        const height = Math.max(1.5, Math.abs(y(value) - zeroY));
        return (
          <rect
            key={i}
            className={value >= 0 ? "bar pos" : "bar neg"}
            x={x}
            y={top}
            width={barW}
            height={height}
            rx={2}
          >
            <title>{signed(value)}</title>
          </rect>
        );
      })}
    </svg>
  );
}
