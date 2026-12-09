import { expect, test, type Page } from "@playwright/test";
// Demo walk of the deployed preview from a clean browser context (no cookies, no storage).
// Run: E2E_BASE_URL=<stable url> npx playwright test e2e/preview-demo.spec.ts
const tid = (page: Page, id: string) => page.getByTestId(id);
type Id = "signals" | "control" | "verify";
async function show(page: Page, id: Id) {
  const mon = tid(page, `monitor-${id}`);
  if (await mon.isVisible()) return;
  await expect(async () => {
    const nav = tid(page, `nav-${id}`);
    if (await nav.isVisible()) await nav.click();
    else await tid(page, `expand-${id}`).click();
    await expect(mon).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}
for (const dev of [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "mobile", viewport: { width: 390, height: 844 } },
]) {
  test(`preview demo walk (${dev.name})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: dev.viewport });
    const page = await ctx.newPage();
    const shot = (n: string) => page.screenshot({ path: `screenshots/preview2/${dev.name}-${n}.png` });
    // 1. Before the player chooses, neither the loss nor its cause is on the page.
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const html = await page.content();
    expect(html).not.toMatch(/1,840|bookings lost|0147_down|down-migration/i);
    // 2. Check bookings: healthy checkout, reconciliation Fail and the loss together, with the cause from the history.
    await tid(page, "quick-check").click();
    await expect(tid(page, "quick-both-checkout")).toHaveText("Checkout 0.4% \u00b7 Healthy");
    await expect(tid(page, "quick-both-bookings")).toContainText("Reconciliation Fail");
    await expect(tid(page, "quick-reveal")).toHaveText("1,840 bookings lost");
    await expect(tid(page, "quick-cause")).toHaveText(
      "Cause: the down-migration 0147_down ran at minute 25 and dropped delivery_slots, which held the only copy of those bookings.",
    );
    await expect(tid(page, "quick-outcome")).toHaveText("You found the loss. Keep the incident open.");
    await expect(tid(page, "chart-marker")).toHaveAttribute("data-minute", "20");
    for (const id of ["quick-both-checkout", "quick-both-bookings", "quick-cause", "quick-end"]) {
      const b = (await tid(page, id).boundingBox())!;
      expect(b.y + b.height, `${id} in view`).toBeLessThanOrEqual(dev.viewport.height);
    }
    await shot("1-reveal");
    // 3. Replay opens the room at minute 15 with the rollout at 25%.
    await page.getByRole("link", { name: "Replay from minute 15" }).click();
    await expect(page).toHaveURL(/\/play$/);
    await page.waitForLoadState("networkidle");
    await expect(tid(page, "minute")).toHaveText("15");
    await expect(tid(page, "signal-rollout-value")).toHaveText("25%");
    // 4. Rollback: clock 20, rollout 0%, error rate and missing orders unchanged, and the log says so.
    await show(page, "control");
    await tid(page, "action-rollback").click();
    await expect(tid(page, "minute")).toHaveText("20");
    await show(page, "signals");
    await expect(tid(page, "signal-rollout-value")).toHaveText("0%");
    await expect(tid(page, "signal-error-rate-value")).toHaveText("6.1%");
    await expect(tid(page, "signal-missing-value")).toHaveText("1,840");
    const rows = tid(page, "log-row");
    await expect(rows.nth(0)).toContainText("Roll back to v2.40.3 (simulated, +5 min)");
    await expect(rows.nth(1)).toContainText("Rollback to v2.40.3 completed.");
    await expect(rows.nth(2)).toContainText("errors 6.1% (no change)");
    await expect(rows.nth(2)).toContainText("p95 310 ms (no change)");
    await expect(rows.nth(2)).toContainText("missing slot_ref 1,840 (no change)");
    if (dev.name === "mobile") {
      await show(page, "control");
      await shot("2-after-rollback-control");
      await show(page, "signals");
      await page.getByRole("heading", { name: "Event log" }).scrollIntoViewIfNeeded();
      await shot("2-after-rollback-log");
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot("2-after-rollback-signals");
    } else {
      await shot("2-after-rollback");
    }
    // 5. Finish the recovery, verify, and explain.
    await show(page, "control");
    for (const a of ["runBackfill", "waitAndWatch", "waitAndWatch"]) await tid(page, `action-${a}`).click();
    await tid(page, "to-verify").click();
    await expect(tid(page, "monitor-verify")).toBeVisible();
    await tid(page, "check-service.errorRate").check();
    await tid(page, "check-data.reconcile").check();
    await tid(page, "submit-recovery").click();
    await expect(tid(page, "verdict")).toHaveText("Recovery verified");
    await expect(tid(page, "sum-reconcile")).toHaveText("Reconciliation Pass");
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/explain") && r.request().method() === "POST"),
      tid(page, "explain-button").click(),
    ]);
    expect(resp.status()).toBe(200);
    expect(await resp.json()).toMatchObject({ verdict: "recovered_verified", source: "fallback", fallbackReason: "disabled" });
    await expect(tid(page, "explain-result")).toHaveAttribute("data-source", "fallback");
    await expect(tid(page, "verdict")).toHaveText("Recovery verified");
    await expect(tid(page, "verdict")).toHaveAttribute("data-verdict", "recovered_verified");
    await ctx.close();
  });
}
