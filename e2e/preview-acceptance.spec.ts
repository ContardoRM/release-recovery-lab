import { expect, test, type Page } from "@playwright/test";
// Acceptance walk of the deployed preview from a clean browser context (no cookies, no storage).
// Run: E2E_BASE_URL=<stable url> npx playwright test e2e/preview-acceptance.spec.ts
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
async function enterFromQuick(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
  await expect(tid(page, "quick-ask")).toBeVisible();
  await page.getByRole("link", { name: "Start the full simulation at minute 15" }).first().click();
  await expect(page).toHaveURL(/\/play$/);
  await page.waitForLoadState("networkidle"); // a click before hydration would be lost
  await expect(tid(page, "incident-status")).toBeVisible();
}
async function play(page: Page, actions: string[], checks: string[]) {
  await show(page, "control");
  for (const a of actions) await tid(page, `action-${a}`).click();
  await tid(page, "to-verify").click();
  await expect(tid(page, "monitor-verify")).toHaveAttribute("data-expanded", "true");
  for (const c of checks) await tid(page, `check-${c}`).check();
  await tid(page, "submit-recovery").click();
  await expect(tid(page, "verdict")).toBeVisible();
}
const OUTCOMES = {
  pass: { actions: ["rollback", "runBackfill", "waitAndWatch", "waitAndWatch"], checks: ["service.errorRate", "data.reconcile"], title: "Recovery verified", id: "recovered_verified", rec: "Pass", lost: "0 bookings lost" },
  fail: { actions: ["rollback", "runDownMigration"], checks: ["service.errorRate", "data.reconcile"], title: "Bookings lost", id: "data_loss", rec: "Fail", lost: "1,840 bookings lost" },
  notrun: { actions: ["rollback", "runDownMigration"], checks: ["service.errorRate", "service.p95", "data.nullCount"], title: "Bookings lost", id: "data_loss", rec: "Not run", lost: "1,840 bookings lost" },
} as const;
for (const [name, o] of Object.entries(OUTCOMES)) {
  test(`preview outcome: ${name} (reconciliation ${o.rec})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await enterFromQuick(page);
    await play(page, [...o.actions], [...o.checks]);
    await expect(tid(page, "verdict")).toHaveText(o.title);
    await expect(tid(page, "verdict")).toHaveAttribute("data-verdict", o.id);
    await expect(tid(page, "sum-checkout")).toHaveText("Checkout 0.4% · Healthy");
    await expect(tid(page, "sum-reconcile")).toHaveText(`Reconciliation ${o.rec}`);
    await expect(tid(page, "sum-lost")).toHaveText(o.lost);
    if (name === "fail" || name === "pass") {
      const [resp] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith("/api/explain") && r.request().method() === "POST"),
        tid(page, "explain-button").click(),
      ]);
      expect(resp.status()).toBe(200);
      expect(await resp.json()).toMatchObject({ verdict: o.id, source: "fallback", fallbackReason: "disabled" });
      await expect(tid(page, "explain-result")).toHaveAttribute("data-source", "fallback");
      await expect(tid(page, "explain-note")).toContainText("turned off");
      await expect(tid(page, "verdict")).toHaveText(o.title); // the explanation does not change it
      await expect(tid(page, "verdict")).toHaveAttribute("data-verdict", o.id);
    }
    await ctx.close();
  });
}
for (const dev of [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "mobile", viewport: { width: 390, height: 844 } },
]) {
  test(`preview screenshot: Fail outcome before Explain (${dev.name})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: dev.viewport });
    const page = await ctx.newPage();
    await enterFromQuick(page);
    const o = OUTCOMES.fail;
    await play(page, [...o.actions], [...o.checks]);
    await expect(tid(page, "sum-reconcile")).toHaveText("Reconciliation Fail");
    await expect(tid(page, "sum-checkout")).toHaveText("Checkout 0.4% · Healthy");
    await expect(tid(page, "sum-lost")).toHaveText("1,840 bookings lost");
    await expect(tid(page, "explain-result")).toHaveCount(0);
    for (const id of ["sum-checkout", "sum-reconcile", "sum-lost"]) await expect(tid(page, id)).toBeInViewport();
    await page.screenshot({ path: `screenshots/preview/${dev.name}-fail-before-explain.png` });
    await ctx.close();
  });
}
