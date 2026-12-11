import { expect, type Page, test } from "@playwright/test";
import {
  type FaceVariant,
  faceVariants,
  freezeVideosOnLastFrame,
  hasFacePhoto,
  routeFacePhoto,
} from "./face-photos";

async function seedRandom(page: Page, seed = 42) {
  await page.addInitScript((s: number) => {
    let state = s;
    Math.random = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }, seed);
}

const VIEWPORT_DESKTOP = { width: 1920, height: 1080 };
const VIEWPORT_MOBILE = { width: 390, height: 844 };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeGameState(
  players: { id: number; name: string }[],
  positions: number[] = [],
  numSquares = 20,
) {
  const squareTypes = [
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

  return {
    board: {
      squares: Array.from({ length: numSquares }, (_, i) => ({
        number: i,
        type:
          i === 0 || i === numSquares - 1
            ? "normal"
            : (squareTypes[i] ?? "normal"),
      })),
      playersPosition: players.map((p, idx) => ({
        playerId: p.id,
        position: positions[idx] ?? 0,
      })),
    },
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      turnsToSkip: 0,
    })),
    currentTurn: 0,
    currentRound: 3,
    gameEnded: false,
  };
}

function baseSession(
  sessionId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    sessionId,
    players: [] as { id: string; name: string }[],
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

async function mockSession(
  page: Page,
  sessionId: string,
  data: Record<string, unknown>,
) {
  await page.route(`**/api/sessions/${sessionId}**`, async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: data });
    } else {
      await route.continue();
    }
  });
}

// ---------------------------------------------------------------------------
// Mode selection — schermata home
// ---------------------------------------------------------------------------

test("screenshot-mode-selection", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  // Clear sessionStorage so the mode-selection panel is shown
  await page.addInitScript(() => sessionStorage.removeItem("gameMode"));
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: /Schermo singolo/ }),
  ).toBeVisible();
  await expect(page).toHaveScreenshot("mode-selection.png", { fullPage: true });
});

test("screenshot-home-single-filled", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => sessionStorage.removeItem("gameMode"));
  await page.goto("/");
  await page.getByRole("button", { name: /Schermo singolo/ }).click();
  // Fill in some player names for a realistic screenshot
  await page.getByLabel("Numero di giocatori:").clear();
  await page.getByLabel("Numero di giocatori:").pressSequentially("3");
  await page.getByLabel("Nome giocatore 1:").pressSequentially("Alice");
  await page.getByLabel("Nome giocatore 2:").pressSequentially("Bob");
  await page.getByLabel("Nome giocatore 3:").pressSequentially("Carol");
  await expect(page).toHaveScreenshot("home-single-filled.png", {
    fullPage: true,
  });
});

test("screenshot-home-multi-config", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => sessionStorage.removeItem("gameMode"));
  await page.goto("/");
  await page.getByRole("button", { name: /Multi-dispositivo/ }).click();
  await expect(page.getByText("Configura il tabellone")).toBeVisible();
  await expect(page).toHaveScreenshot("home-multi-config.png", {
    fullPage: true,
  });
});

// ---------------------------------------------------------------------------
// Multiplayer lobby — host
// ---------------------------------------------------------------------------

test("screenshot-multiplayer-lobby-empty", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));
  await seedRandom(page);
  await mockSession(page, "LOBBY0", baseSession("LOBBY0", { players: [] }));

  await page.goto("/multiplayer/LOBBY0");
  await expect(page.getByText("In attesa dei giocatori...")).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-lobby-empty.png", {
    fullPage: true,
  });
});

test("screenshot-multiplayer-lobby", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));
  await seedRandom(page);
  await mockSession(
    page,
    "LOBBY1",
    baseSession("LOBBY1", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
        { id: "2", name: "Carol" },
      ],
    }),
  );

  await page.goto("/multiplayer/LOBBY1");
  await expect(page.getByText("Alice")).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-lobby.png", {
    fullPage: true,
  });
});

// ---------------------------------------------------------------------------
// Multiplayer host — board durante la partita
// ---------------------------------------------------------------------------

