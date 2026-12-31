import { test } from "@playwright/test";
import {
  freezeVideosOnLastFrame,
  hasFacePhoto,
  routeFacePhoto,
} from "../video/face-photos";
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

// Screenshot di "Emozioni in movimento" per la presentazione: tabellone e
// telefono di Alice, con la clip Dynamic FACES ferma sull'emozione.
// Il materiale FACES è in private/faces (ignorata da git): senza, salta.

const CLIP = "140_y_f_n_h.mp4";
const FACES = { suffix: "-faces", photo: CLIP };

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
  "emotion-video",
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

const STATE = session({
  started: true,
  gameState: gameState(SQUARES, [9, 3, 6]),
  currentPlayerId: "0",
  diceResult: 4,
  lastMoveInfo: {
    actorPlayerId: "0",
    diceResult: 4,
    squareNumber: 9,
    squareType: "emotion-video",
    rolledAt: Date.now(),
  },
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
});

test.beforeEach(() => {
  test.skip(!hasFacePhoto(CLIP), "clip FACES non disponibile in private/faces");
});

test.describe("tabellone", () => {
  test.use(BOARD);

  test("host-emozione", async ({ page }) => {
    await asHost(page);
    await routeFacePhoto(page, FACES);
    await mockSession(page, STATE);
    await page.goto(`/multiplayer/${STATE.sessionId}`);
    await page.getByRole("button", { name: "Non riuscito" }).waitFor();
    await freezeVideosOnLastFrame(page);
    await shoot(page, "host-emozione");
  });
});

test.describe("telefono", () => {
  test.use(PHONE);

  test("phone-emozione", async ({ page }) => {
    await routeFacePhoto(page, FACES);
    await mockSession(page, STATE);
    await page.goto(`/player/${STATE.sessionId}/0`);
    await page.getByText("Emozioni in movimento").first().waitFor();
    await freezeVideosOnLastFrame(page);
    await shoot(page, "phone-emozione", false);
  });
});
