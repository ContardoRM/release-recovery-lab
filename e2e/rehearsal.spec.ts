import { expect, test, type Page } from "@playwright/test";
// Demo rehearsal. Every test opens a clean context. Screenshots go to screenshots/rehearsal/.
// Click sequence: Close incident > Replay from minute 15 > Roll back to v2.40.3 > Run backfill 0147b >
// Wait 5 minutes and watch > Open verification > tick two boxes > Run checks and decide.
const tid = (page: Page, id: string) => page.getByTestId(id);
const DEVICES = [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "mobile", viewport: { width: 390, height: 844 } },
];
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
for (const dev of DEVICES) {
  test.describe(dev.name, () => {
    test(`full demo path to Recovery verified (${dev.name})`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: dev.viewport });
      const page = await ctx.newPage();
      const shot = (n: string) => page.screenshot({ path: `screenshots/rehearsal/${dev.name}-${n}.png` });
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      // The opening keeps the mystery.
      expect(await page.content()).not.toMatch(/1,840|bookings lost/);
      await page.getByRole("button", { name: "Close incident" }).click();
      await expect(tid(page, "quick-reveal")).toHaveText("1,840 bookings lost");
      await expect(tid(page, "quick-outcome")).toContainText("The loss went undetected");
      await shot("1-reveal");
      await page.getByRole("link", { name: "Replay from minute 15" }).click();
      await expect(page).toHaveURL(/\/play$/);
      await page.waitForLoadState("networkidle");
      await show(page, "control");
      await expect(tid(page, "pending-note")).toHaveCount(0);
      await page.getByRole("button", { name: /Roll back to v2\.40\.3/ }).click();
      await expect(tid(page, "pending-note")).toHaveText("New bad writes stopped. 1,840 existing orders still need repair.");
      await page.getByRole("button", { name: /Run backfill 0147b/ }).click();
      // The explanation is visible before "Wait 5 minutes" is chosen.
      const wait = page.getByRole("button", { name: /Wait 5 minutes and watch/ });
      await expect(tid(page, "pending-note")).toHaveText(
        "Backfill pass 1 of 2 complete. 920 rows remain. The next pass runs in 5 simulated minutes.",
      );
      await expect(tid(page, "pending-note")).toBeInViewport();
      await expect(wait).toBeVisible();
      await shot("2-backfill-pass-1");
      await wait.click();
      await expect(tid(page, "pending-note")).toHaveCount(0); // pass 2 is done, nothing pending
      await expect(tid(page, "outcome")).not.toContainText("Backfill pass 1 of 2");
      await page.getByRole("button", { name: "Open verification" }).click();
      await show(page, "verify");
      await page.getByLabel("p95 latency is within 10% of baseline").check();
      await page.getByLabel("Orders match bookings in delivery_slots").check();
      await page.getByRole("button", { name: "Run checks and decide" }).click();
      await expect(tid(page, "verdict")).toHaveText("Recovery verified");
      await expect(tid(page, "sum-reconcile")).toHaveText("Reconciliation Pass");
      await expect(tid(page, "sum-lost")).toHaveText("0 bookings lost");
      await shot("3-verdict");
      await ctx.close();
    });
    test(`Check bookings ending keeps the incident open (${dev.name})`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: dev.viewport });
      const page = await ctx.newPage();
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: "Check bookings" }).click();
      await expect(tid(page, "quick-reveal")).toHaveText("1,840 bookings lost");
      await expect(tid(page, "quick-outcome")).toHaveText("You found the loss. Keep the incident open.");
      await expect(tid(page, "quick-cause")).toContainText("0147_down");
      await expect(page.getByText("1,840")).toHaveCount(1);
      await page.screenshot({ path: `screenshots/rehearsal/${dev.name}-alt-check-bookings.png` });
      await ctx.close();
    });
    test(`alternate routes never show the wrong pending note (${dev.name})`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: dev.viewport });
      const page = await ctx.newPage();
      await page.goto("/play");
      await page.waitForLoadState("networkidle");
      await show(page, "control");
      // Backfill started while bad writes continue: figures come from the engine, with the caveat.
      await page.getByRole("button", { name: /Run backfill 0147b/ }).click();
      await expect(tid(page, "pending-note")).toContainText("Backfill pass 1 of 2 complete. 920 rows remain.");
      await expect(tid(page, "pending-note")).toContainText("New bad writes are still adding rows");
      await ctx.close();
      const ctx2 = await browser.newContext({ viewport: dev.viewport });
      const p2 = await ctx2.newPage();
      await p2.goto("/play");
      await p2.waitForLoadState("networkidle");
      await show(p2, "control");
      await p2.getByRole("button", { name: /Roll back to v2\.40\.3/ }).click();
      await p2.getByRole("button", { name: /Run down-migration 0147_down/ }).click();
      await expect(tid(p2, "pending-note")).toHaveCount(0);
      await ctx2.close();
    });
  });
}