test("screenshot-multiplayer-board", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
      { id: 2, name: "Carol" },
    ],
    [7, 4, 11],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "GAME01",
    baseSession("GAME01", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
        { id: "2", name: "Carol" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
    }),
  );

  await page.goto("/multiplayer/GAME01");
  // Wait for board to render
  await page
    .waitForSelector("[data-testid='board'], .board, table", { timeout: 5000 })
    .catch(() => {});
  // Wait for Alice in the sidebar
  await expect(page.getByText("Alice").first()).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-board.png", {
    fullPage: true,
  });
});

// ---------------------------------------------------------------------------
// Multiplayer host — azione quiz in corso
// ---------------------------------------------------------------------------

test("screenshot-multiplayer-quiz-host", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [3, 1],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "QUIZ01",
    baseSession("QUIZ01", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "quiz",
        card: {
          cardTitle: "Cosa si intende per empatia?",
          cardText:
            "La capacità di comprendere e condividere i sentimenti altrui.",
        },
        actorPlayerId: "0",
        targetPlayerId: null,
      },
    }),
  );

  await page.goto("/multiplayer/QUIZ01");
  await expect(page.getByText("Cosa si intende per empatia?")).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-quiz-host.png", {
    fullPage: true,
  });
});

test("screenshot-multiplayer-quiz-host-answer", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [3, 1],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "QUIZ02",
    baseSession("QUIZ02", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "quiz",
        card: {
          cardTitle: "Cosa si intende per empatia?",
          cardText:
            "La capacità di comprendere e condividere i sentimenti altrui.",
        },
        actorPlayerId: "0",
        targetPlayerId: null,
      },
    }),
  );

  await page.goto("/multiplayer/QUIZ02");
  await expect(page.getByText("Cosa si intende per empatia?")).toBeVisible();
  await page
    .getByRole("button", { name: /Mostra risposta|Mostra soluzione/ })
    .click();
  await expect(
    page.getByText(
      "La capacità di comprendere e condividere i sentimenti altrui.",
    ),
  ).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-quiz-host-answer.png", {
    fullPage: true,
  });
});

test("screenshot-multiplayer-quiz-player", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [3, 1],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "QUIZ03",
    baseSession("QUIZ03", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "quiz",
        card: {
          cardTitle: "Cosa si intende per empatia?",
          cardText:
            "La capacità di comprendere e condividere i sentimenti altrui.",
        },
        actorPlayerId: "0",
        targetPlayerId: null,
      },
    }),
  );

  await page.goto("/player/QUIZ03/0");
  await expect(page.getByText("Cosa si intende per empatia?")).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-quiz-player.png", {
    fullPage: true,
  });
});

// ---------------------------------------------------------------------------
// Multiplayer host — azione mimo in corso
// ---------------------------------------------------------------------------

test("screenshot-multiplayer-mime-host", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [2, 5],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "MIME01",
    baseSession("MIME01", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "mime",
        card: {
          cardTitle: "Mimo",
          cardText: "Fare una passeggiata sotto la pioggia",
        },
        actorPlayerId: "0",
        targetPlayerId: null,
      },
    }),
  );

  await page.goto("/multiplayer/MIME01");
  await expect(page.getByText("Alice").first()).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-mime-host.png", {
    fullPage: true,
  });
});

test("screenshot-multiplayer-mime-player", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [2, 5],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "MIME02",
    baseSession("MIME02", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "mime",
        card: {
          cardTitle: "Fare una passeggiata sotto la pioggia",
          cardText: "Fare una passeggiata sotto la pioggia",
        },
        actorPlayerId: "0",
        targetPlayerId: null,
      },
    }),
  );

  await page.goto("/player/MIME02/0");
  await expect(
    page.getByText("Fare una passeggiata sotto la pioggia"),
  ).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-mime-player.png", {
    fullPage: true,
  });
});

// ---------------------------------------------------------------------------
// Multiplayer — azione Test fisico in corso (sfida condivisa: visibile a tutti)
// ---------------------------------------------------------------------------

test("screenshot-multiplayer-physical-test-host", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [4, 6],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "PHYS01",
    baseSession("PHYS01", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "physical-test",
        card: { cardTitle: "Fai 10 jumping jacks", cardText: "" },
        actorPlayerId: "0",
        targetPlayerId: null,
      },
    }),
  );

  await page.goto("/multiplayer/PHYS01");
  await expect(page.getByText("Fai 10 jumping jacks")).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-physical-test-host.png", {
    fullPage: true,
  });
});

