import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Run against the published preview with E2E_BASE_URL. Every test gets a fresh browser context (no cookies, no cache).
test.use({ viewport: { width: 360, height: 740 } });

test("first load and refresh on / show the Quick Challenge", async ({ page }) => {
  const first = await page.goto("/");
  expect(first?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
  await expect(page.getByTestId("quick-ask")).toHaveAttribute("data-testid", "quick-ask");
  expect(await page.locator("main").getAttribute("data-theme")).toBe("console");

  const again = await page.reload();
  expect(again?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
  expect(await page.content()).not.toContain("1,840");
});

test("opening fits 360 x 740: the question and both actions are visible without scrolling", async ({ page }) => {
  await page.goto("/");
  for (const name of ["Close incident", "Check bookings"]) {
    const b = await page.getByRole("button", { name }).boundingBox();
    expect(b, name).not.toBeNull();
    expect(b!.y + b!.height, `${name} bottom`).toBeLessThanOrEqual(740);
    expect(b!.x + b!.width, `${name} right`).toBeLessThanOrEqual(360);
  }
  const h1 = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
  expect(h1.y + h1.height).toBeLessThanOrEqual(740);
  // The chart may continue below the fold. Nothing overflows sideways.
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth }));
  expect(m.sw).toBeLessThanOrEqual(360);
});

test("Close incident ending shows the reveal, both statuses and Replay within 360 x 740", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("quick-close").click();
  await expect(page.getByTestId("quick-reveal")).toHaveText("1,840 bookings lost");
  await expect(page.getByTestId("quick-both-checkout")).toHaveText("Checkout 0.4% \u00b7 Healthy");
  await expect(page.getByTestId("quick-both-bookings")).toContainText("Reconciliation Fail");
  const both = await page.getByTestId("quick-both").boundingBox();
  expect(both!.y + both!.height).toBeLessThanOrEqual(740);
  await expect(page.getByRole("link", { name: "Replay from minute 15" })).toBeVisible();
  const v = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(v.violations.map((x) => x.id)).toEqual([]);
});

test("Check bookings outcome, Try again, then /play", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("quick-check").click();
  await expect(page.getByTestId("quick-reveal")).toHaveText("1,840 bookings lost");
  await expect(page.getByTestId("quick-outcome")).toHaveText("You found the loss. Keep the incident open.");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
  await page.getByRole("link", { name: "Start the full simulation at minute 15" }).click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId("signal-missing-value")).toHaveText("1,840");
  const res = await page.reload();
  expect(res?.status()).toBe(200);
  await expect(page.getByTestId("minute")).toHaveText("15");
});

test("exploration routes are not published", async ({ request }) => {
  for (const path of ["/explore/terminal", "/explore/console", "/explore"]) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect(r.status(), path).toBe(404);
  }
});

test("Bedrock stays disabled on the public preview", async ({ request }) => {
  const r = await request.post("/api/explain", {
    data: { path: ["rollback", "runDownMigration"], decision: "declare_recovered", checks: ["service.errorRate", "data.reconcile"] },
  });
  expect(r.status()).toBe(200);
  const j = await r.json();
  expect(j).toMatchObject({ verdict: "data_loss", source: "fallback", fallbackReason: "disabled" });
  expect(j.usage).toBeUndefined();
});
