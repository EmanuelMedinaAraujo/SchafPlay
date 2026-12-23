import { Locator } from "@playwright/test";
import { bootHome, de, handCards, startSolo } from "./helpers/fixtures";
import { alwaysWillPolicy, findSeed } from "./helpers/simulate";
import { performBids, playCardInTurn, skipRounds } from "./helpers/ui";
import { expect, test } from "./helpers/test";

/** What makes a surface read as the order slip: its paper, ink and title hand. */
const look = async (slip: Locator) => {
  await expect(slip).toBeVisible();
  return slip.evaluate((el) => {
    const { backgroundColor, backgroundImage, color } = getComputedStyle(el);
    const title = el.querySelector("h2");
    return { backgroundColor, backgroundImage, color, titleFont: title && getComputedStyle(title).fontFamily };
  });
};

test("every dialog of a game is the same order slip as on the home screen", async ({ page }) => {
  await bootHome(page);
  const home = await look(page.locator(".wh-note"));

  const { seed, trace } = findSeed(([round]) => round.contract?.declarerId === "p1", { totalRounds: 4 });
  await startSolo(page, { seed, rounds: 4 });
  const bidding = page.locator(".bidding-panel");
  await expect(bidding).toContainText(de.willPhaseTitle);
  expect(await look(bidding)).toEqual(home);

  const [will, ...declarations] = trace[0].bids;
  await performBids(page, [will]);
  await expect(bidding).toContainText(de.declarePhaseTitle);
  expect(await look(bidding)).toEqual(home);

  await performBids(page, declarations);
  await playCardInTurn(page, trace[0].turns[0].chosenId);
  await page.getByRole("button", { name: de.lastTrick }).click();
  expect(await look(page.locator(".last-trick"))).toEqual(home);
  await page.locator(".last-trick .slip-close").click();

  await page.locator(".dev-round-btn").click();
  expect(await look(page.locator(".round-over"))).toEqual(home);
  await page.getByRole("button", { name: de.showCards }).click();
  // Title-less on purpose (#25).
  expect(await look(page.locator(".round-cards-panel"))).toEqual({ ...home, titleFont: null });
});

test("the reconnect dialog and the final standings are the same order slip", async ({ page, pair }) => {
  await bootHome(page);
  const home = await look(page.locator(".wh-note"));

  // 20 unbroken characters, the longest name there is: it must stay on the paper.
  await page.setViewportSize({ width: 667, height: 375 });
  await startSolo(page, { seed: 5, rounds: 4, name: "Oberbuchwieserhofbau" });
  await skipRounds(page, 4);
  expect(await look(page.locator(".list-over"))).toEqual(home);
  const overlay = page.locator(".round-over-overlay");
  expect(await overlay.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);

  const { host, guest } = await pair({ seed: 3 });
  await guest.context().close();
  const reconnect = host.locator(".reconnect-panel");
  await expect(reconnect).toBeVisible({ timeout: 20_000 });
  expect(await look(reconnect)).toEqual(home);
});

test("the bidding prompt leaves the hand uncovered on a short phone", async ({ page }) => {
  // An iPhone SE with the browser bars showing.
  await page.setViewportSize({ width: 667, height: 331 });
  await startSolo(page, { seed: 3, rounds: 4 });
  await expect(page.getByRole("button", { name: de.willPlay, exact: true })).toBeVisible();
  await page.locator(".bidding-panel").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const panel = (await page.locator(".bidding-panel").boundingBox())!;
  const card = (await handCards(page).first().boundingBox())!;
  expect(panel.y + panel.height).toBeLessThanOrEqual(card.y);
});

test.describe("on a touch screen", () => {
  // Touch targets are taller (responsive.css), so this is the tightest fit.
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 568, height: 320 } });

  test("the declaration dialog fits the smallest phone without scrolling", async ({ page }) => {
    // The tallest case: a standing bid to show, and "Doch weiter" on offer.
    const { seed } = findSeed(
      ([round]) => round.bids.length >= 2 && round.contract?.type === "WENZ" && round.contract.declarerId !== "p1",
      { totalRounds: 4, policy: alwaysWillPolicy },
    );
    await startSolo(page, { seed, rounds: 4 });
    await performBids(page, [{ seat: "p1", kind: "will", will: true }]);
    await page.locator(".tout-toggle").click(); // the longest labels
    await expect(page.getByRole("button", { name: de.retreat, exact: true })).toBeInViewport({ ratio: 1 });
    const box = (await page.locator(".bidding-panel").boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(568);
    expect(box.y + box.height).toBeLessThanOrEqual(320);
  });
});