test("screenshot-multiplayer-physical-test-player", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [4, 6],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "PHYS02",
    baseSession("PHYS02", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "physical-test",
        card: { cardTitle: "Fai 10 jumping jacks", cardText: "" },
        actorPlayerId: "0",
        targetPlayerId: null,
      },
    }),
  );

  await page.goto("/player/PHYS02/0");
  await expect(page.getByText("Fai 10 jumping jacks")).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-physical-test-player.png", {
    fullPage: true,
  });
});

// ---------------------------------------------------------------------------
// Multiplayer — azione Disegno dettato in corso (sfida privata: il tema e
// l'immagine compaiono solo sul dispositivo di chi descrive; l'host non li vede)
// ---------------------------------------------------------------------------

test("screenshot-multiplayer-dictation-draw-host", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_DESKTOP);
  await page.addInitScript(() => localStorage.setItem("hostToken", "host-tok"));

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [8, 2],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "DRAW01",
    baseSession("DRAW01", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "dictation-draw",
        card: {
          topic: {
            cardTitle: "Casa",
            cardText: "Una semplice casa con tetto e porta",
          },
          imageUrl: "/images/dictation-draw/house.svg",
        },
        actorPlayerId: "0",
        targetPlayerId: "1",
      },
    }),
  );

  await page.goto("/multiplayer/DRAW01");
  await expect(page.getByText("Alice").first()).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-dictation-draw-host.png", {
    fullPage: true,
  });
});

test("screenshot-multiplayer-dictation-draw-player", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [8, 2],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "DRAW02",
    baseSession("DRAW02", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "dictation-draw",
        card: {
          topic: {
            cardTitle: "Casa",
            cardText: "Una semplice casa con tetto e porta",
          },
          imageUrl: "/images/dictation-draw/house.svg",
        },
        actorPlayerId: "0",
        targetPlayerId: "1",
      },
    }),
  );

  await page.goto("/player/DRAW02/0");
  await expect(page.getByText("Casa")).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-dictation-draw-player.png", {
    fullPage: true,
  });
});

// ---------------------------------------------------------------------------
// Multiplayer — restanti sfide: per ognuna lo schermo dell'host (tabellone) e
// quello del giocatore attivo (smartphone). Nelle sfide private (Parole alle
// spalle, Indovina l'emozione, Emozioni in movimento) la carta compare solo sul dispositivo
// del giocatore; l'host non la vede.
// ---------------------------------------------------------------------------

const CHALLENGES: {
  name: string;
  sessionId: string;
  positions: number[];
  pendingAction: Record<string, unknown>;
  /** Testo che compare sul dispositivo del giocatore quando la pagina è pronta */
  playerText: string;
  /** Foto FACES della carta: genera anche la versione "-faces" degli screenshot */
  facePhoto?: string;
}[] = [
  {
    name: "backwrite",
    sessionId: "BACK0",
    positions: [7, 2],
    pendingAction: {
      type: "backwrite",
      card: { cardTitle: "Cane", cardText: "" },
      actorPlayerId: "0",
      targetPlayerId: "1",
    },
    playerText: "Cane",
  },
  {
    name: "face-emotion",
    sessionId: "FACE0",
    positions: [9, 2],
    pendingAction: {
      type: "face-emotion",
      card: {
        topic: { cardTitle: "felicità", cardText: "uomo-anziano-felicità-a" },
        imageUrl: "/images/face-placeholder.svg",
      },
      actorPlayerId: "0",
      targetPlayerId: null,
    },
    playerText: "Indovina l'emozione",
    facePhoto: "004_o_m_h_a.jpg",
  },
  {
    name: "emotion-video",
    sessionId: "VIDEO0",
    positions: [5, 2],
    pendingAction: {
      type: "emotion-video",
      card: {
        topic: {
          cardTitle: "felicità",
          cardText: "donna-giovane-felicità-video",
        },
        videoUrl: "/videos/emotion-video-placeholder.mp4",
      },
      actorPlayerId: "0",
      targetPlayerId: null,
    },
    playerText: "Emozioni in movimento",
    facePhoto: "140_y_f_n_h.mp4",
  },
  {
    name: "music-emotion",
    sessionId: "MUSIC0",
    positions: [12, 2],
    pendingAction: {
      type: "music-emotion",
      card: { cardTitle: "Felicità", cardText: "" },
      actorPlayerId: "0",
      targetPlayerId: null,
    },
    playerText: "Felicità",
  },
  {
    name: "what-would-you-do",
    sessionId: "WWYD0",
    positions: [16, 2],
    pendingAction: {
      type: "what-would-you-do",
      card: {
        cardTitle:
          "Cosa faresti se un amico si dimenticasse di un appuntamento con te?",
        cardText: "",
      },
      actorPlayerId: "0",
      targetPlayerId: null,
    },
    playerText: "Cosa faresti se un amico",
  },
];

