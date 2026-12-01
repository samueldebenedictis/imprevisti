import type { Page } from "@playwright/test";
import { FACES_CODE_INVALID } from "@/app/texts";
import { Board } from "@/model/board";
import { Game } from "@/model/game";
import { Player } from "@/model/player";
import {
  BackWriteSquare,
  DictationDrawSquare,
  EmotionVideoSquare,
  FaceEmotionSquare,
  MimeSquare,
  MoveSquare,
  MusicEmotionSquare,
  PhysicalTestSquare,
  QuizSquare,
  Square,
  WhatWouldYouDoSquare,
} from "@/model/square";
import { expect, test } from "../app/fixtures";
import { GamePage } from "../app/pages/game-page";
import { HomePage } from "../app/pages/home-page";
import { addZustandInitScript } from "../app/zustand";
import {
  faceVariants,
  freezeVideosOnLastFrame,
  hasFacePhoto,
  routeFacePhoto,
} from "./face-photos";
import FEEDBACK_DASHBOARD_FIXTURE from "./feedback-dashboard-fixture";

const VIEWPORT = { width: 1920, height: 1080 };

/**
 * Replaces Math.random with a seeded LCG so that deck shuffles and dice rolls
 * always produce the same sequence, making screenshots deterministic.
 */
async function seedRandom(page: Page, seed = 42) {
  await page.addInitScript((s: number) => {
    let state = s;
    Math.random = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }, seed);
}

test("screenshot-home", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.addInitScript(() => sessionStorage.removeItem("gameMode"));
  await page.goto("/");

  await expect(
    page.getByRole("button", { name: /Schermo singolo/ }),
  ).toBeVisible();
  await expect(page).toHaveScreenshot("home.png", { fullPage: true });
});

test("screenshot-home-filled", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.addInitScript(() => sessionStorage.removeItem("gameMode"));
  await page.goto("/");
  const homePage = new HomePage(page);

  await homePage.selectSingleMode();

  await homePage.playersNumber.clear();
  await homePage.playersNumber.pressSequentially("3");
  await homePage.playerName(1).pressSequentially("Alice");
  await homePage.playerName(2).pressSequentially("Bob");
  await homePage.playerName(3).pressSequentially("Carol");
  await homePage.squaresNumber.clear();
  await homePage.squaresNumber.pressSequentially("20");

  await expect(page).toHaveScreenshot("home-filled.png", { fullPage: true });
});

// Finestra all'avvio con "Indovina l'emozione": codice dell'educatore e disclaimer FACES
test("screenshot-faces-setup-modal", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.addInitScript(() => sessionStorage.removeItem("gameMode"));
  // Nessun codice vero: il server risponde come a un codice già usato
  await page.route("**/api/faces/access", (route) =>
    route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({ granted: false, error: "invalid-code" }),
    }),
  );
  await page.goto("/");
  const homePage = new HomePage(page);

  await homePage.selectSingleMode();
  await homePage.playerName(1).pressSequentially("Alice");
  await homePage.playerName(2).pressSequentially("Bob");
  await homePage.submit.click();

  await expect(homePage.facesDeclineButton).toBeVisible();
  await expect(homePage.facesSetupModal).toHaveScreenshot(
    "faces-setup-modal.png",
  );

  await page.getByLabel("Codice dell'educatore").fill("K7PM3XQ2");
  await page.getByRole("button", { name: "Accetto" }).click();
  await expect(page.getByText(FACES_CODE_INVALID)).toBeVisible();
  await expect(homePage.facesSetupModal).toHaveScreenshot(
    "faces-setup-modal-invalid.png",
  );
});

// Pagina degli educatori che genera i codici monouso
test("screenshot-faces-codes", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.addInitScript(() => sessionStorage.clear());
  await page.route("**/api/faces/codes", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        code: "K7PM3XQ2",
        expiresAt: Date.UTC(2026, 10, 13, 9, 30),
      }),
    }),
  );
  await page.goto("/educatore/codice");
  await page.getByLabel("Codice di accesso educatori").fill("test-secret");
  await page.getByRole("button", { name: "Genera un codice" }).click();

  await expect(page.getByTestId("faces-code")).toHaveText("K7PM-3XQ2");
  await expect(page).toHaveScreenshot("faces-codes.png", { fullPage: true });
});

