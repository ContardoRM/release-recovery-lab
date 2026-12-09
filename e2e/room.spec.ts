import { expect, test, type Page } from "@playwright/test";
const tid = (page: Page, id: string) => page.getByTestId(id);
type Id = "signals" | "control" | "verify";
async function show(page: Page, id: Id) {
  const mon = tid(page, `monitor-${id}`);
  if (await mon.isVisible()) return;
  const nav = tid(page, `nav-${id}`);
  // Retry the click: on a remote site the first click can land before React has hydrated.
  await expect(async () => {
    if (await nav.isVisible()) await nav.click();
    else await tid(page, `expand-${id}`).click();
    await expect(mon).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/walkthrough-${name}.png` });
for (const device of [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "mobile", viewport: { width: 390, height: 844 } },
]) {
  test.describe(device.name, () => {
    test.use({ viewport: device.viewport });
    test(`incident room walkthrough: rollback, find reconciliation, reach debrief (${device.name})`, async ({ page }) => {
      await page.goto("/");
      await page.getByRole("link", { name: "Start the full simulation at minute 15" }).click();
      await expect(page).toHaveURL(/\/play$/);
      // Where to look: the status bar names it, and Signals is the open monitor.
      await expect(tid(page, "next-step")).toContainText("Look: read Signals");
      await expect(tid(page, "monitor-signals")).toHaveAttribute("data-expanded", "true");
      if (device.name === "desktop") {
        // Telemetry on top, event log below, Release Control in the side column.
        for (const id of ["monitor-signals", "log-panel", "monitor-control"]) await expect(tid(page, id)).toBeVisible();
        await expect(tid(page, "monitor-verify")).toBeHidden();
      } else {
        await expect(page.locator('[data-monitor][data-expanded="true"]:visible')).toHaveCount(1);
        await expect(tid(page, "incident-status")).toBeVisible();
      }
      await shot(page, `${device.name}-1-signals`);
      // Switching monitors keeps progress and never advances simulated time.
      await show(page, "control");
      await show(page, "verify");
      await show(page, "signals");
      await expect(tid(page, "minute")).toHaveText("15");
      // Where to act.
      await show(page, "control");
      await expect(tid(page, "active-version")).toContainText("25%");
      await shot(page, `${device.name}-2-control`);
      await tid(page, "action-rollback").click();
      await expect(tid(page, "active-version")).toHaveText("v2.40.3 on all pods");
      await expect(tid(page, "minute")).toHaveText("20");
      await tid(page, "action-runBackfill").click();
      await tid(page, "action-waitAndWatch").click();
      await expect(tid(page, "minute")).toHaveText("30");
      await expect(tid(page, "events-list")).toContainText("Rollback to v2.40.3 completed");
      // Progress survives switching, and switching does not move the clock.
      await show(page, "signals");
      await show(page, "control");
      await expect(tid(page, "minute")).toHaveText("30");
      await expect(tid(page, "next-step")).toContainText("Verify:");
      await shot(page, `${device.name}-3-ready`);
      // Where to verify.
      await tid(page, "to-verify").click();
      await expect(tid(page, "monitor-verify")).toHaveAttribute("data-expanded", "true");
      const reconcile = tid(page, "check-data.reconcile");
      await expect(page.getByRole("group", { name: "Order-to-booking reconciliation" })).toContainText("Orders match bookings");
      await reconcile.check();
      await tid(page, "check-service.errorRate").check();
      // Selections survive a monitor switch.
      await show(page, "signals");
      await show(page, "verify");
      await expect(reconcile).toBeChecked();
      await shot(page, `${device.name}-4-verify`);
      await tid(page, "submit-recovery").click();
      await expect(tid(page, "verdict")).toHaveText("Recovery verified");
      await expect(tid(page, "result-data.reconcile")).toContainText("Pass");
      await expect(tid(page, "explain-button")).toBeVisible();
      await tid(page, "explain-button").click();
      await expect(tid(page, "explain-result")).toBeVisible();
      await expect(tid(page, "incident-state")).toHaveText("Debrief ready");
      await shot(page, `${device.name}-5-debrief`);
    });
  });
}
