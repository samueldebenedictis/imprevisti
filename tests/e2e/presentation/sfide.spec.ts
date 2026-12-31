import { test } from "@playwright/test";
import {
  asHost,
  BOARD,
  gameState,
  mockSession,
  PHONE,
  type SquareSpec,
  session,
  shoot,
} from "./helpers";

// Screenshot delle sfide per la presentazione (non per i test): per ogni
// sfida lo stesso momento sul tabellone (host-<sfida>) e sul telefono di
// chi la esegue (phone-<sfida>). Alice è di turno e ha appena lanciato.
// Battaglia e movimento: solo tabellone (il telefono non mostra niente di utile).

// Tabellone dedicato: come quello di presentation.spec.ts, più due caselle
// movimento (+2 alla 11, -3 alla 17)
const SQUARES: SquareSpec[] = [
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
  { move: 2 },
  "music-emotion",
  "normal",
  "physical-test",
  "normal",
  "what-would-you-do",
  { move: -3 },
  "dictation-draw",
  "normal",
];

const BOB = 3;
const CAROL = 6;

/**
 * Alice arriva sulla casella `square` con il lancio `dice`; `action` è la
 * pendingAction (come la costruisce toPendingAction in src/lib/pending-action.ts).
 */
function aliceOn(
  square: number,
  dice: number,
  action: Record<string, unknown> | null,
  positions = [square, BOB, CAROL],
) {
  return session({
    started: true,
    gameState: gameState(SQUARES, positions),
    currentPlayerId: "0",
    diceResult: dice,
    lastMoveInfo: {
      actorPlayerId: "0",
      diceResult: dice,
      squareNumber: positions[0],
      squareType: action?.type ?? "normal",
      rolledAt: Date.now(),
    },
    pendingAction: action,
  });
}

// Sfide con carta: tabellone con la finestra aperta, telefono di Alice
const CHALLENGES = [
  {
    name: "spalle",
    // Alice ha già scelto Bob, che indovina la parola scritta sulla schiena
    state: aliceOn(7, 4, {
      type: "backwrite",
      card: { cardTitle: "Sole", cardText: "" },
      actorPlayerId: "0",
      targetPlayerId: "1",
    }),
    phoneText: "Sole",
  },
  {
    name: "disegno",
    // Alice descrive l'immagine, Bob disegna
    state: aliceOn(18, 3, {
      type: "dictation-draw",
      card: {
        topic: { cardTitle: "Casa", cardText: "" },
        imageUrl: "/images/dictation-draw/house.svg",
      },
      actorPlayerId: "0",
      targetPlayerId: "1",
    }),
    phoneText: "Casa",
  },
  {
    name: "quiz",
    state: aliceOn(2, 2, {
      type: "quiz",
      card: {
        cardTitle: "Come si chiama il posto dove si comprano medicine?",
        cardText: "La farmacia",
      },
      actorPlayerId: "0",
    }),
    phoneText: "Come si chiama il posto dove si comprano medicine?",
  },
  {
    name: "cosafaresti",
    state: aliceOn(16, 5, {
      type: "what-would-you-do",
      card: {
        cardTitle:
          "Cosa faresti se un amico ti chiedesse di prestargli 10 euro?",
        cardText: "",
      },
      actorPlayerId: "0",
    }),
    phoneText: "Cosa faresti se un amico ti chiedesse di prestargli 10 euro?",
  },
  {
    name: "test",
    state: aliceOn(14, 4, {
      type: "physical-test",
      card: { cardTitle: "Stai su un piede per 10 secondi", cardText: "" },
      actorPlayerId: "0",
    }),
    phoneText: "Stai su un piede per 10 secondi",
  },
];

// Battaglia: Alice raggiunge Bob sulla casella 8 (battlePendingAction)
const BATTLE = aliceOn(
  8,
  3,
  {
    type: "battle",
    card: null,
    actorPlayerId: "0",
    targetPlayerId: "1",
  },
  [8, 8, CAROL],
);

// Movimento: Alice lancia 4 dalla 7, arriva sulla 11 (+2) e finisce sulla 13.
// Nessuna finestra: il turno passa a Bob. lastMoveInfo è la casella finale,
// come la registra /roll.
const MOVE = session({
  started: true,
  gameState: { ...gameState(SQUARES, [13, BOB, CAROL]), currentTurn: 1 },
  currentPlayerId: "1",
  diceResult: 4,
  lastMoveInfo: {
    actorPlayerId: "0",
    diceResult: 4,
    squareNumber: 13,
    squareType: "normal",
    rolledAt: Date.now(),
  },
});

test.describe("tabellone", () => {
  test.use(BOARD);
  test.beforeEach(({ page }) => asHost(page));

  for (const c of CHALLENGES) {
    test(`host-${c.name}`, async ({ page }) => {
      await mockSession(page, c.state);
      await page.goto(`/multiplayer/${c.state.sessionId}`);
      await page.getByRole("button", { name: "Non riuscito" }).waitFor();
      await shoot(page, `host-${c.name}`);
    });
  }

  test("host-battaglia", async ({ page }) => {
    await mockSession(page, BATTLE);
    await page.goto(`/multiplayer/${BATTLE.sessionId}`);
    await page.getByText("chi ha vinto?").waitFor();
    await shoot(page, "host-battaglia");
  });

  test("host-movimento", async ({ page }) => {
    await mockSession(page, MOVE);
    await page.goto(`/multiplayer/${MOVE.sessionId}`);
    await page.getByText("Alice ha tirato 4").waitFor();
    await shoot(page, "host-movimento");
  });
});

test.describe("telefono", () => {
  test.use(PHONE);

  for (const c of CHALLENGES) {
    test(`phone-${c.name}`, async ({ page }) => {
      await mockSession(page, c.state);
      await page.goto(`/player/${c.state.sessionId}/0`);
      await page.getByText(c.phoneText, { exact: true }).first().waitFor();
      await shoot(page, `phone-${c.name}`, false);
    });
  }

  // phone-battaglia: il telefono mostra solo "Battaglia" (la scelta
  // sasso/carta/forbici si fa a voce), quindi niente screenshot.
});