for (const challenge of CHALLENGES) {
  const session = (sessionId: string) =>
    baseSession(sessionId, {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState: makeGameState(
        [
          { id: 0, name: "Alice" },
          { id: 1, name: "Bob" },
        ],
        challenge.positions,
      ),
      currentPlayerId: "0",
      pendingAction: challenge.pendingAction,
    });

  const variants: FaceVariant[] = challenge.facePhoto
    ? faceVariants(challenge.facePhoto)
    : [{ suffix: "" }];

  for (const variant of variants) {
    const skipWithoutPhoto = () =>
      test.skip(
        !!variant.photo && !hasFacePhoto(variant.photo),
        "foto FACES non disponibile in private/faces",
      );

    test(`screenshot-multiplayer-${challenge.name}-host${variant.suffix}`, async ({
      page,
    }) => {
      skipWithoutPhoto();
      await page.setViewportSize(VIEWPORT_DESKTOP);
      await routeFacePhoto(page, variant);
      await page.addInitScript(() =>
        localStorage.setItem("hostToken", "host-tok"),
      );
      const sessionId = `${challenge.sessionId}1`;

      await seedRandom(page);
      await mockSession(page, sessionId, session(sessionId));

      await page.goto(`/multiplayer/${sessionId}`);
      await expect(page.getByText("Alice").first()).toBeVisible();
      if (challenge.name === "emotion-video")
        await freezeVideosOnLastFrame(page);
      await expect(page).toHaveScreenshot(
        `multiplayer-${challenge.name}-host${variant.suffix}.png`,
        { fullPage: true },
      );
    });

    test(`screenshot-multiplayer-${challenge.name}-player${variant.suffix}`, async ({
      page,
    }) => {
      skipWithoutPhoto();
      await page.setViewportSize(VIEWPORT_MOBILE);
      await routeFacePhoto(page, variant);
      const sessionId = `${challenge.sessionId}2`;

      await seedRandom(page);
      await mockSession(page, sessionId, session(sessionId));

      await page.goto(`/player/${sessionId}/0`);
      await expect(page.getByText(challenge.playerText).first()).toBeVisible();
      if (challenge.name === "emotion-video")
        await freezeVideosOnLastFrame(page);
      await expect(page).toHaveScreenshot(
        `multiplayer-${challenge.name}-player${variant.suffix}.png`,
        { fullPage: true },
      );
    });
  }
}

// ---------------------------------------------------------------------------
// Join page
// ---------------------------------------------------------------------------

test("screenshot-multiplayer-join", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);
  await page.goto("/join/ABC123");
  await expect(page.getByLabel("Il tuo nome")).toBeVisible();
  await expect(page).toHaveScreenshot("multiplayer-join.png", {
    fullPage: true,
  });
});

// ---------------------------------------------------------------------------
// Player page — mobile viewport
// ---------------------------------------------------------------------------

test("screenshot-player-waiting", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);
  await seedRandom(page);
  await mockSession(
    page,
    "WAIT01",
    baseSession("WAIT01", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
    }),
  );

  await page.goto("/player/WAIT01/0");
  await expect(
    page.getByText(/In attesa che l'host avvii la partita/),
  ).toBeVisible();
  await expect(page).toHaveScreenshot("player-waiting.png", { fullPage: true });
});

