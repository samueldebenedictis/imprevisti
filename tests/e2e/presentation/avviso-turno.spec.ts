import { type APIRequestContext, type Page, test } from "@playwright/test";

// Passo passo: avviso "Sta giocando…/Tocca a te!" sul telefono di chi resta
// sul risultato del dado, dado "?" a inizio turno, ultimo lancio sull'host.
// Partite vere (API reali, niente mock): serve il dev server col codice
// attuale, non il container di produzione.
// Uso: npx playwright test -c playwright-presentation.config.ts avviso-turno

const OUT = "screenshots-presentazione/avviso-turno";

const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const BOARD = { viewport: { width: 1920, height: 1080 } };

type SquareTypes = Record<string, boolean>;

async function startSession(request: APIRequestContext, mimeOnly = false) {
  const { sessionId, hostToken } = await (
    await request.post("/api/sessions")
  ).json();
  for (const playerName of ["Anna", "Bruno", "Carla"]) {
    await request.post(`/api/sessions/${sessionId}/join`, {
      data: { playerName },
    });
  }
  const squareTypes: SquareTypes = mimeOnly ? { mime: true } : {};
  await request.post(`/api/sessions/${sessionId}/start`, {
    data: {
      hostToken,
      boardConfig: {
        numSquares: 30,
        squareTypes,
        specialPercentage: mimeOnly ? 100 : 0,
        battlesEnabled: false,
      },
    },
  });
  return { sessionId: sessionId as string, hostToken: hostToken as string };
}

function roll(request: APIRequestContext, sessionId: string, playerId: string) {
  return request.post(`/api/sessions/${sessionId}/roll`, {
    data: { playerId },
  });
}

// Animazioni lasciate attive: il dado è fermo al momento dello scatto e il
// conto alla rovescia deve restare quello reale
async function shoot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `${OUT}/${name}.png`,
    caret: "hide",
    // Indicatore di sviluppo di Next.js
    style: "nextjs-portal { display: none !important; }",
  });
}

test.describe("telefono", () => {
  test.use(PHONE);

  test("sta giocando un altro, poi avanti da solo", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    const { sessionId } = await startSession(request);
    await page.goto(`/player/${sessionId}/0`);

    await page.getByText("È il tuo turno!").waitFor();
    await shoot(page, "01-inizio-turno-dado-neutro");

    await page.getByRole("button", { name: "Lancia il dado" }).tap();
    await page.getByText(/Hai tirato un/).waitFor();
    await shoot(page, "02-risultato-nessun-avviso");

    // Anna non preme Avanti; Bruno lancia, ora tocca a Carla
    await roll(request, sessionId, "1");
    await page.getByTestId("roll-notice").waitFor();
    await shoot(page, "03-avviso-sta-giocando");

    await page.getByRole("button", { name: "Avanti (2)" }).waitFor();
    await shoot(page, "04-avviso-conto-alla-rovescia");

    await page.getByText("Turno di").waitFor({ timeout: 10_000 });
    await shoot(page, "05-passato-da-solo-turno-di-carla");
  });

  test("tocca di nuovo a lui: passa subito al dado", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    const { sessionId } = await startSession(request);
    await page.goto(`/player/${sessionId}/0`);
    await page.getByRole("button", { name: "Lancia il dado" }).tap();
    await page.getByText(/Hai tirato un/).waitFor();

    await roll(request, sessionId, "1");
    await roll(request, sessionId, "2");
    await page.getByText("È il tuo turno!").waitFor();
    await shoot(page, "06-di-nuovo-il-suo-turno-subito");
  });

  test("casella speciale: tocca a te, poi la carta", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    // Tutte caselle Mimo: qualunque lancio porta a un'azione di Anna
    const { sessionId } = await startSession(request, true);
    await page.goto(`/player/${sessionId}/0`);
    await page.getByRole("button", { name: "Lancia il dado" }).tap();
    await page.getByTestId("roll-notice").waitFor();
    await shoot(page, "07-casella-mimo-tocca-a-te");

    await page.getByText("Hai tirato un").waitFor({
      state: "detached",
      timeout: 10_000,
    });
    await shoot(page, "08-mimo-aperto-da-solo");
  });
});

test.describe("tabellone", () => {
  test.use(BOARD);

  test("host: ultimo lancio con il nome", async ({ page, request }) => {
    const { sessionId, hostToken } = await startSession(request);
    await page.addInitScript(
      (token) => localStorage.setItem("hostToken", token),
      hostToken,
    );
    await roll(request, sessionId, "0");
    await page.goto(`/multiplayer/${sessionId}`);
    await page.getByText("Anna ha tirato").waitFor();
    await shoot(page, "09-host-ultimo-lancio");
  });
});
