import { type Page, test } from "@playwright/test";

// Screenshot ad alta risoluzione per la presentazione (non per i test):
// una sola partita multi-dispositivo, simulata come in
// tests/e2e/video/screenshots-multiplayer.spec.ts.

const OUT = "screenshots-presentazione";
const SESSION_ID = "AULA42";
const MIME_THEME = "Fare una passeggiata sotto la pioggia";

const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};
const BOARD = {
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 2,
};

const PLAYERS = [
  { id: "0", name: "Alice", pawn: { color: "red", shape: "hexagon" } },
  { id: "1", name: "Bob", pawn: { color: "blue", shape: "rounded" } },
  { id: "2", name: "Carol", pawn: { color: "green", shape: "pill" } },
];

// Stesso tabellone di makeGameState nello spec multiplayer: la casella 4 è un Mimo
const SQUARE_TYPES = [
  "normal",
  "normal",
  "quiz",
  "normal",
  "mime",
  "normal",
  "normal",
  "backwrite",
  "normal",
  "face-emotion",
  "normal",
  "normal",
  "music-emotion",
  "normal",
  "physical-test",
  "normal",
  "what-would-you-do",
  "normal",
  "dictation-draw",
  "normal",
];

function gameState(positions: number[]) {
  const n = SQUARE_TYPES.length;
  return {
    board: {
      squares: SQUARE_TYPES.map((type, i) => ({
        number: i,
        type: i === 0 || i === n - 1 ? "normal" : type,
      })),
      playersPosition: PLAYERS.map((p, i) => ({
        playerId: Number(p.id),
        position: positions[i],
      })),
    },
    players: PLAYERS.map((p) => ({
      id: Number(p.id),
      name: p.name,
      turnsToSkip: 0,
      pawn: p.pawn,
    })),
    currentTurn: 0,
    currentRound: 3,
    gameEnded: false,
  };
}

function session(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: SESSION_ID,
    players: PLAYERS,
    started: false,
    gameState: null,
    currentPlayerId: null,
    pendingAction: null,
    diceResult: null,
    lastMoveInfo: null,
    gameOver: null,
    updatedAt: Date.now(),
    createdAt: Date.now(),
    ...overrides,
  };
}

// Turno di Alice dalla casella 1: lancia 3 e arriva sul Mimo (casella 4)
const ALICE_TURN = session({
  started: true,
  gameState: gameState([1, 3, 6]),
  currentPlayerId: "0",
});
const ALICE_MIME = session({
  started: true,
  gameState: gameState([4, 3, 6]),
  currentPlayerId: "0",
  diceResult: 3,
  pendingAction: {
    type: "mime",
    card: { cardTitle: MIME_THEME, cardText: "" },
    actorPlayerId: "0",
    targetPlayerId: null,
  },
});

// Prima GET: lo stato. Long-polling (?since=) interrotto: il client riprova
// dopo 2 s, così la rete si ferma e networkidle arriva.
async function mockSession(page: Page, data: Record<string, unknown>) {
  await page.route(`**/api/sessions/${SESSION_ID}**`, (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== "GET" || url.searchParams.has("since"))
      return route.abort();
    return route.fulfill({ json: data });
  });
}

// Telefoni: solo lo schermo (le pagine giocatore hanno min-h-screen più
// header e margini, quindi qualche pixel vuoto in più che le renderebbe
// più alte della pagina di ingresso). Tabellone: pagina intera.
async function shoot(page: Page, name: string, fullPage = true) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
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

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));
});

test.describe("telefono", () => {
  test.use(PHONE);

  // Home da telefono: invito a scansionare il QR code del tabellone
  test("phone-home", async ({ page }) => {
    await page.goto("/");
    await page.getByText("scansiona il QR code").waitFor();
    await shoot(page, "phone-home", false);
  });

  test("phone-join", async ({ page }) => {
    await mockSession(page, session({ players: PLAYERS.slice(0, 2) }));
    await page.goto(`/join/${SESSION_ID}`);
    await page.getByLabel("Il tuo nome").fill("Carol");
    await page.locator('label[title="verde"]').tap();
    await page.locator('label[title="capsula"]').tap();
    await shoot(page, "phone-join", false);
  });

  test("phone-turn", async ({ page }) => {
    await mockSession(page, ALICE_TURN);
    await page.goto(`/player/${SESSION_ID}/0`);
    await page.getByRole("button", { name: "Lancia il dado" }).waitFor();
    await shoot(page, "phone-turn", false);
  });

  test("phone-mime", async ({ page }) => {
    await mockSession(page, ALICE_MIME);
    await page.goto(`/player/${SESSION_ID}/0`);
    const theme = page.getByText(MIME_THEME).first();
    await theme.waitFor();
    // Tema più semplice per la presentazione
    await theme.evaluate((el) => {
      el.textContent = "Gatto";
    });
    await shoot(page, "phone-mime", false);
  });

  // Stesso momento di phone-mime, dal telefono di Bob: il tema non si vede
  test("phone-mime-other", async ({ page }) => {
    await mockSession(page, ALICE_MIME);
    await page.goto(`/player/${SESSION_ID}/1`);
    await page.getByText("sta eseguendo un'azione").waitFor();
    await shoot(page, "phone-mime-other", false);
  });
});

test.describe("tabellone", () => {
  test.use(BOARD);

  test("host-lobby", async ({ page }) => {
    await mockSession(page, session());
    await page.goto(`/multiplayer/${SESSION_ID}`);
    await page.getByText("Carol").waitFor();
    await shoot(page, "host-lobby");
  });

  test("host-mime", async ({ page }) => {
    await mockSession(page, ALICE_MIME);
    await page.goto(`/multiplayer/${SESSION_ID}`);
    await page.getByRole("button", { name: "Mostra soluzione" }).waitFor();
    await shoot(page, "host-mime");
  });

  test("host-board", async ({ page }) => {
    await mockSession(page, ALICE_TURN);
    await page.goto(`/multiplayer/${SESSION_ID}`);
    await page.getByText("Carol").first().waitFor();
    await shoot(page, "host-board");
  });
});
