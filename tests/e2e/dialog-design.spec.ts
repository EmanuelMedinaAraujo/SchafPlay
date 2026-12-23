import { Locator } from "@playwright/test";
import { bootHome, de, startSolo } from "./helpers/fixtures";
import { alwaysWillPolicy, findSeed } from "./helpers/simulate";
import { performBids, playCardInTurn } from "./helpers/ui";
import { expect, test } from "./helpers/test";

/** What makes a surface read as the order slip: its paper, ink and title hand. */
const look = (slip: Locator) =>
  slip.evaluate((el) => {
    const { backgroundColor, backgroundImage, color } = getComputedStyle(el);
    const title = el.querySelector("h2");
    return { backgroundColor, backgroundImage, color, titleFont: title && getComputedStyle(title).fontFamily };
  });

test("every in-game dialog is the same order slip as on the home screen", async ({ page }) => {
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

test("the declaration dialog fits the smallest phone without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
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
