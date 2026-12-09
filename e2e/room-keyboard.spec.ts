import { expect, test, type Page } from "@playwright/test";
const tid = (page: Page, id: string) => page.getByTestId(id);
const VIEWPORTS = [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "mobile", viewport: { width: 390, height: 844 } },
];
const active = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    return { id: e?.id ?? "", testid: e?.getAttribute("data-testid") ?? "", tag: e?.tagName ?? "" };
  });
/** The focused element must sit between the sticky header and the bottom taskbar (mobile). */
async function expectNotCovered(page: Page) {
  const r = await page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    if (!e || e === document.body) return null;
    const bar = document.querySelector(".taskbar") as HTMLElement | null;
    const head = document.querySelector(".statusbar") as HTMLElement | null;
    if ((bar && bar.contains(e)) || (head && head.contains(e))) return null;
    const b = e.getBoundingClientRect();
    const barTop = bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().top : innerHeight;
    const headBottom = head ? head.getBoundingClientRect().bottom : 0;
    const sticky = head ? getComputedStyle(head).position === "sticky" : false;
    return { top: b.top, bottom: b.bottom, barTop, headBottom: sticky ? headBottom : 0, label: e.getAttribute("data-testid") ?? e.id ?? e.tagName };
  });
  if (!r) return;
  expect(r.bottom, `${r.label} hidden under the bottom bar`).toBeLessThanOrEqual(r.barTop + 1);
  expect(r.top, `${r.label} hidden under the header`).toBeGreaterThanOrEqual(r.headBottom - 1);
}
async function tabTo(page: Page, ids: string[], dir: "Tab" | "Shift+Tab" = "Tab") {
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press(dir);
    const a = await active(page);
    await expectNotCovered(page);
    if (ids.includes(a.testid) || ids.includes(a.id)) return a;
  }
  throw new Error(`keyboard never reached ${ids.join(" or ")}`);
}
const press = async (page: Page, ids: string[], key = "Enter") => {
  await tabTo(page, ids);
  await page.keyboard.press(key);
};
const SCENARIOS = [
  {
    name: "healthy",
    actions: ["action-rollback", "action-runBackfill", "action-waitAndWatch", "action-waitAndWatch"],
    checks: ["check-service.errorRate", "check-data.reconcile"],
    verdict: "Recovery verified",
    reconcile: "Pass",
    lost: "0 bookings lost",
  },
  {
    name: "loss",
    actions: ["action-rollback", "action-runDownMigration"],
    checks: ["check-service.errorRate", "check-service.p95", "check-data.nullCount"],
    verdict: "Bookings lost",
    reconcile: "Not run",
    lost: "1,840 bookings lost",
  },
  {
    name: "loss-reconciled",
    actions: ["action-rollback", "action-runDownMigration"],
    checks: ["check-service.errorRate", "check-data.reconcile"],
    verdict: "Bookings lost",
    reconcile: "Fail",
    lost: "1,840 bookings lost",
  },
];
for (const dev of VIEWPORTS) {
  for (const sc of SCENARIOS) {
    test(`keyboard-only: ${sc.name} flow reaches the verdict (${dev.name})`, async ({ page }) => {
      await page.setViewportSize(dev.viewport);
      await page.goto("/play");
      await page.waitForLoadState("networkidle"); // keys pressed before hydration would be lost
      const shot = (n: string) => page.screenshot({ path: `screenshots/v2/${dev.name}-${sc.name}-${n}.png` });
      // Open Release Control. On desktop its heading takes focus, on mobile the bottom bar keeps it.
      const opened = await tabTo(page, ["expand-control", "nav-control"]);
      await page.keyboard.press("Enter");
      await expect(tid(page, "monitor-control")).toHaveAttribute("data-expanded", "true");
      if (opened.testid === "expand-control") expect((await active(page)).id).toBe("mon-control-h");
      // Act. After each action focus lands on "What changed", and the next Tab reaches the next action.
      for (const a of sc.actions) {
        await press(page, [a]);
        expect((await active(page)).id).toBe("outcome-region");
        await expectNotCovered(page);
      }
      await expect(tid(page, "to-verify")).toHaveText("Open verification");
      // Open verification is the first control of the monitor, with the actions still below it.
      await tabTo(page, ["to-verify"], "Shift+Tab");
      const verifyBtn = await tid(page, "to-verify").boundingBox();
      const firstAction = await page.locator('[data-testid^="action-"]').first().boundingBox();
      expect(verifyBtn!.y).toBeLessThan(firstAction!.y);
      await page.keyboard.press("Enter");
      await expect(tid(page, "monitor-verify")).toHaveAttribute("data-expanded", "true");
      expect((await active(page)).id).toBe("mon-verify-h");
      await shot("1-verify-opened");
      // Verify.
      for (const c of sc.checks) await press(page, [c], "Space");
      await press(page, ["submit-recovery"]);
      // The verdict takes focus, and the three facts sit in view together, before Explain is pressed.
      await expect(tid(page, "verdict")).toHaveText(sc.verdict);
      expect((await active(page)).testid).toBe("verdict-block");
      await expectNotCovered(page);
      await expect(tid(page, "sum-checkout")).toHaveText("Checkout 0.4% · Healthy");
      await expect(tid(page, "sum-reconcile")).toHaveText(`Reconciliation ${sc.reconcile}`);
      await expect(tid(page, "sum-lost")).toHaveText(sc.lost);
      const vh = dev.viewport.height;
      for (const id of ["verdict-block", "sum-checkout", "sum-reconcile", "sum-lost", "explain-button"]) {
        const b = (await tid(page, id).boundingBox())!;
        expect(b.y, `${id} starts in view`).toBeGreaterThanOrEqual(0);
        expect(b.y + b.height, `${id} ends in view`).toBeLessThanOrEqual(vh - (dev.name === "mobile" ? 70 : 0));
      }
      const sumBox = (await tid(page, "debrief-summary").boundingBox())!;
      const exBox = (await tid(page, "explain-button").boundingBox())!;
      expect(exBox.y).toBeGreaterThanOrEqual(sumBox.y + sumBox.height - 1);
      await expect(tid(page, "explain-result")).toHaveCount(0);
      for (const d of await page.locator("details.fold").all()) await expect(d).not.toHaveAttribute("open", "");
      await shot("2-verdict");
      // Technical details and history are folded but readable.
      await tid(page, "explain-button").focus();
      await tabTo(page, ["play-again"]);
      // Scrolled to the end, nothing is hidden behind the bottom bar.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const covered = await page.evaluate(() => {
        const b = document.querySelector('[data-testid="play-again"]') as HTMLElement;
        const r = b.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !(hit === b || b.contains(hit));
      });
      expect(covered).toBe(false);
    });
  }
}
test("mobile: the persistent bar holds the service, state, SIMULATION and the simulated minute", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/play");
  const bar = (await page.locator(".statusbar").boundingBox())!;
  expect(bar.height).toBeLessThan(110);
  await expect(tid(page, "sb-org")).toHaveText("Harborline / slot-api");
  await expect(tid(page, "incident-state")).toBeVisible();
  await expect(tid(page, "sb-sim")).toHaveText("SIMULATION");
  await expect(tid(page, "minute")).toBeVisible();
  await expect(tid(page, "palette-open")).toBeVisible();
  await expect(tid(page, "status-errors")).toBeHidden();
  await expect(tid(page, "nav-verify")).toBeVisible();
  // The bar and the bottom navigation stay put while a long pane scrolls.
  for (const id of ["signals", "control", "verify"] as const) {
    await tid(page, `nav-${id}`).click();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const r = await page.evaluate(() => {
      const nav = document.querySelector(".taskbar")!.getBoundingClientRect();
      const visible = Array.from(document.querySelectorAll(".monitor, .log-slot")).filter((e) => getComputedStyle(e).display !== "none");
      const last = visible[visible.length - 1]!.querySelector(".monitor-body")!.lastElementChild!.getBoundingClientRect();
      const top = document.querySelector(".statusbar")!.getBoundingClientRect();
      return { barTop: nav.top, lastBottom: last.bottom, headTop: top.top, vh: innerHeight, barBottom: nav.bottom };
    });
    expect(r.lastBottom, `${id}: last content under the bar`).toBeLessThanOrEqual(r.barTop + 1);
    expect(r.headTop).toBe(0);
    expect(Math.round(r.barBottom)).toBe(r.vh);
  }
});
