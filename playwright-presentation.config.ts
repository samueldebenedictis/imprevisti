import { defineConfig, devices } from "@playwright/test";

// Screenshot per la presentazione: non sono test e non usano snapshot.
// Uso: docker compose run --rm playwright npx playwright test -c playwright-presentation.config.ts
export default defineConfig({
  testDir: "./tests/e2e/presentation",
  workers: 1,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3000",
    locale: "it-IT",
  },
  webServer: {
    command: "npm run dev",
    port: 3000,
    reuseExistingServer: true,
  },
});