test("screenshot-player-active-turn", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [4, 2],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "TURN01",
    baseSession("TURN01", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
    }),
  );

  await page.goto("/player/TURN01/0");
  await expect(
    page.getByRole("button", { name: "Lancia il dado" }),
  ).toBeVisible();
  await expect(page).toHaveScreenshot("player-active-turn.png", {
    fullPage: true,
  });
});

test("screenshot-player-waiting-turn", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [4, 2],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "TURN02",
    baseSession("TURN02", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "1",
    }),
  );

  await page.goto("/player/TURN02/0");
  // Alice is waiting — it's Bob's turn
  await expect(page.getByText(/Turno di/)).toBeVisible();
  await expect(page).toHaveScreenshot("player-waiting-turn.png", {
    fullPage: true,
  });
});

test("screenshot-player-quiz-action", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);

  const gameState = makeGameState(
    [
      { id: 0, name: "Alice" },
      { id: 1, name: "Bob" },
    ],
    [3, 1],
  );

  await seedRandom(page);
  await mockSession(
    page,
    "PQUIZ1",
    baseSession("PQUIZ1", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState,
      currentPlayerId: "0",
      pendingAction: {
        type: "quiz",
        card: {
          cardTitle: "Cosa si intende per empatia?",
          cardText:
            "La capacità di comprendere e condividere i sentimenti altrui.",
        },
        actorPlayerId: "0",
        targetPlayerId: null,
      },
    }),
  );

  await page.goto("/player/PQUIZ1/0");
  await expect(page.getByText("Cosa si intende per empatia?")).toBeVisible();
  await expect(page).toHaveScreenshot("player-quiz-action.png", {
    fullPage: true,
  });
});

test("screenshot-player-game-over", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);

  await seedRandom(page);
  await mockSession(
    page,
    "OVER01",
    baseSession("OVER01", {
      players: [
        { id: "0", name: "Alice" },
        { id: "1", name: "Bob" },
      ],
      started: true,
      gameState: null,
      gameOver: { winnerName: "Alice" },
    }),
  );

  await page.goto("/player/OVER01/1");
  await expect(page.getByText("Fine partita!")).toBeVisible();
  await expect(page).toHaveScreenshot("player-game-over.png", {
    fullPage: true,
  });
});

// ---------------------------------------------------------------------------
// Avviso a chi resta sul risultato del dado senza premere Avanti
// ---------------------------------------------------------------------------

const NOTICE_PLAYERS = [
  { id: "0", name: "Anna" },
  { id: "1", name: "Bruno" },
  { id: "2", name: "Carla" },
];

function noticeSession(
  sessionId: string,
  updatedAt: number,
  overrides: Record<string, unknown> = {},
) {
  return baseSession(sessionId, {
    players: NOTICE_PLAYERS,
    started: true,
    gameState: makeGameState(
      NOTICE_PLAYERS.map((p) => ({ id: Number(p.id), name: p.name })),
      [1, 0, 0],
    ),
    currentPlayerId: "0",
    updatedAt,
    ...overrides,
  });
}

function lastMove(actorPlayerId: string, diceResult: number, rolledAt: number) {
  return {
    actorPlayerId,
    diceResult,
    squareNumber: 1 + diceResult,
    squareType: "normal",
    rolledAt,
  };
}

// Stato del server simulato e modificabile durante il test: le GET (anche il
// long-polling) restituiscono quello attuale, il lancio lo sostituisce con
// afterRoll
async function mockLiveSession(
  page: Page,
  sessionId: string,
  initial: Record<string, unknown>,
  afterRoll: Record<string, unknown>,
) {
  const server = { state: initial };
  await page.route(`**/api/sessions/${sessionId}**`, async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.url().endsWith("/roll")) {
      server.state = afterRoll;
      await route.fulfill({ json: afterRoll });
    } else if (request.method() === "GET") {
      await route.fulfill({ json: server.state });
    } else {
      await route.continue();
    }
  });
  return server;
}

