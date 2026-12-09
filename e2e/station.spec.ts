import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
const tid = (page: Page, id: string) => page.getByTestId(id);
const DEVICES = [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "mobile", viewport: { width: 390, height: 844 } },
];
async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
async function inView(page: Page, id: string, vp: { width: number; height: number }) {
  const b = (await tid(page, id).boundingBox())!;
  expect(b, id).not.toBeNull();
  expect(b.y, `${id} top`).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height, `${id} bottom`).toBeLessThanOrEqual(vp.height);
  expect(b.x + b.width, `${id} right`).toBeLessThanOrEqual(vp.width);
}
async function show(page: Page, id: "signals" | "control" | "verify") {
  const mon = tid(page, `monitor-${id}`);
  if (await mon.isVisible()) return;
  await expect(async () => {
    const nav = tid(page, `nav-${id}`);
    if (await nav.isVisible()) await nav.click();
    else await tid(page, `expand-${id}`).click();
    await expect(mon).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}
const activeTestId = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("data-testid") ?? document.activeElement?.id ?? "");
async function openQuick(page: Page) {
  await page.goto("/");
  await page.waitForLoadState("networkidle"); // clicks before hydration would be lost
}
for (const dev of DEVICES) {
  test.describe(dev.name, () => {
    test.use({ viewport: dev.viewport });
    test(`Quick Challenge opening keeps the question and both decisions in view (${dev.name})`, async ({ page }) => {
      await openQuick(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
      await inView(page, "quick-signal-error", dev.viewport);
      await inView(page, "quick-close", dev.viewport);
      await inView(page, "quick-check", dev.viewport);
      const h1 = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      expect(h1.y + h1.height).toBeLessThanOrEqual(dev.viewport.height);
      await expect(tid(page, "quick-signal-error")).toHaveText("Checkout 0.4% \u00b7 Healthy");
      await expect(tid(page, "quick-signal-bookings")).toHaveText("Delivery bookings \u00b7 Not verified");
      // The chart is the largest element on the page, and the rollback is marked from scenario data.
      const chart = (await tid(page, "quick-chart").boundingBox())!;
      const col = (await tid(page, "quick-signal-error").boundingBox())!;
      expect(chart.height).toBeGreaterThanOrEqual(col.height * 3);
      await expect(tid(page, "chart-marker")).toHaveCount(1);
      await expect(tid(page, "chart-marker")).toHaveAttribute("data-minute", "20");
      await expect(tid(page, "chart-marker")).toContainText("Rollback");
      // Same status bar as the room.
      await expect(tid(page, "sb-org")).toHaveText("Harborline / slot-api");
      await expect(tid(page, "sb-sim")).toHaveText("SIMULATION");
      await expect(tid(page, "minute")).toHaveText("30");
      // No spoiler before the player chooses.
      const html = await page.content();
      expect(html).not.toContain("1,840");
      expect(html).not.toMatch(/bookings lost|no matching booking/i);
      expect(html).not.toMatch(/0147_down|down-migration|Cause:/i); // the cause stays hidden too
      await expect(tid(page, "quick-cause")).toHaveCount(0);
      await axe(page);
    });
    test(`Check bookings keeps checkout healthy in view and shows the loss next to the reconciliation (${dev.name})`, async ({ page }) => {
      await openQuick(page);
      await tid(page, "quick-check").click();
      await expect(tid(page, "quick-both-checkout")).toHaveText("Checkout 0.4% \u00b7 Healthy");
      await expect(tid(page, "quick-both-bookings")).toContainText("Reconciliation Fail");
      await expect(tid(page, "quick-reveal")).toHaveText("1,840 bookings lost");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("1,840 bookings lost");
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await expect(tid(page, "quick-outcome")).toHaveText("You found the loss. Keep the incident open.");
      await expect(tid(page, "quick-why")).toHaveCount(0);
      await expect(page.getByText("Checkout looked healthy the whole time")).toHaveCount(0);
      // The cause sits under the reconciliation and names the migration, table and minute from the run's history.
      await expect(tid(page, "quick-cause")).toHaveText(
        "Cause: the down-migration 0147_down ran at minute 25 and dropped delivery_slots, which held the only copy of those bookings.",
      );
      const rec = (await tid(page, "quick-both-bookings").boundingBox())!;
      const cause = (await tid(page, "quick-cause").boundingBox())!;
      expect(cause.y).toBeGreaterThanOrEqual(rec.y + rec.height - 1);
      await expect(tid(page, "chart-marker")).toHaveAttribute("data-minute", "20"); // the rollback stays on the curve
      for (const id of ["quick-both-checkout", "quick-both-bookings", "quick-cause", "quick-end"]) await inView(page, id, dev.viewport);
      // Replay is the main action, offered before "Try again".
      const replay = page.getByRole("link", { name: "Replay from minute 15" });
      await expect(replay).toBeVisible();
      await expect(replay).toHaveClass(/primary/);
      const rb = (await replay.boundingBox())!;
      const tb = (await page.getByRole("button", { name: "Try again" }).boundingBox())!;
      expect(rb.x < tb.x || rb.y < tb.y).toBe(true);
      await axe(page);
    });
    test(`Close incident keeps its outcome and offers Replay (${dev.name})`, async ({ page }) => {
      await openQuick(page);
      await tid(page, "quick-close").click();
      await expect(tid(page, "quick-outcome")).toHaveText("The loss went undetected. Reconciliation would have caught it.");
      await expect(tid(page, "quick-loss")).toHaveCount(0);
      await expect(tid(page, "quick-both-checkout")).toHaveText("Checkout 0.4% \u00b7 Healthy");
      await expect(tid(page, "quick-reveal")).toHaveText("1,840 bookings lost");
      await expect(tid(page, "quick-cause")).toContainText("down-migration 0147_down ran at minute 25");
      await expect(page.getByRole("link", { name: "Replay from minute 15" })).toBeVisible();
      await axe(page);
    });
    test(`Replay opens the room at minute 15 with the rollout at 25%, and the first action updates clock, log and metrics (${dev.name})`, async ({ page }) => {
      const shot = (n: string) => page.screenshot({ path: `screenshots/station/${dev.name}-${n}.png` });
      await openQuick(page);
      await shot("1-open");
      await tid(page, "quick-check").click();
      await expect(tid(page, "quick-reveal")).toHaveText("1,840 bookings lost");
      await shot("2-reveal-1840");
      await page.getByRole("link", { name: "Replay from minute 15" }).click();
      await expect(page).toHaveURL(/\/play$/);
      await page.waitForLoadState("networkidle");
      // Same bar as the Quick Challenge, now at the start of the simulation.
      await expect(tid(page, "sb-org")).toHaveText("Harborline / slot-api");
      await expect(tid(page, "sb-sim")).toHaveText("SIMULATION");
      await expect(tid(page, "incident-state")).toHaveText("Checkout degraded");
      await expect(tid(page, "minute")).toHaveText("15");
      await expect(tid(page, "signal-rollout-value")).toHaveText("25%");
      await expect(tid(page, "signal-missing-value")).toHaveText("1,840");
      await expect(tid(page, "log-row")).toHaveCount(5);
      await shot("3-room-replay");
      await axe(page);
      // First action: rollback.
      await show(page, "control");
      await tid(page, "action-rollback").click();
      await expect(tid(page, "minute")).toHaveText("20");
      const rows = tid(page, "log-row");
      await expect(rows).toHaveCount(8); // 5 seed rows, the action, the engine's rollback event, what changed
      // Newest step first. Inside a step the rows read in order: the action, the engine event, what changed.
      await expect(rows.nth(0)).toContainText("min 20");
      await expect(rows.nth(0)).toContainText("Roll back to v2.40.3 (simulated, +5 min)");
      await expect(rows.nth(1)).toContainText("Rollback to v2.40.3 completed.");
      await expect(rows.nth(2)).toContainText("errors 6.1% (no change)");
      await expect(rows.nth(2)).toContainText("missing slot_ref 1,840 (no change)");
      await expect(rows.nth(0)).toHaveAttribute("data-latest", "true");
      await expect(rows.nth(2)).toHaveAttribute("data-latest", "true");
      await expect(rows.nth(3)).toHaveAttribute("data-latest", "false");
      await expect(tid(page, "outcome")).toContainText("Simulated time is now minute 20");
      // Metrics that the action changes move, and the ones it does not change say so.
      await show(page, "signals");
      await expect(tid(page, "signal-rollout-value")).toHaveText("0%");
      await expect(tid(page, "signal-error-rate-value")).toHaveText("6.1%");
      await expect(tid(page, "signal-error-rate-delta")).toContainText("no change");
      await expect(tid(page, "signal-missing-value")).toHaveText("1,840");
      await expect(tid(page, "chart-marker")).toHaveAttribute("data-minute", "20"); // the rollback, from the engine event
      // No wall clock anywhere in the log.
      expect(await tid(page, "events-list").innerText()).not.toMatch(/\b\d{1,2}:\d{2}\b/);
      if (dev.name === "mobile") {
        await shot("4-after-action-signals");
        await show(page, "control");
        await shot("4-after-action");
        await show(page, "signals");
        await page.getByRole("heading", { name: "Event log" }).scrollIntoViewIfNeeded();
        await shot("4-after-action-log");
      } else {
        await shot("4-after-action");
      }
      await axe(page);
    });
    test(`command palette: keyboard, same rules as the buttons, Esc returns focus (${dev.name})`, async ({ page }) => {
      await page.goto("/play");
      await page.waitForLoadState("networkidle");
      const open = tid(page, "palette-open");
      await expect(open).toBeVisible();
      // Focus a control inside the room, open with Ctrl+K, close with Esc: focus returns to that control.
      await show(page, "control");
      const rollback = tid(page, "action-rollback");
      await rollback.focus();
      await page.keyboard.press("Control+k");
      await expect(tid(page, "palette")).toBeVisible();
      await expect(tid(page, "palette-input")).toBeFocused();
      await expect(tid(page, "palette")).toContainText("Simulator actions only. Nothing here runs a shell or AWS command.");
      await axe(page);
      await page.keyboard.press("Escape");
      await expect(tid(page, "palette")).toHaveCount(0);
      await expect(rollback).toBeFocused();
      // Cmd+K opens it too, and the visible button works and gets focus back.
      await page.keyboard.press("Meta+k");
      await expect(tid(page, "palette")).toBeVisible();
      await page.keyboard.press("Escape");
      await open.focus();
      await page.keyboard.press("Enter");
      await expect(tid(page, "palette")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(open).toBeFocused();
      // The palette lists exactly the actions the buttons show, and nothing about verification yet.
      await open.click();
      const paletteActs = (await page.locator('[data-testid^="palette-item-act:"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!.replace("palette-item-act:", "")))).sort();
      const buttonActs = (await page.locator('[data-testid^="action-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!.replace("action-", "")))).sort();
      expect(paletteActs).toEqual(buttonActs);
      await expect(tid(page, "palette-item-open-verification")).toHaveCount(0);
      await expect(tid(page, "palette-item-nav:signals")).toHaveText(/Open Signals/);
      // Filter and run with the keyboard: Pause rollout advances the simulated clock like its button.
      await page.keyboard.type("pause");
      await expect(page.locator('[data-testid^="palette-item-"]')).toHaveCount(1);
      await page.keyboard.press("Enter");
      await expect(tid(page, "palette")).toHaveCount(0);
      await expect(tid(page, "minute")).toHaveText("20");
      await expect(tid(page, "log-row").nth(2)).toContainText("errors");
      expect(await activeTestId(page)).toBe("outcome");
      // Rules follow the state: Resume replaces Pause, and Roll back stays until it is used.
      await page.keyboard.press("Control+k");
      await expect(tid(page, "palette-item-act:resumeRollout")).toBeVisible();
      await expect(tid(page, "palette-item-act:pause")).toHaveCount(0);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Escape");
      await expect(tid(page, "minute")).toHaveText("20"); // browsing and closing never advance time
      // Bring the room to a state where verification is enabled, then open it from the palette.
      await page.keyboard.press("Control+k");
      await page.keyboard.type("roll back");
      await page.keyboard.press("Enter");
      await expect(tid(page, "minute")).toHaveText("25");
      await page.keyboard.press("Control+k");
      await page.keyboard.type("down-migration");
      await page.keyboard.press("Enter");
      await expect(tid(page, "minute")).toHaveText("30");
      await expect(tid(page, "ready-banner")).toBeVisible();
      await page.keyboard.press("Control+k");
      await expect(tid(page, "palette-item-open-verification")).toHaveText(/Open verification/);
      await page.keyboard.type("open verification");
      await page.keyboard.press("Enter");
      await expect(tid(page, "monitor-verify")).toBeVisible();
      await expect(page.locator("#mon-verify-h")).toBeFocused();
      await expect(tid(page, "minute")).toHaveText("30");
      // Navigation commands move focus to the pane heading without touching time.
      await page.keyboard.press("Control+k");
      await page.keyboard.type("open signals");
      await page.keyboard.press("Enter");
      await expect(page.locator("#mon-signals-h")).toBeFocused();
      await expect(tid(page, "minute")).toHaveText("30");
    });
  });
}
test("mobile: the palette button is visible and opens the picker", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/play");
  await page.waitForLoadState("networkidle");
  const b = (await tid(page, "palette-open").boundingBox())!;
  expect(b.height).toBeGreaterThanOrEqual(32);
  expect(b.x + b.width).toBeLessThanOrEqual(390);
  await tid(page, "palette-open").click();
  await expect(tid(page, "palette-input")).toBeFocused();
  const p = (await tid(page, "palette").boundingBox())!;
  expect(p.x).toBeGreaterThanOrEqual(0);
  expect(p.x + p.width).toBeLessThanOrEqual(390);
  await page.keyboard.press("Escape");
  await expect(tid(page, "palette-open")).toBeFocused();
});
test("the Quick Challenge palette runs the same handlers as its buttons", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("check");
  await page.keyboard.press("Enter");
  await expect(tid(page, "quick-reveal")).toHaveText("1,840 bookings lost");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("replay");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/play$/);
  await expect(tid(page, "minute")).toHaveText("15");
});
