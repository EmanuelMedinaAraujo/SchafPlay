import {
  emptyTotals,
  GameHistoryStore,
  GameRecord,
  GameSummary,
  StatsMode,
  StatsTotals,
  summarizeGame,
} from "./GameHistoryStore";
import { openDB, promisifyRequest, txDone } from "./idb";

const DB_NAME = "schafplay";
/** Bump + add an onupgradeneeded branch whenever the stored schema changes. */
const DB_VERSION = 2;
const GAMES_STORE = "games";
const TOTALS_STORE = "totals";
/** v2: one GameSummary per game, same key, written in the same transaction. */
const SUMMARIES_STORE = "summaries";
/** Single fixed key for the one lifetime-totals record. */
const TOTALS_KEY = "totals";
/** At most this many game records are kept (newest first). All retain full round detail. */
const MAX_GAMES = 2000;

function upgrade(db: IDBDatabase, _oldVersion: number, tx: IDBTransaction): void {
  if (!db.objectStoreNames.contains(GAMES_STORE)) {
    const games = db.createObjectStore(GAMES_STORE, { keyPath: "id" });
    // Indexes for the analysis view (#16): by date, by mode, by participant.
    games.createIndex("finishedAt", "finishedAt");
    games.createIndex("mode", "mode");
    games.createIndex("players", "players", { multiEntry: true });
  }
  if (!db.objectStoreNames.contains(TOTALS_STORE)) {
    db.createObjectStore(TOTALS_STORE);
  }
  if (!db.objectStoreNames.contains(SUMMARIES_STORE)) {
    const summaries = db.createObjectStore(SUMMARIES_STORE, { keyPath: "id" });
    summaries.createIndex("finishedAt", "finishedAt");
    // Backfill from the games stored so far (v1). Additive only: the games
    // store is read, never changed. The open resolves once this completes.
    const cursorReq = tx.objectStore(GAMES_STORE).openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      summaries.put(summarizeGame(cursor.value as GameRecord));
      cursor.continue();
    };
  }
}

/** Walk `index` newest first, collecting up to `limit` values that pass `accept`. */
function collectNewest<T>(index: IDBIndex, limit: number, accept: (value: T) => boolean = () => true): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const found: T[] = [];
    const cursorReq = index.openCursor(null, "prev");
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) {
        resolve(found);
        return;
      }
      const value = cursor.value as T;
      if (accept(value)) found.push(value);
      if (found.length >= limit) resolve(found);
      else cursor.continue();
    };
    cursorReq.onerror = () => reject(cursorReq.error ?? new Error("cursor failed"));
  });
}

interface StoredTotals extends StatsTotals {
  key: string;
}

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    // Fall through.
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Every method degrades silently when storage is unavailable: recordGame
 * no-ops, reads resolve to empty defaults. A stats failure must never break
 * a game that just finished.
 */