test("screenshot-advanced-mode", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.addInitScript(() => sessionStorage.removeItem("gameMode"));
  await page.goto("/");
  const homePage = new HomePage(page);

  await homePage.selectSingleMode();
  await homePage.advancedModeButton.click();

  await expect(page).toHaveScreenshot("advanced-mode.png", { fullPage: true });
});

/**
 * Tabellone con tutti i tipi di casella, alternati a caselle normali come in
 * una partita vera: la figura della tesi mostra i colori per tipologia.
 */
const SPECIAL_SQUARES: Record<number, (id: number) => Square> = {
  2: (id) => new QuizSquare(id),
  4: (id) => new MimeSquare(id),
  6: (id) => new MoveSquare(id, 2),
  8: (id) => new FaceEmotionSquare(id),
  10: (id) => new WhatWouldYouDoSquare(id),
  12: (id) => new BackWriteSquare(id),
  13: (id) => new MoveSquare(id, -3),
  15: (id) => new MusicEmotionSquare(id),
  17: (id) => new PhysicalTestSquare(id),
  19: (id) => new EmotionVideoSquare(id),
  21: (id) => new DictationDrawSquare(id),
  22: (id) => new MoveSquare(id, -2),
};

test("screenshot-game-board", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const squares = Array.from(
    { length: 25 },
    (_, i) => SPECIAL_SQUARES[i]?.(i) ?? new Square(i),
  );
  const players = ["Alice", "Bob", "Carol"].map(
    (name, i) => new Player(i, name),
  );
  const board = new Board(squares, players);
  const game = new Game(board);

  const gameData = game.toJSON();
  gameData.board.playersPosition[0].position = 5;
  gameData.board.playersPosition[1].position = 3;
  gameData.board.playersPosition[2].position = 7;

  const gamePage = new GamePage(page);
  await seedRandom(page);
  await addZustandInitScript(gamePage.page, gameData);
  await page.goto("/game");

  // Il dado compare dopo "Gioca un turno"
  await gamePage.playTurnButton.click();
  await gamePage.rollDiceButton.waitFor();

  await expect(page).toHaveScreenshot("game-board.png", { fullPage: true });
});

test("screenshot-dice-roll", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const squares = Array.from({ length: 25 }, (_, i) => new Square(i));
  const players = ["Alice", "Bob"].map((name, i) => new Player(i, name));
  const board = new Board(squares, players);
  const game = new Game(board);

  const gameData = game.toJSON();
  gameData.board.playersPosition[0].position = 3;
  gameData.board.playersPosition[1].position = 1;

  const gamePage = new GamePage(page);
  await seedRandom(page);
  await addZustandInitScript(gamePage.page, gameData);
  await page.goto("/game");

  await gamePage.playTurnButton.click();
  await gamePage.rollDiceButton.waitFor();

  await expect(page).toHaveScreenshot("dice-roll.png", { fullPage: true });
});

test("screenshot-quiz-modal-answer", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const gamePage = new GamePage(page);
  await page.goto(
    "/storybook/iframe.html?id=example-turnresultmodal--quiz-scenario&viewMode=story",
  );

  await expect(gamePage.turnResultFullModal).toBeVisible();
  await expect(gamePage.turnResultFullModal).toHaveScreenshot("quiz-modal.png");

  await gamePage.quizShowAnswerButton.click();

  await expect(gamePage.turnResultFullModal).toHaveScreenshot(
    "quiz-modal-answer.png",
  );
});

test("screenshot-mime-modal-topic", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const gamePage = new GamePage(page);
  await page.goto(
    "/storybook/iframe.html?id=example-turnresultmodal--mime-scenario&viewMode=story",
  );

  await expect(gamePage.turnResultFullModal).toBeVisible();
  await expect(gamePage.turnResultFullModal).toHaveScreenshot("mime-modal.png");

  await gamePage.mimeShowTopicButton.click();

  await expect(gamePage.turnResultFullModal).toHaveScreenshot(
    "mime-modal-topic.png",
  );
});

