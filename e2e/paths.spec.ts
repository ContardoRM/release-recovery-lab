import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const tid = (page: Page, id: string) => page.getByTestId(id);

async function show(page: Page, id: "signals" | "control" | "verify") {
  const mon = page.getByTestId(`monitor-${id}`);
  if (await mon.isVisible()) return;
  const nav = page.getByTestId(`nav-${id}`);
  // Retry the click: on a remote site the first click can land before React has hydrated.
  await expect(async () => {
    if (await nav.isVisible()) await nav.click();
    else await page.getByTestId(`expand-${id}`).click();
    await expect(mon).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}
async function act(page: Page, action: string) {
  await show(page, "control");
  await tid(page, `action-${action}`).click();
}

async function expectNoAxeViolations(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

/** Clicks Explain and returns the JSON the route sent, so the test sees the real response. */
async function explain(page: Page) {
  const [resp] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/explain") && r.request().method() === "POST"),
    tid(page, "explain-button").click(),
  ]);
  expect(resp.status()).toBe(200);
  return (await resp.json()) as { verdict: string; source: string; fallbackReason?: string; usage?: unknown };
}

test.beforeEach(async ({ page }) => {
  await page.goto("/play");
  await expect(page.getByRole("heading", { level: 1, name: "Release Recovery Lab" })).toBeVisible();
});

test("opening evidence is separate from acting, and the three signals are separate", async ({ page }) => {
  await show(page, "signals");
  await expect(tid(page, "signal-rollout-value")).toHaveText("25%");
  await show(page, "signals");
  await expect(tid(page, "signal-error-rate-value")).toHaveText("6.1%");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-value")).toHaveText("1,840");
  await expect(tid(page, "minute")).toHaveText("15");

  await show(page, "signals");
  await expect(tid(page, "seen-migration_notes")).toHaveText("not read yet");
  await show(page, "signals");
  await tid(page, "tab-migration_notes").click();
  await show(page, "signals");
  await expect(tid(page, "migration-notes")).toContainText("slot_v2");
  await show(page, "signals");
  await expect(tid(page, "migration-notes")).toContainText("0147b");
  await show(page, "signals");
  await expect(tid(page, "migration-notes")).toContainText("not scheduled");
  await show(page, "signals");
  await expect(tid(page, "seen-migration_notes")).toHaveText("read");
  await show(page, "control");
  await expect(tid(page, "events-list")).toContainText("Feature flag slot_v2 enabled");
  await show(page, "control");
  await expect(tid(page, "events-list")).toContainText("Feature flag slot_v2 enabled");
  await show(page, "signals");
  await tid(page, "tab-metrics").click();
  await show(page, "signals");
  await expect(tid(page, "metrics-table")).toContainText("1,840");

  // Reading evidence did not advance time or change any signal.
  await expect(tid(page, "minute")).toHaveText("15");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-value")).toHaveText("1,840");
  await expectNoAxeViolations(page);
});

test("pause flattens the error rate while affected orders keep growing", async ({ page }) => {
  await act(page, "pause");
  await show(page, "signals");
  await expect(tid(page, "signal-rollout-value")).toHaveText("25%");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-value")).toHaveText("2,260");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-delta")).toContainText("+420");
  await show(page, "signals");
  await expect(tid(page, "flat-note")).toHaveCount(0); // error rate still moved from 6.1% to 6.6%

  await act(page, "waitAndWatch");
  await show(page, "signals");
  await expect(tid(page, "signal-error-rate-value")).toHaveText("6.6%");
  await show(page, "signals");
  await expect(tid(page, "signal-error-rate-delta")).toContainText("no change");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-value")).toHaveText("2,680");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-delta")).toContainText("+420");
  await show(page, "signals");
  await expect(tid(page, "flat-note")).toContainText("did not change");
  await show(page, "signals");
  await expect(tid(page, "flat-note")).toContainText("2,260 to 2,680");
  await show(page, "control");
  await expect(tid(page, "ready-banner")).toHaveCount(0);
});

