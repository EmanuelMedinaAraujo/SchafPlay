import { BidDeclaration, Contract, RoundResult, SeatId, WillBid } from "../game/types";

/**
 * Local game statistics, persisted per device. Binding: never remove or
 * repurpose a stored field without bumping DB_VERSION and adding an
 * `onupgradeneeded` branch; loading must never throw or delete user data.
 */

export type StatsMode = "solo" | "multiplayer";
/** Compact card reference: `"${Suit}-${CardValue}"`, e.g. "ACORNS-A". */
export type CardId = string;

export interface TrickRecord {
  leaderId: string;
  winnerId?: string;
  /** Cards in play order. */
  plays: { playerId: string; card: CardId }[];
}

export interface RoundRecord {
  roundNumber: number;
  /** The local player's 8 dealt cards (the final deal, after any redeal). */
  initialHand: CardId[];
  contract: Contract | null;
  tricks: TrickRecord[];
  result: RoundResult;
  /** Cumulative list scores after this round. */
  scoresAfter: Record<string, number>;
  bids?: WillBid[];
  declarations?: BidDeclaration[];
}

export interface GameRecord {
  id: string;
  /** ISO timestamp of when the list finished. */
  finishedAt: string;
  mode: StatsMode;
  role: "host" | "guest" | "solo";
  localPlayerId: SeatId;
  localPlayerName: string;
  /** Legacy single-name summary. The full table is in players. */
  opponentName: string | null;
  players: { id: string; name: string; isHuman: boolean }[];
  totalRounds: number;
  finalScores: Record<string, number>;
  /** A shared top score counts as a win. */
  won: boolean;
  /** Full per-round data: the dealt hand, contract, tricks in play order, and scoring result. */
  rounds: RoundRecord[];
}

/** A round the local player declared, as the stats' per-contract table needs it. */
export interface DeclaredRoundSummary {
  contract: Contract;
  won: boolean;
  /** The declarer side's card points (Augen). */
  points: number;
}

/**
 * The few fields of a GameRecord the stats aggregate over, stored next to it
 * (~1/60 of its size): the stats screen reads every stored game, and reading
 * full records with their trick logs took seconds on a phone at the cap.
 */
export interface GameSummary {
  id: string;
  finishedAt: string;
  mode: StatsMode;
  localPlayerId: SeatId;
  finalScores: Record<string, number>;
  won: boolean;
  roundCount: number;
  /** Rounds the local player declared, in play order. */
  declared: DeclaredRoundSummary[];
}

export function summarizeGame(game: GameRecord): GameSummary {
  const declared: DeclaredRoundSummary[] = [];
  for (const round of game.rounds) {
    if (round.contract?.declarerId !== game.localPlayerId) continue;
    declared.push({ contract: round.contract, won: round.result.declarerWon, points: round.result.declarerPoints });
  }
  return {
    id: game.id,
    finishedAt: game.finishedAt,
    mode: game.mode,
    localPlayerId: game.localPlayerId,
    finalScores: game.finalScores,
    won: game.won,
    roundCount: game.rounds.length,
    declared,
  };
}

/** Lifetime counters — incremented at record time, never pruned. */
export interface StatsTotals {
  played: number;
  won: number;
  soloPlayed: number;
  soloWon: number;
  mpPlayed: number;
  mpWon: number;
}

/** The persistence boundary for game history. */
export interface GameHistoryStore {
  /** Append a finished game. Fire-and-forget: must never throw into the game. */
  recordGame(record: Omit<GameRecord, "id" | "finishedAt">): void;
  /** Lifetime counters; zeros when nothing is stored or storage is unavailable. */
  loadTotals(): Promise<StatsTotals>;
  /** All stored games, newest first; empty when storage is unavailable. */
  loadGames(): Promise<GameRecord[]>;
  /** The newest `limit` games (of one mode, if given), newest first; empty when storage is unavailable. */
  loadRecentGames(limit: number, mode?: StatsMode): Promise<GameRecord[]>;
  /** A summary of every stored game, newest first; empty when storage is unavailable. */
  loadSummaries(): Promise<GameSummary[]>;
}

export function emptyTotals(): StatsTotals {
  return { played: 0, won: 0, soloPlayed: 0, soloWon: 0, mpPlayed: 0, mpWon: 0 };
}