test("screenshot-backwrite-modal", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const gamePage = new GamePage(page);
  await page.goto(
    "/storybook/iframe.html?id=example-turnresultmodal--back-write-scenario&viewMode=story",
  );

  await expect(gamePage.turnResultFullModal).toBeVisible();
  await expect(gamePage.turnResultFullModal).toHaveScreenshot(
    "backwrite-modal.png",
  );
});

test("screenshot-backwrite-modal-word", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const gamePage = new GamePage(page);
  await page.goto(
    "/storybook/iframe.html?id=example-turnresultmodal--back-write-scenario&viewMode=story",
  );

  await expect(gamePage.turnResultFullModal).toBeVisible();
  await gamePage.backwriteShowWordButton.click();

  await expect(gamePage.turnResultFullModal).toHaveScreenshot(
    "backwrite-modal-word.png",
  );
});

test("screenshot-dictation-draw-modal", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const gamePage = new GamePage(page);
  await page.goto(
    "/storybook/iframe.html?id=example-turnresultmodal--dictation-draw-scenario&viewMode=story",
  );

  await expect(gamePage.turnResultFullModal).toBeVisible();
  await expect(gamePage.turnResultFullModal).toHaveScreenshot(
    "dictation-draw-modal.png",
  );
});

test("screenshot-dictation-draw-modal-image", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const gamePage = new GamePage(page);
  await page.goto(
    "/storybook/iframe.html?id=example-turnresultmodal--dictation-draw-scenario&viewMode=story",
  );

  await expect(gamePage.turnResultFullModal).toBeVisible();
  await gamePage.dictationDrawShowImageButton.click();

  await expect(gamePage.turnResultFullModal).toHaveScreenshot(
    "dictation-draw-modal-image.png",
  );
});

// La storia FaceEmotionScenario usa la carta "donna-giovane-felicità-a"
for (const variant of faceVariants("140_y_f_h_a.jpg")) {
  test(`screenshot-face-emotion-modal-answer${variant.suffix}`, async ({
    page,
  }) => {
    test.skip(
      !!variant.photo && !hasFacePhoto(variant.photo),
      "foto FACES non disponibile in private/faces",
    );
    await page.setViewportSize(VIEWPORT);
    await routeFacePhoto(page, variant);
    const gamePage = new GamePage(page);
    await page.goto(
      "/storybook/iframe.html?id=example-turnresultmodal--face-emotion-scenario&viewMode=story",
    );

    await expect(gamePage.turnResultFullModal).toBeVisible();
    await expect(gamePage.turnResultFullModal).toHaveScreenshot(
      `face-emotion-modal${variant.suffix}.png`,
    );

    await gamePage.faceEmotionShowAnswerButton.click();

    await expect(gamePage.turnResultFullModal).toHaveScreenshot(
      `face-emotion-modal-answer${variant.suffix}.png`,
    );
  });
}

// La storia EmotionVideoScenario usa la carta "donna-giovane-felicità-video"
for (const variant of faceVariants("140_y_f_n_h.mp4")) {
  test(`screenshot-emotion-video-modal-answer${variant.suffix}`, async ({
    page,
  }) => {
    test.skip(
      !!variant.photo && !hasFacePhoto(variant.photo),
      "clip FACES non disponibile in private/faces",
    );
    await page.setViewportSize(VIEWPORT);
    await routeFacePhoto(page, variant);
    const gamePage = new GamePage(page);
    await page.goto(
      "/storybook/iframe.html?id=example-turnresultmodal--emotion-video-scenario&viewMode=story",
    );

    await expect(gamePage.turnResultFullModal).toBeVisible();
    await freezeVideosOnLastFrame(page);
    await expect(gamePage.turnResultFullModal).toHaveScreenshot(
      `emotion-video-modal${variant.suffix}.png`,
    );

    await gamePage.emotionVideoShowAnswerButton.click();

    await expect(gamePage.turnResultFullModal).toHaveScreenshot(
      `emotion-video-modal-answer${variant.suffix}.png`,
    );
  });
}