// Anna lancia (3) e resta sul risultato. L'orologio della pagina è fermo:
// l'animazione del dado e il conto alla rovescia avanzano solo quando il test
// lo fa avanzare
async function rollAndStayOnResult(page: Page, sessionId: string) {
  await page.clock.install();
  await page.goto(`/player/${sessionId}/0`);
  await expect(page.getByTestId("dice-face-unrolled")).toHaveClass(/active/);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
  await page.getByRole("button", { name: "Lancia il dado" }).click();
  // Animazione del lancio (1,2 s)
  await page.clock.runFor(1300);
  await expect(page.getByText(/Hai tirato un/)).toBeVisible();
}

test("screenshot-player-roll-notice-other-playing", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);
  const server = await mockLiveSession(
    page,
    "NOTE01",
    noticeSession("NOTE01", 1000),
    noticeSession("NOTE01", 2000, {
      currentPlayerId: "1",
      diceResult: 3,
      lastMoveInfo: lastMove("0", 3, 2000),
    }),
  );
  await rollAndStayOnResult(page, "NOTE01");

  // Finché la partita è ferma su Bruno, nessun avviso
  await expect(page.getByTestId("roll-notice")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Avanti" })).toHaveText(
    "Avanti",
  );
  await expect(page).toHaveScreenshot("player-roll-result.png", {
    fullPage: true,
  });

  // Bruno lancia: ora tocca a Carla, Anna è ancora sul risultato
  server.state = noticeSession("NOTE01", 3000, {
    currentPlayerId: "2",
    diceResult: 2,
    lastMoveInfo: lastMove("1", 2, 3000),
  });
  await expect(page.getByTestId("roll-notice")).toHaveText(
    "Sta giocando Carla!",
  );
  await expect(page.getByRole("button", { name: "Avanti (5)" })).toBeVisible();
  await expect(page).toHaveScreenshot("player-roll-notice-other-playing.png", {
    fullPage: true,
  });

  // Senza premere Avanti, dopo 5 secondi passa da sola all'attesa
  await page.clock.runFor(5000);
  await expect(page.getByText("Turno di")).toBeVisible();
  await expect(page.getByText(/Hai tirato un/)).toHaveCount(0);
});

test("screenshot-player-roll-notice-your-turn", async ({ page }) => {
  await page.setViewportSize(VIEWPORT_MOBILE);
  // Il lancio porta Anna su un Mimo: tocca a lei
  await mockLiveSession(
    page,
    "NOTE02",
    noticeSession("NOTE02", 1000),
    noticeSession("NOTE02", 2000, {
      diceResult: 3,
      lastMoveInfo: { ...lastMove("0", 3, 2000), squareType: "mime" },
      pendingAction: {
        type: "mime",
        card: { cardTitle: "Sci", cardText: "" },
        actorPlayerId: "0",
        targetPlayerId: null,
      },
    }),
  );
  await rollAndStayOnResult(page, "NOTE02");

  await expect(page.getByTestId("roll-notice")).toHaveText("Tocca a te!");
  await expect(page.getByRole("button", { name: "Avanti (5)" })).toBeVisible();
  await expect(page).toHaveScreenshot("player-roll-notice-your-turn.png", {
    fullPage: true,
  });

  // Dopo 5 secondi si apre da sola la carta del mimo
  await page.clock.runFor(5000);
  await expect(page.getByText("Sci")).toBeVisible();
});

test("player-roll-result-leaves-at-once-when-turn-is-back", async ({
  page,
}) => {
  await page.setViewportSize(VIEWPORT_MOBILE);
  const server = await mockLiveSession(
    page,
    "NOTE03",
    noticeSession("NOTE03", 1000),
    noticeSession("NOTE03", 2000, {
      currentPlayerId: "1",
      diceResult: 3,
      lastMoveInfo: lastMove("0", 3, 2000),
    }),
  );
  await rollAndStayOnResult(page, "NOTE03");

  // Bruno e Carla hanno giocato: di nuovo il turno di Anna. Orologio fermo,
  // quindi se passa al dado non è per il conto alla rovescia
  server.state = noticeSession("NOTE03", 3000, {
    currentPlayerId: "0",
    diceResult: 4,
    lastMoveInfo: lastMove("2", 4, 3000),
  });
  await expect(page.getByText("È il tuo turno!")).toBeVisible();
  await expect(page.getByTestId("dice-face-unrolled")).toHaveClass(/active/);
});