test("rollback + backfill: verified recovery, no booking loss", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`));

  await show(page, "signals");
  await tid(page, "tab-migration_notes").click();
  await act(page, "rollback");
  await show(page, "signals");
  await expect(tid(page, "signal-rollout-value")).toHaveText("0%");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-value")).toHaveText("1,840");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-delta")).toContainText("no change");
  await show(page, "control");
  await expect(tid(page, "action-runDownMigration")).toBeVisible();
  await act(page, "runBackfill");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-value")).toHaveText("920");
  await act(page, "waitAndWatch");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-value")).toHaveText("0");
  await show(page, "signals");
  await expect(tid(page, "signal-error-rate-value")).toHaveText("0.4%");
  await show(page, "control");
  await expect(tid(page, "ready-banner")).toBeVisible();
  await act(page, "waitAndWatch"); // keep acting: a second healthy sample
  await expect(tid(page, "minute")).toHaveText("35");
  await show(page, "control");
  await tid(page, "to-verify").click();

  // The gate: no checks selected is refused.
  await show(page, "verify");
  await tid(page, "submit-recovery").click();
  await show(page, "verify");
  await expect(tid(page, "verify-error")).toContainText("service-health");
  await show(page, "verify");
  await expect(tid(page, "verify-error")).toContainText("data-integrity");
  await show(page, "verify");
  await expect(tid(page, "debrief")).toHaveCount(0);

  for (const id of ["service.errorRate", "service.p95", "service.synthetic", "data.nullCount", "data.reconcile", "data.sample"]) {
    await show(page, "verify");
    await tid(page, `check-${id}`).check();
  }
  await expectNoAxeViolations(page);
  await show(page, "verify");
  await tid(page, "submit-recovery").click();

  await show(page, "verify");
  await expect(tid(page, "verdict")).toHaveText("Recovery verified");
  await show(page, "verify");
  await expect(tid(page, "outcome-bookings-lost")).toHaveText("0");
  await show(page, "verify");
  await expect(tid(page, "outcome-missing")).toHaveText("0");
  await show(page, "verify");
  await expect(tid(page, "outcome-new-rows")).toHaveText("no");
  await show(page, "verify");
  await expect(tid(page, "outcome-error-rate")).toContainText("0.4% (healthy)");
  for (const id of ["service.errorRate", "service.p95", "service.synthetic", "data.nullCount", "data.reconcile", "data.sample"]) {
    await show(page, "verify");
    await expect(tid(page, `result-${id}`)).toContainText("Pass");
  }

  const api1 = await explain(page);
  expect(api1).toMatchObject({ verdict: "recovered_verified", source: "fallback", fallbackReason: "disabled" });
  expect(api1.usage).toBeUndefined();
  await expect(tid(page, "explain-source")).toHaveText("Simulation debrief");
  await expect(tid(page, "explain-result")).toHaveAttribute("data-source", "fallback");
  await expect(tid(page, "explain-note")).toContainText("turned off");
  await expect(tid(page, "explain-result")).not.toContainText("Written by");
  await show(page, "verify");
  await expect(tid(page, "verdict")).toHaveText("Recovery verified"); // explanation does not change it
  await expectNoAxeViolations(page);

  // Only same-origin requests, and the only POST is the explain route.
  expect(requests.filter((r) => r.startsWith("POST"))).toEqual(["POST /api/explain"]);

  await show(page, "verify");
  await tid(page, "play-again").click();
  await show(page, "signals");
  await expect(tid(page, "signal-missing-value")).toHaveText("1,840");
  await expect(tid(page, "minute")).toHaveText("15");
});

test("rollback + down-migration: healthy checkout alongside 1,840 lost bookings", async ({ page }) => {
  await act(page, "rollback");
  await act(page, "runDownMigration");

  // Everything the player can see right now looks fine.
  await show(page, "signals");
  await expect(tid(page, "signal-error-rate-value")).toHaveText("0.4%");
  await show(page, "signals");
  await expect(tid(page, "signal-missing-value")).toHaveText("0");
  await show(page, "control");
  await expect(tid(page, "ready-banner")).toBeVisible();
  await show(page, "control");
  await expect(tid(page, "outcome")).not.toContainText(/lost|loss/i);
  await show(page, "control");
  await tid(page, "to-verify").click();

  // A player who runs only the obvious checks:
  await show(page, "verify");
  await tid(page, "check-service.errorRate").check();
  await show(page, "verify");
  await tid(page, "check-service.p95").check();
  await show(page, "verify");
  await tid(page, "check-data.nullCount").check();
  await show(page, "verify");
  await tid(page, "submit-recovery").click();

  await show(page, "verify");
  await expect(tid(page, "verdict")).toHaveText("Bookings lost");
  await expect(tid(page, "verdict")).toHaveAttribute("data-verdict", "data_loss");
  await show(page, "verify");
  await expect(tid(page, "outcome-error-rate")).toContainText("0.4% (healthy)");
  await show(page, "verify");
  await expect(tid(page, "outcome-p95")).toHaveText("240 ms");
  await show(page, "verify");
  await expect(tid(page, "outcome-missing")).toHaveText("0");
  await show(page, "verify");
  await expect(tid(page, "outcome-rollout")).toContainText("Rolled back to v2.40.3");
  await show(page, "verify");
  await expect(tid(page, "outcome-bookings-lost")).toHaveText("1,840");
  await show(page, "verify");
  await expect(tid(page, "result-data.nullCount")).toContainText("Pass"); // the null count looks clean
  await show(page, "verify");
  await expect(tid(page, "not-run")).toContainText("Orders match bookings in delivery_slots");
  await show(page, "verify");
  await expect(tid(page, "issues")).toContainText("Bookings were deleted");
  await show(page, "verify");
  await expect(tid(page, "issues")).toContainText("not found by your checks");

  const api2 = await explain(page);
  expect(api2).toMatchObject({ verdict: "data_loss", source: "fallback", fallbackReason: "disabled" });
  await expect(tid(page, "explain-source")).toHaveText("Simulation debrief");
  await expect(tid(page, "explain-result")).toContainText("1,840 bookings were lost");
  await expect(tid(page, "explain-result")).toContainText("Run down-migration 0147_down");
  await show(page, "verify");
  await expect(tid(page, "verdict")).toHaveText("Bookings lost");
  await expect(tid(page, "verdict")).toHaveAttribute("data-verdict", "data_loss");
  await expectNoAxeViolations(page);
});

test("the reconciliation check exposes the loss", async ({ page }) => {
  await act(page, "rollback");
  await act(page, "runDownMigration");
  await show(page, "control");
  await tid(page, "to-verify").click();
  await show(page, "verify");
  await tid(page, "check-service.errorRate").check();
  await show(page, "verify");
  await tid(page, "check-data.reconcile").check();
  await show(page, "verify");
  await tid(page, "submit-recovery").click();
  await show(page, "verify");
  await expect(tid(page, "verdict")).toHaveText("Bookings lost");
  await expect(tid(page, "verdict")).toHaveAttribute("data-verdict", "data_loss");
  await show(page, "verify");
  await expect(tid(page, "result-data.reconcile")).toContainText("Fail");
  await show(page, "verify");
  await expect(tid(page, "result-data.reconcile")).toContainText("1,840 orders have no matching booking");
  await show(page, "verify");
  await expect(tid(page, "issues")).toContainText("found by your checks");
});