test("screenshot-music-emotion-modal", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const gamePage = new GamePage(page);
  await page.goto(
    "/storybook/iframe.html?id=example-turnresultmodal--music-emotion-scenario&viewMode=story",
  );

  await expect(gamePage.turnResultFullModal).toBeVisible();
  await expect(gamePage.turnResultFullModal).toHaveScreenshot(
    "music-emotion-modal.png",
  );
});

test("screenshot-physical-test-modal", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const gamePage = new GamePage(page);
  await page.goto(
    "/storybook/iframe.html?id=example-turnresultmodal--physical-test-scenario&viewMode=story",
  );

  await expect(gamePage.turnResultFullModal).toBeVisible();
  await expect(gamePage.turnResultFullModal).toHaveScreenshot(
    "physical-test-modal.png",
  );
});

test("screenshot-what-would-you-do-modal", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const gamePage = new GamePage(page);
  await page.goto(
    "/storybook/iframe.html?id=example-turnresultmodal--what-would-you-do-scenario&viewMode=story",
  );

  await expect(gamePage.turnResultFullModal).toBeVisible();
  await expect(gamePage.turnResultFullModal).toHaveScreenshot(
    "what-would-you-do-modal.png",
  );
});

test("screenshot-skip-turn-modal", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const squares = Array.from({ length: 25 }, (_, i) => new Square(i));
  const players = ["Alice", "Bob"].map((name, i) => new Player(i, name));
  const board = new Board(squares, players);
  const game = new Game(board);
  players[0].skipNextTurn();

  const gameData = game.toJSON();
  gameData.board.playersPosition[0].position = 3;
  gameData.board.playersPosition[1].position = 1;

  const gamePage = new GamePage(page);
  await seedRandom(page);
  await addZustandInitScript(gamePage.page, gameData);
  await page.goto("/game");

  await gamePage.playTurnButton.click();
  await gamePage.skipTurnButton.waitFor();

  await expect(page).toHaveScreenshot("skip-turn-modal.png", {
    fullPage: true,
  });
});

test("screenshot-end-game", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const squares = Array.from({ length: 10 }, (_, i) => new Square(i));
  const players = ["Alice", "Bob"].map((name, i) => new Player(i, name));
  const board = new Board(squares, players);
  const game = new Game(board);

  const gameData = game.toJSON();
  gameData.board.playersPosition[0].position = 8;
  gameData.board.playersPosition[1].position = 8;

  const gamePage = new GamePage(page);
  await seedRandom(page);
  await addZustandInitScript(gamePage.page, gameData);
  await page.goto("/game");

  await gamePage.playTurnButton.click();
  await gamePage.rollDiceButton.waitFor();
  await gamePage.rollDiceButton.click();

  expect(await gamePage.getWinner()).toMatch(/Alice|Bob/);

  await page.waitForTimeout(1000);
  // Chiude il pannello del dado: compare l'overlay di fine partita
  await gamePage.continueButton.click();
  await page.getByRole("heading", { name: "Fine partita!" }).waitFor();

  await expect(page).toHaveScreenshot("end-game.png", { fullPage: true });
});

test("screenshot-feedback", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.goto("/feedback");

  await expect(page).toHaveScreenshot("feedback.png", { fullPage: true });
});