export class IdbGameHistoryStore implements GameHistoryStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      const forget = () => {
        if (this.dbPromise === opening) this.dbPromise = null;
      };
      // Forgotten on failure and on a lost connection, so a later call reopens.
      const opening: Promise<IDBDatabase> = openDB(DB_NAME, DB_VERSION, upgrade, forget).catch((error) => {
        forget();
        throw error;
      });
      this.dbPromise = opening;
    }
    return this.dbPromise;
  }

  /**
   * Start a transaction, reopening the database once if the cached connection
   * turns out to be dead (its close event may not have arrived yet). Nothing
   * has been written when `transaction()` throws, so the retry is safe.
   */
  private async begin(stores: string | string[], mode: IDBTransactionMode): Promise<IDBTransaction> {
    const opening = this.db();
    const db = await opening;
    try {
      return db.transaction(stores, mode);
    } catch {
      if (this.dbPromise === opening) this.dbPromise = null;
      return (await this.db()).transaction(stores, mode);
    }
  }

  recordGame(record: Omit<GameRecord, "id" | "finishedAt">): void {
    // Fire-and-forget; all errors swallowed.
    void this.append(record).catch(() => undefined);
  }

  private async append(record: Omit<GameRecord, "id" | "finishedAt">): Promise<void> {
    const game: GameRecord = { ...record, id: newId(), finishedAt: new Date().toISOString() };

    const tx = await this.begin([GAMES_STORE, TOTALS_STORE, SUMMARIES_STORE], "readwrite");
    const games = tx.objectStore(GAMES_STORE);
    const totalsStore = tx.objectStore(TOTALS_STORE);
    const summaries = tx.objectStore(SUMMARIES_STORE);

    games.add(game);
    summaries.add(summarizeGame(game));

    const existing = (await promisifyRequest(totalsStore.get(TOTALS_KEY) as IDBRequest<StoredTotals | undefined>)) ?? {
      key: TOTALS_KEY,
      ...emptyTotals(),
    };
    existing.played += 1;
    if (game.won) existing.won += 1;
    if (game.mode === "solo") {
      existing.soloPlayed += 1;
      if (game.won) existing.soloWon += 1;
    } else {
      existing.mpPlayed += 1;
      if (game.won) existing.mpWon += 1;
    }
    totalsStore.put(existing, TOTALS_KEY);

    // Prune oldest games beyond the cap (totals stay authoritative and untouched).
    const count = await promisifyRequest(games.count());
    if (count > MAX_GAMES) {
      let toDelete = count - MAX_GAMES;
      const cursorReq = games.index("finishedAt").openCursor(null, "next"); // oldest first
      await new Promise<void>((resolve, reject) => {
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor || toDelete <= 0) {
            resolve();
            return;
          }
          summaries.delete(cursor.primaryKey);
          cursor.delete();
          toDelete -= 1;
          cursor.continue();
        };
        cursorReq.onerror = () => reject(cursorReq.error ?? new Error("prune failed"));
      });
    }

    await txDone(tx);
  }

  async loadTotals(): Promise<StatsTotals> {
    try {
      const tx = await this.begin(TOTALS_STORE, "readonly");
      const stored = await promisifyRequest(
        tx.objectStore(TOTALS_STORE).get(TOTALS_KEY) as IDBRequest<StoredTotals | undefined>,
      );
      if (!stored) return emptyTotals();
      const { key: _key, ...totals } = stored;
      return totals;
    } catch {
      return emptyTotals();
    }
  }

  async loadGames(): Promise<GameRecord[]> {
    try {
      const tx = await this.begin(GAMES_STORE, "readonly");
      const all = await promisifyRequest(tx.objectStore(GAMES_STORE).getAll() as IDBRequest<GameRecord[]>);
      // Newest first.
      return all.sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : a.finishedAt > b.finishedAt ? -1 : 0));
    } catch {
      return [];
    }
  }

  async loadRecentGames(limit: number, mode?: StatsMode): Promise<GameRecord[]> {
    try {
      const tx = await this.begin([GAMES_STORE, SUMMARIES_STORE], "readonly");
      const games = tx.objectStore(GAMES_STORE);
      if (!mode) return await collectNewest<GameRecord>(games.index("finishedAt"), limit);
      // Find the matches in the small summaries: walking the full records reads
      // the whole history when a mode is rarely played.
      const matches = await collectNewest<GameSummary>(
        tx.objectStore(SUMMARIES_STORE).index("finishedAt"),
        limit,
        (summary) => summary.mode === mode,
      );
      const found = await Promise.all(
        matches.map(({ id }) => promisifyRequest(games.get(id) as IDBRequest<GameRecord | undefined>)),
      );
      return found.filter((game) => game !== undefined);
    } catch {
      return [];
    }
  }

  async loadSummaries(): Promise<GameSummary[]> {
    try {
      const index = (await this.begin(SUMMARIES_STORE, "readonly")).objectStore(SUMMARIES_STORE).index("finishedAt");
      // getAll on the index returns oldest first.
      return (await promisifyRequest(index.getAll() as IDBRequest<GameSummary[]>)).reverse();
    } catch {
      return [];
    }
  }
}
