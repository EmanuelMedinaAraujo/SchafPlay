import { Page } from "@playwright/test";
import type * as Persistence from "../../src/persistence";
import { bootHome, de } from "./helpers/fixtures";
import { expect, test } from "./helpers/test";

/** The dev server's own module, so this is the store instance the app uses. */
const PERSISTENCE = "/src/persistence/index.ts";

/** Record minimal finished lists, in order, and wait until `total` are stored. Writes before it reads. */
async function record(page: Page, modes: ("solo" | "multiplayer")[], total = modes.length): Promise<void> {
  await page.evaluate(
    async ([path, list, expected]) => {
      const { gameHistoryStore: store } = (await import(path)) as typeof Persistence;
      for (const [index, mode] of list.entries()) {
        store.recordGame({
          mode,
          role: mode === "solo" ? "solo" : "host",
          localPlayerId: "p1",
          localPlayerName: `game-${index}`,
          opponentName: null,
          players: [],
          totalRounds: 4,
          finalScores: { p1: index },
          won: false,
          rounds: [],
        });
        // finishedAt has millisecond resolution; keep the order unambiguous.
        await new Promise((resolve) => setTimeout(resolve, 3));
      }
      const deadline = Date.now() + 5000;
      while ((await store.loadTotals()).played < expected) {
        if (Date.now() > deadline) throw new Error("games were not stored");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    },
    [PERSISTENCE, modes, total] as const,
  );
}

function recentNames(page: Page, limit: number, mode?: "solo" | "multiplayer"): Promise<string[]> {
  return page.evaluate(
    async ([path, count, only]) => {
      const { gameHistoryStore: store } = (await import(path)) as typeof Persistence;
      return (await store.loadRecentGames(count, only)).map((game) => game.localPlayerName);
    },
    [PERSISTENCE, limit, mode] as const,
  );
}

test.describe("history store", () => {
  test("recent games are the newest first, with and without a mode filter", async ({ page }) => {
    await bootHome(page);
    await record(page, ["multiplayer", "solo", "multiplayer", "solo", "solo", "solo"]);

    expect(await recentNames(page, 3)).toEqual(["game-5", "game-4", "game-3"]);
    expect(await recentNames(page, 3, "solo")).toEqual(["game-5", "game-4", "game-3"]);
    expect(await recentNames(page, 3, "multiplayer")).toEqual(["game-2", "game-0"]);
  });

  test("a game is still recorded after the browser drops the database connection", async ({ page }) => {
    await page.addInitScript(() => {
      const open = IDBFactory.prototype.open;
      const connections: IDBDatabase[] = [];
      Object.assign(window, { connections });
      IDBFactory.prototype.open = function (...args) {
        const request = open.apply(this, args);
        request.addEventListener("success", () => connections.push(request.result));
        return request;
      };
    });
    await bootHome(page);
    await record(page, ["solo"]);

    // A dead handle whose close event has not arrived, as after iOS suspends the app.
    await page.evaluate(() => {
      for (const db of (window as unknown as { connections: IDBDatabase[] }).connections) db.close();
    });
    await record(page, ["solo"], 2);

    await page.getByTitle(de.stats).click();
    await expect(page.locator(".stats-game-row")).toHaveCount(2);
  });
});