/** Compilazione di esempio di ciascun passo del modulo feedback, in ordine. */
const FEEDBACK_STEPS: ((page: Page) => Promise<void>)[] = [
  async (page) => {
    const selectElements = page.locator("select");
    await selectElements.nth(0).selectOption("docente");
    await selectElements.nth(1).selectOption("digitale");
    await selectElements.nth(2).selectOption("singolo");
  },
  async (page) => {
    const susAnswers = [4, 2, 5, 1, 4, 2, 5, 1, 4, 2];
    for (const [i, value] of susAnswers.entries()) {
      await page.locator(`input[name="sus${i + 1}"][value="${value}"]`).check();
    }
  },
  async (page) => {
    await page.locator('input[name="digitalVsPhysical"][value="4"]').check();
    await page.locator('input[name="gameplayClarity"][value="5"]').check();
    await page.locator('input[name="graphics"][value="4"]').check();
    await page.locator('input[name="enjoyment"][value="5"]').check();
    await page.locator('input[name="funLevel"][value="5"]').check();
  },
  async (page) => {
    await page
      .getByRole("textbox", { name: "Cosa ha funzionato bene?" })
      .fill("I ragazzi si sono divertiti con le sfide di mimo.");
    await page
      .getByRole("textbox", { name: "Cosa ha funzionato male?" })
      .fill("Alcune domande del quiz erano difficili.");
    await page
      .getByRole("textbox", { name: "Suggerimenti per miglioramenti" })
      .fill("Aggiungere altre carte.");
    await page.locator("select#autismIdentification").selectOption("no");
  },
];

/**
 * Opens the feedback form and fills the steps before `step` (1-based),
 * leaving the form on `step`, still empty.
 */
async function fillFeedbackUntil(page: Page, step: number) {
  const next = page.getByRole("button", { name: "Avanti", exact: true });
  await page.goto("/feedback");

  for (let i = 0; i < step - 1; i++) {
    await FEEDBACK_STEPS[i](page);
    await next.click();
  }

  // Dopo la compilazione la pagina può restare scrollata: nello screenshot
  // fullPage l'header fisso comparirebbe a metà. Si torna in cima e si
  // toglie il focus dall'ultimo elemento usato.
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
}

test("screenshot-feedback-sus", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await fillFeedbackUntil(page, 2);
  await expect(page.getByText("Passo 2 di 4")).toBeVisible();

  await expect(page).toHaveScreenshot("feedback-sus.png", { fullPage: true });
});

test("screenshot-feedback-ratings", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await fillFeedbackUntil(page, 3);
  await expect(page.getByText("Passo 3 di 4")).toBeVisible();

  await expect(page).toHaveScreenshot("feedback-ratings.png", {
    fullPage: true,
  });
});

test("screenshot-feedback-other", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await fillFeedbackUntil(page, 4);
  await expect(page.getByText("Passo 4 di 4")).toBeVisible();

  await expect(page).toHaveScreenshot("feedback-other.png", {
    fullPage: true,
  });
});

test("screenshot-feedback-thanks", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);

  // L'invio è intercettato: nessuna risposta finisce nel database reale
  await page.route("**/api/feedback", async (route, request) => {
    if (request.method() === "POST") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    } else {
      await route.continue();
    }
  });

  await fillFeedbackUntil(page, 4);
  await FEEDBACK_STEPS[3](page);
  await page.getByRole("button", { name: "Invia" }).click();
  await expect(
    page.getByRole("heading", { name: "Grazie per il feedback!" }),
  ).toBeVisible();

  await expect(page).toHaveScreenshot("feedback-thanks.png", {
    fullPage: true,
  });
});

test("screenshot-feedback-dashboard", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);

  await page.route("**/api/feedback**", async (route, request) => {
    if (request.method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(FEEDBACK_DASHBOARD_FIXTURE),
      });
    } else {
      await route.continue();
    }
  });

  await page.goto("/admin/feedback");
  await page.getByLabel("Codice di accesso").fill("test-secret");
  await page.getByRole("button", { name: "Accedi" }).click();

  await expect(page.getByText("Punteggio SUS medio")).toBeVisible();
  await expect(page.getByText("8 risposte")).toBeVisible();
  await expect(page).toHaveScreenshot("feedback-dashboard.png", {
    fullPage: true,
  });
});

test("screenshot-menu", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  const squares = Array.from({ length: 25 }, (_, i) => new Square(i));
  const players = ["Alice", "Bob"].map((name, i) => new Player(i, name));
  const board = new Board(squares, players);
  const game = new Game(board);

  const gamePage = new GamePage(page);
  await seedRandom(page);
  await addZustandInitScript(gamePage.page, game.toJSON());
  await page.goto("/game");

  await page.getByRole("button", { name: "MENU", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(2);

  await expect(page.getByRole("dialog").last()).toHaveScreenshot("menu.png");
});
