import { defineConfig } from "@playwright/test";

const PORT = 3920;
// Set E2E_BASE_URL to run the same tests against a deployed URL. No local server is started then.
const REMOTE = process.env.E2E_BASE_URL;

// Runs against a production build served locally. Build first: `npm run build`.
// The feature flag is explicitly off and no AWS profile is passed, so no Bedrock call can happen.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: false,
  reporter: [["list"]],
  use: { baseURL: REMOTE ?? `http://127.0.0.1:${PORT}`, channel: "chrome", headless: true },
  webServer: REMOTE ? undefined : {
    command: `npx next start -H 127.0.0.1 -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { EXPLAIN_ENABLED: "false", AWS_PROFILE: "", AWS_ACCESS_KEY_ID: "", AWS_SECRET_ACCESS_KEY: "", AWS_SESSION_TOKEN: "" },
  },
});
