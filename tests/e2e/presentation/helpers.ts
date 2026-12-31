import type { Page } from "@playwright/test";

// Parti comuni degli screenshot per la presentazione: stesse impostazioni
// di presentation.spec.ts (telefono, tabellone, giocatori, sessione).

export const OUT = "screenshots-presentazione";
export const SESSION_ID = "AULA42";

export const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};
export const BOARD = {
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 2,
};

export const PLAYERS = [
  { id: "0", name: "Alice", pawn: { color: "red", shape: "hexagon" } },
  { id: "1", name: "Bob", pawn: { color: "blue", shape: "rounded" } },
  { id: "2", name: "Carol", pawn: { color: "green", shape: "pill" } },
];

/** Casella del tabellone: un tipo, oppure un movimento con il suo valore. */
export type SquareSpec = string | { move: number };

/**
 * Stato di gioco serializzato (GameJSON) con le pedine nelle posizioni date.
 * Prima e ultima casella sono sempre normali.
 */
export function gameState(squares: SquareSpec[], positions: number[]) {
  const n = squares.length;
  return {
    board: {
      squares: squares.map((spec, i) => {
        if (i === 0 || i === n - 1) return { number: i, type: "normal" };
        return typeof spec === "string"
          ? { number: i, type: spec }
          : { number: i, type: "move", moveValue: spec.move };
      }),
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

export function session(overrides: Record<string, unknown> = {}) {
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

// Prima GET: lo stato. Long-polling (?since=) interrotto: il client riprova
// dopo 2 s, così la rete si ferma e networkidle arriva.
export async function mockSession(page: Page, data: Record<string, unknown>) {
  await page.route(`**/api/sessions/${SESSION_ID}**`, (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== "GET" || url.searchParams.has("since"))
      return route.abort();
    return route.fulfill({ json: data });
  });
}

// Telefoni: solo lo schermo (fullPage false). Tabellone: pagina intera.
export async function shoot(page: Page, name: string, fullPage = true) {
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

/** Il tabellone si apre come host della partita. */
export async function asHost(page: Page) {
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));
}
