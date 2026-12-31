import { expect, type Page, test } from "@playwright/test";

// Screenshot della configurazione per la presentazione (non per i test).
// Stesse impostazioni di host-board.png in presentation.spec.ts.

const OUT = "screenshots-presentazione";

test.use({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 2,
  colorScheme: "light",
});

const PLAYERS = [
  { name: "Alice", pawn: { color: "red", shape: "hexagon" } },
  { name: "Bruno", pawn: { color: "blue", shape: "rounded" } },
  { name: "Chiara", pawn: { color: "green", shape: "pill" } },
  { name: "Davide", pawn: { color: "purple", shape: "parallelogram" } },
];

const NUM_SQUARES = 40;

// Percorso della modalità avanzata: sfide miste e qualche movimento +2/-3
const CUSTOM_TYPES: (string | number)[] = [
  "normal", // START
  "normal",
  "quiz",
  "normal",
  "mime",
  2,
  "normal",
  "music-emotion",
  "normal",
  "what-would-you-do",
  "normal",
  -3,
  "physical-test",
  "backwrite",
  "quiz",
  "dictation-draw",
  "normal",
  2,
  "mime",
  "normal",
  "what-would-you-do",
  "normal",
  "music-emotion",
  -3,
  "normal",
  "quiz",
  "physical-test",
  "normal",
  2,
  "dictation-draw",
  "normal",
  "mime",
  "normal",
  "what-would-you-do",
  -3,
  "normal",
  "quiz",
  "music-emotion",
  "normal",
  "normal", // FINE
];

function customSquares() {
  return CUSTOM_TYPES.map((t, number) =>
    typeof t === "number"
      ? { number, type: "move", moveValue: t }
      : { number, type: t },
  );
}

// Configurazione salvata (zustand persist, chiave "game-config")
function seedConfig(page: Page, extra: Record<string, unknown> = {}) {
  const state = {
    numPlayers: PLAYERS.length,
    playerNames: PLAYERS.map((p) => p.name),
    playerPawns: PLAYERS.map((p) => p.pawn),
    numSquares: NUM_SQUARES,
    squareTypes: {
      mime: true,
      quiz: true,
      move: true,
      backwrite: true,
      "face-emotion": true,
      "emotion-video": true,
      "music-emotion": true,
      "physical-test": true,
      "what-would-you-do": true,
      "dictation-draw": true,
    },
    battlesEnabled: true,
    customSquares: null,
    customDecks: {},
    ...extra,
  };
  return page.addInitScript(
    (value) => {
      localStorage.setItem("game-config", value);
      sessionStorage.setItem("gameMode", "multi");
    },
    JSON.stringify({ state, version: 0 }),
  );
}

async function shoot(page: Page, name: string, fullPage = false) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.mouse.move(0, 0);
  await page.waitForTimeout(1000);
  await page.screenshot({
    path: `${OUT}/${name}.png`,
    fullPage,
    animations: "disabled",
    caret: "hide",
    // Indicatore di sviluppo di Next.js
    style: "nextjs-portal { display: none !important; }",
  });
}

test("config", async ({ page }) => {
  await seedConfig(page);
  await page.goto("/");
  await expect(page.getByText("Gioco multi-dispositivo")).toBeVisible();
  await expect(page.locator("#backwrite")).toBeChecked();
  await expect(page.locator("#battlesEnabled")).toBeChecked();
  await shoot(page, "config");

  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  if (height > 1080) await shoot(page, "config-full", true);
});

test("config-advanced", async ({ page }) => {
  await seedConfig(page, { customSquares: customSquares() });
  await page.goto("/advanced-mode");
  const list = page.locator(".max-h-\\[60vh\\]");
  await expect(list.locator("select")).toHaveCount(NUM_SQUARES - 2);
  // Oltre le prime righe: si vedono sfide e movimenti +2/-3
  await list.evaluate((el) => {
    el.scrollTop = 4 * 57;
  });
  await shoot(page, "config-advanced");
});

test("custom-decks", async ({ page }) => {
  await seedConfig(page);
  await page.goto("/custom-decks");
  await expect(page.locator("#deck")).toHaveValue("quiz");
  await page
    .getByLabel("Domanda 1", { exact: true })
    .fill("Come ti presenti a un colloquio di lavoro?");
  await page
    .getByLabel("Risposta 1", { exact: true })
    .fill("Puntuale e in ordine");
  await shoot(page, "custom-decks");
});
