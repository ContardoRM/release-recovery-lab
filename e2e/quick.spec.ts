import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const tid = (page: Page, id: string) => page.getByTestId(id);
const PHONE = { width: 360, height: 740 };

async function noAxeViolations(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

// Playwright gives every test a fresh browser context, so each test below is a fresh session.
test.use({ viewport: PHONE });

test("opening screen shows the question, two signals and two actions, and fits 360 x 740", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
  await expect(page.getByText("You\u2019re on call for a grocery delivery company. Checkout recovered after a rollback. Decide whether it\u2019s safe to close.")).toBeVisible();
  await expect(tid(page, "quick-signal-error")).toHaveText("Checkout 0.4% \u00b7 Healthy");
  await expect(tid(page, "quick-signal-bookings")).toHaveText("Delivery bookings \u00b7 Not verified");
  await expect(page.getByRole("button", { name: "Close incident" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Check bookings" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start the full simulation at minute 15" })).toBeVisible();

  // The loss count is not on the page, visible or hidden, until the player chooses.
  const html = await page.content();
  expect(html).not.toContain("1,840");
  expect(html).not.toContain("1840");
  expect(html).not.toMatch(/lost|no matching booking/i);

  // Fit: question and both actions inside the 360 x 740 viewport, no horizontal overflow.
  const box = async (loc: ReturnType<Page["locator"]>) => (await loc.boundingBox())!;
  const h1 = await box(page.getByRole("heading", { level: 1 }));
  const close = await box(page.getByRole("button", { name: "Close incident" }));
  const check = await box(page.getByRole("button", { name: "Check bookings" }));
  const link = await box(page.getByRole("link", { name: "Start the full simulation at minute 15" }));
  for (const [name, b] of Object.entries({ h1, close, check, link })) {
    expect(b.y, `${name} top`).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height, `${name} bottom`).toBeLessThanOrEqual(PHONE.height);
    expect(b.x + b.width, `${name} right edge`).toBeLessThanOrEqual(PHONE.width);
  }
  expect(Math.min(close.height, check.height)).toBeGreaterThanOrEqual(44); // touch target
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }));
  expect(m.sw).toBeLessThanOrEqual(PHONE.width);
  console.log(`360x740 layout: h1 bottom ${Math.round(h1.y + h1.height)}px, actions bottom ${Math.round(Math.max(close.y + close.height, check.y + check.height))}px, page height ${m.sh}px`);

  await noAxeViolations(page);
  // Independent of Bedrock: no API call, no POST.
  expect(requests.filter((r) => r.startsWith("POST") || r.includes("/api/"))).toEqual([]);
});

test("Check bookings reveals the reconciliation failure and asks to keep the incident open", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await page.goto("/");
  await tid(page, "quick-check").click();

  await expect(tid(page, "quick-both-checkout")).toHaveText("Checkout 0.4% \u00b7 Healthy");
  await expect(tid(page, "quick-both-bookings")).toContainText("Reconciliation Fail");
  await expect(tid(page, "quick-reveal")).toHaveText("1,840 bookings lost");
  await expect(tid(page, "quick-outcome")).toHaveText("You found the loss. Keep the incident open.");
  await expect(page.getByText("1,840")).toHaveCount(1); // the figure appears once
  await expect(tid(page, "quick-cause")).toContainText("0147_down");
  await expect(page.getByRole("button", { name: "Close incident" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Replay from minute 15" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await noAxeViolations(page);
  expect(requests.filter((r) => r.startsWith("POST") || r.includes("/api/"))).toEqual([]);
});

test("Close incident reports the undetected loss once", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await page.goto("/");
  await tid(page, "quick-close").click();

  await expect(tid(page, "quick-reveal")).toHaveText("1,840 bookings lost");
  await expect(tid(page, "quick-both-checkout")).toHaveText("Checkout 0.4% \u00b7 Healthy");
  await expect(tid(page, "quick-both-bookings")).toContainText("Reconciliation Fail");
  await expect(tid(page, "quick-outcome")).toHaveText("The loss went undetected. Reconciliation would have caught it.");
  await expect(tid(page, "quick-cause")).toContainText("0147_down");
  await expect(page.getByText("1,840")).toHaveCount(1); // the figure appears once
  await expect(page.getByRole("link", { name: "Replay from minute 15" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await noAxeViolations(page);
  expect(requests.filter((r) => r.startsWith("POST") || r.includes("/api/"))).toEqual([]);
});

test("Try again returns to a fresh opening screen from both endings", async ({ page }) => {
  await page.goto("/");
  for (const choice of ["quick-check", "quick-close"]) {
    await tid(page, choice).click();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
    await expect(tid(page, "quick-signal-bookings")).toHaveText("Delivery bookings \u00b7 Not verified");
    expect(await page.content()).not.toContain("1,840");
  }
});

test("the full simulator is reachable from the opening screen and from both endings", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Start the full simulation at minute 15" }).click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByRole("heading", { level: 1, name: "Release Recovery Lab" })).toBeVisible();
  await expect(tid(page, "signal-missing-value")).toHaveText("1,840");
  await page.getByTestId("back-to-quick").click();
  await expect(page).toHaveURL(/\/$/);

  for (const choice of ["quick-check", "quick-close"]) {
    await page.goto("/");
    await tid(page, choice).click();
    await page.getByRole("link", { name: "Replay from minute 15" }).click();
    await expect(page).toHaveURL(/\/play$/);
    await expect(tid(page, "incident-status")).toBeVisible();
  }
});
