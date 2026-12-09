import { translations } from "../../src/lib/i18n";
import { bootHome, de, startSolo } from "./helpers/fixtures";
import { expect, test } from "./helpers/test";
import { quitFinishedList, skipRounds } from "./helpers/ui";

const en = translations.en;

/** A valid 1×1 PNG, enough for the uploader to decode and re-encode. */
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
/** A different colour, so its re-encoded data URL differs from `TINY_PNG`'s. */
const OTHER_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgiDoBAAGAASN4IMdBAAAAAElFTkSuQmCC",
  "base64",
);

test.describe("settings", () => {
  test("language setting is enforced and persists across reload", async ({ page }) => {
    await bootHome(page);

    // Default language is German.
    await page.getByTitle(de.settings).click();
    await expect(page.getByRole("heading", { name: de.settingsLanguage })).toBeVisible();

    // Switch to English — headings flip immediately (no reload needed).
    await page.getByRole("tab", { name: "English" }).click();
    await expect(page.getByRole("heading", { name: en.settingsLanguage })).toBeVisible();
    await expect(page.getByTitle(en.settings)).toBeVisible();

    // Persists across a full reload (schafplay.language in localStorage).
    await page.reload();
    await expect(page.getByTitle(en.settings)).toBeVisible();
    await page.getByTitle(en.settings).click();
    await expect(page.getByRole("heading", { name: en.settingsLanguage })).toBeVisible();

    // Switch back to German and confirm that persists too.
    await page.getByRole("tab", { name: "Deutsch" }).click();
    await expect(page.getByRole("heading", { name: de.settingsLanguage })).toBeVisible();
    await page.reload();
    await expect(page.getByTitle(de.settings)).toBeVisible();
  });

  test("laufende house rule selection persists across reload", async ({ page }) => {
    await bootHome(page);
    await page.getByTitle(de.settings).click();

    const offButton = page.getByRole("button", { name: de.settingsLaufendeOff });
    const countButton = page.getByRole("button", { name: de.settingsLaufendeCount });
    await expect(countButton).toHaveAttribute("aria-pressed", "true");
    await expect(offButton).toHaveAttribute("aria-pressed", "false");

    await offButton.click();
    await expect(offButton).toHaveAttribute("aria-pressed", "true");
    await expect(countButton).toHaveAttribute("aria-pressed", "false");

    // The scoring effect is engine-internal; only persistence is observable here.
    await page.reload();
    await page.getByTitle(de.settings).click();
    await expect(page.getByRole("button", { name: de.settingsLaufendeOff })).toHaveAttribute("aria-pressed", "true");
  });

  test("profile picture selection persists across reload (#14)", async ({ page }) => {
    await bootHome(page);
    await page.getByTitle(de.settings).click();
    await expect(page.getByRole("heading", { name: de.settingsAvatar })).toBeVisible();

    // The default portrait is the selected tile until something else is picked.
    const tiles = page.locator(".avatar-picker-choices [role='radio']");
    const selected = page.locator(".avatar-picker-choices [role='radio'][aria-checked='true']");
    await expect(tiles.first()).toHaveAttribute("data-avatar", "default");
    await expect(tiles.first()).toHaveAttribute("aria-checked", "true");
    await expect(selected).toHaveCount(1);

    // Pick a preset — it becomes the only selected one.
    const zenzi = page.locator("[data-avatar='zenzi']");
    await zenzi.click();
    await expect(zenzi).toHaveAttribute("aria-checked", "true");
    await expect(tiles.first()).toHaveAttribute("aria-checked", "false");
    await expect(selected).toHaveCount(1);

    // Persists across a full reload (schafplay.avatar in localStorage).
    await page.reload();
    await page.getByTitle(de.settings).click();
    await expect(page.locator("[data-avatar='zenzi']")).toHaveAttribute("aria-checked", "true");
  });

  test("an uploaded picture stays in the row and can be deleted (#104)", async ({ page }) => {
    await bootHome(page);
    await page.getByTitle(de.settings).click();

    const custom = page.locator("[data-avatar='custom']");
    const upload = page.getByRole("button", { name: de.avatarUpload });
    const remove = page.getByRole("button", { name: de.avatarDelete });
    await expect(custom).toHaveCount(0);
    await expect(remove).toHaveCount(0);

    // Upload: the picture gets its own selected tile; the upload tile is unchanged.
    await page.locator(".avatar-file-input").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: TINY_PNG });
    await expect(custom).toHaveAttribute("aria-checked", "true");
    await expect(upload.locator("img")).toHaveCount(0);
    await expect(remove).toBeVisible();

    // Choosing a preset keeps the upload in the row, and it survives a reload.
    await page.locator("[data-avatar='sepp']").click();
    await expect(custom).toHaveAttribute("aria-checked", "false");
    await page.reload();
    await page.getByTitle(de.settings).click();
    await expect(page.locator("[data-avatar='sepp']")).toHaveAttribute("aria-checked", "true");
    // Deleting it while a preset is selected keeps the preset.
    await remove.click();
    await expect(custom).toHaveCount(0);
    await expect(page.locator("[data-avatar='sepp']")).toHaveAttribute("aria-checked", "true");
    expect(await page.evaluate(() => localStorage.getItem("schafplay.customAvatar"))).toBeNull();

    // Upload again; deleting the selected upload falls back to the default and removes it from storage.
    await page.locator(".avatar-file-input").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: TINY_PNG });
    await expect(custom).toHaveAttribute("aria-checked", "true");
    await remove.click();
    await expect(upload).toBeFocused();
    await expect(custom).toHaveCount(0);
    await expect(remove).toHaveCount(0);
    await expect(page.locator("[data-avatar='default']")).toHaveAttribute("aria-checked", "true");
    const stored = await page.evaluate(() => [
      localStorage.getItem("schafplay.avatar"),
      localStorage.getItem("schafplay.customAvatar"),
    ]);
    expect(stored).toEqual([null, null]);
  });

  test("replacing an upload survives storage refusing the second write (#104)", async ({ page }) => {
    await bootHome(page);
    await page.getByTitle(de.settings).click();
    const custom = page.locator("[data-avatar='custom']");
    const input = page.locator(".avatar-file-input");

    await input.setInputFiles({ name: "a.png", mimeType: "image/png", buffer: TINY_PNG });
    await expect(custom).toHaveAttribute("aria-checked", "true");
    const first = await custom.locator("img").getAttribute("src");

    // Storage nearly full: the first picture write fits, the second one does not.
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      let pictureWrites = 0;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === "schafplay.avatar" || key === "schafplay.customAvatar") {
          pictureWrites += 1;
          if (pictureWrites > 1) throw new DOMException("full", "QuotaExceededError");
        }
        setItem.call(this, key, value);
      };
    });
    await input.setInputFiles({ name: "b.png", mimeType: "image/png", buffer: OTHER_PNG });
    // Decoding is async: wait for the tile to show the new picture before reading it.
    await expect(custom.locator("img")).not.toHaveAttribute("src", first!);
    const second = await custom.locator("img").getAttribute("src");

    // After a reload the newer picture is still the one shown and selected.
    await page.reload();
    await page.getByTitle(de.settings).click();
    await expect(custom).toHaveAttribute("aria-checked", "true");
    await expect(custom.locator("img")).toHaveAttribute("src", second!);
  });

  test("a pre-#104 uploaded picture moves into its own slot", async ({ page }) => {
    const legacy = `data:image/png;base64,${TINY_PNG.toString("base64")}`;
    await page.addInitScript((avatar) => {
      if (!window.localStorage.getItem("schafplay.customAvatar")) window.localStorage.setItem("schafplay.avatar", avatar);
    }, legacy);
    await bootHome(page);
    await page.getByTitle(de.settings).click();

    const custom = page.locator("[data-avatar='custom']");
    await expect(custom).toHaveAttribute("aria-checked", "true");
    // Picking a preset no longer loses it, not even across a reload.
    await page.locator("[data-avatar='resi']").click();
    await expect(custom).toHaveAttribute("aria-checked", "false");
    await page.reload();
    await page.getByTitle(de.settings).click();
    await expect(page.locator("[data-avatar='resi']")).toHaveAttribute("aria-checked", "true");
    await expect(custom.locator("img")).toHaveAttribute("src", legacy);
  });

  test("the home screen always opens on solo (#94)", async ({ page }) => {
    await bootHome(page);

    // Solo is selected on open, and nothing has minted an invite — no
    // signaling runs before the player asks for multiplayer.
    await expect(page.getByRole("tab", { name: de.soloGame })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".pairing-flow textarea[readonly]")).toHaveCount(0);

    // Using host does not stick: the next open is solo again (the mode is no
    // longer a persisted preference).
    await page.getByRole("tab", { name: de.hostGame }).click();
    await expect(page.getByRole("tab", { name: de.hostGame })).toHaveAttribute("aria-selected", "true");
    await page.reload();
    await expect(page.getByRole("tab", { name: de.soloGame })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", { name: de.hostGame })).toHaveAttribute("aria-selected", "false");
  });

  test("player name is enforced in-game and persists on the home screen", async ({ page }) => {
    await startSolo(page, { name: "Vroni" });
    await expect(page.locator(".player-hand-name")).toHaveText("Vroni");

    // Quit back to the home screen and reload — the name survives both.
    await page.getByTitle(de.quit).click();
    await expect(page.locator(".home-screen")).toBeVisible();
    await page.reload();
    await expect(page.locator("#player-name")).toHaveValue("Vroni");
  });

  test("export games downloads file or shows error if empty", async ({ page }) => {
    await bootHome(page);
    await page.getByTitle(de.settings).click();
    await expect(page.getByRole("heading", { name: de.settingsExport })).toBeVisible();

    const exportBtn = page.locator(".settings-export-btn");
    await expect(exportBtn).toBeVisible();
    await exportBtn.click();

    // Nothing recorded yet.
    await expect(page.locator(".error-message")).toContainText(de.exportNoGames);

    // With a recorded list the same button downloads it.
    await startSolo(page, { seed: 5, rounds: 4, name: "Wastl" });
    await skipRounds(page, 4);
    await quitFinishedList(page);
    await page.getByTitle(de.settings).click();

    const downloadPromise = page.waitForEvent("download");
    await exportBtn.click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^schafplay-history-\d{4}-\d{2}-\d{2}\.txt$/);
  });
});

