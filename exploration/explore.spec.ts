import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { appendFileSync, mkdirSync } from "node:fs";

// Local design exploration. Both treatments are rendered by the same component and the same engine fixture.
const OUT = "/tmp/shots/explore";
mkdirSync(OUT, { recursive: true });

const THEMES = ["terminal", "console"] as const;
const VIEWS = [
  { name: "mobile", width: 360, height: 740 },
  { name: "desktop", width: 1280, height: 800 },
] as const;

const tid = (page: Page, id: string) => page.getByTestId(id);

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

async function rect(page: Page, testid: string) {
  const b = await tid(page, testid).boundingBox();
  if (!b) throw new Error(`no box for ${testid}`);
  return { top: Math.round(b.y), bottom: Math.round(b.y + b.height), right: Math.round(b.x + b.width) };
}

async function focusRing(page: Page) {
  return page.evaluate(() => {
    const s = getComputedStyle(document.activeElement as Element);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), tag: (document.activeElement as HTMLElement).tagName, text: (document.activeElement as HTMLElement).innerText.slice(0, 40) };
  });
}

function record(o: Record<string, unknown>) {
  appendFileSync(`${OUT}/metrics.jsonl`, JSON.stringify(o) + "\n");
}

for (const theme of THEMES) {
  for (const view of VIEWS) {
    test.describe(`${theme} @ ${view.name} ${view.width}x${view.height}`, () => {
      test.use({ viewport: { width: view.width, height: view.height } });
      const mobile = view.name === "mobile";
      const tag = `${theme}-${view.name}`;

      test("opening: question, both signals and both actions are visible; contrast and focus pass", async ({ page }) => {
        await page.goto(`/explore/${theme}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
        await expect(tid(page, "quick-signal-error")).toHaveText("Checkout error rate: 0.4% \u00b7 Healthy");
        await expect(tid(page, "quick-signal-bookings")).toHaveText("Delivery bookings: Not verified");
        expect(await page.content()).not.toContain("1,840");

        const h1 = await page.getByRole("heading", { level: 1 }).boundingBox();
        const sigE = await rect(page, "quick-signal-error");
        const sigB = await rect(page, "quick-signal-bookings");
        const close = await rect(page, "quick-close");
        const check = await rect(page, "quick-check");
        const m = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth }));
        const wordsAbove = await page.evaluate(() => {
          const btn = document.querySelector('[data-testid="quick-close"]') as HTMLElement;
          const top = btn.getBoundingClientRect().top;
          return Array.from(document.querySelectorAll("main *"))
            .filter((e) => e.children.length === 0 && (e as HTMLElement).getBoundingClientRect().bottom <= top && (e as HTMLElement).innerText?.trim())
            .map((e) => (e as HTMLElement).innerText.trim()).join(" ").split(/\s+/).length;
        });
        record({ tag, screen: "opening", h1Bottom: Math.round(h1!.y + h1!.height), signalsBottom: Math.max(sigE.bottom, sigB.bottom), actionsTop: Math.min(close.top, check.top), actionsBottom: Math.max(close.bottom, check.bottom), pageHeight: m.sh, wordsAboveActions: wordsAbove });

        if (mobile) {
          for (const [n, r] of Object.entries({ sigE, sigB, close, check })) {
            expect(r.bottom, `${n} bottom`).toBeLessThanOrEqual(view.height);
            expect(r.right, `${n} right`).toBeLessThanOrEqual(view.width);
          }
          expect(m.sw).toBeLessThanOrEqual(view.width);
        }
        await page.screenshot({ path: `${OUT}/${tag}-1-opening.png` });
        expect(await axe(page)).toEqual([]);

        // Keyboard: Tab reaches the full-simulator link, then both actions, each with a visible ring.
        const stops: string[] = [];
        for (let i = 0; i < 3; i++) {
          await page.keyboard.press("Tab");
          const f = await focusRing(page);
          stops.push(f.text);
          expect(f.style, `focus ring on "${f.text}"`).not.toBe("none");
          expect(f.width).toBeGreaterThanOrEqual(2);
        }
        record({ tag, screen: "opening", tabStopsToBothActions: stops });
        expect(stops.join("|")).toMatch(/Close incident/);
        expect(stops.join("|")).toMatch(/Check bookings/);
        await page.screenshot({ path: `${OUT}/${tag}-1b-opening-focus.png` });
      });

      for (const choice of ["check", "close"] as const) {
        test(`reveal after ${choice}: missing bookings is the main reveal, next to healthy checkout`, async ({ page }) => {
          await page.goto(`/explore/${theme}`);
          await tid(page, `quick-${choice}`).click();

          const reveal = tid(page, "quick-reveal");
          await expect(reveal).toHaveText("1,840 orders are missing a delivery booking");
          await expect(tid(page, "quick-both-checkout")).toHaveText("Checkout error rate: 0.4% \u00b7 Healthy");
          await expect(tid(page, "quick-both-bookings")).toHaveText("Delivery bookings: 1,840 \u00b7 Missing");
          await expect(tid(page, choice === "check" ? "quick-result-head" : "quick-evidence")).toHaveText("Reconciliation failed. 1,840 orders have no matching booking.");
          await expect(page.getByRole("heading", { level: 1 })).toBeFocused();

          const fontSize = await reveal.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
          const bodySize = await tid(page, "quick-both-checkout").evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
          const r = await rect(page, "quick-reveal");
          const both = await rect(page, "quick-both");
          const ev = await rect(page, choice === "check" ? "quick-result-head" : "quick-evidence");
          const end = await rect(page, "quick-end");
          const m = await page.evaluate(() => document.documentElement.scrollHeight);
          record({ tag, screen: `reveal-${choice}`, revealTop: r.top, revealBottom: r.bottom, revealFont: fontSize, bodyFont: bodySize, bothBottom: both.bottom, evidenceBottom: ev.bottom, endBottom: end.bottom, pageHeight: m, endVisibleWithoutScroll: end.bottom <= view.height });

          if (mobile) {
            // The reveal, both statuses and the supporting evidence must all be on the first screen.
            expect(r.top).toBeLessThan(view.height / 2);
            expect(both.bottom).toBeLessThanOrEqual(view.height);
            expect(ev.bottom).toBeLessThanOrEqual(view.height);
          }
          expect(fontSize).toBeGreaterThan(bodySize * 1.5);
          await page.screenshot({ path: `${OUT}/${tag}-2-${choice}.png` });
          expect(await axe(page)).toEqual([]);

          // Status is carried by words, not only by color.
          await expect(tid(page, "quick-both-checkout")).toContainText("Healthy");
          await expect(tid(page, "quick-both-bookings")).toContainText("Missing");

          // Both endings still offer the two exits, reachable by keyboard.
          await page.keyboard.press("Tab");
          const f = await focusRing(page);
          expect(f.style).not.toBe("none");
          await expect(page.getByRole("link", { name: "Open the incident room" })).toBeVisible();
          await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
        });
      }
    });
  }
}
