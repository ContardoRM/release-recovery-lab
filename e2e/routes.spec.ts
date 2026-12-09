import { expect, test } from "@playwright/test";

test("/play opens from a direct link and survives a refresh, and / is the Quick Challenge", async ({ page }) => {
  const res = await page.goto("/play");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Release Recovery Lab" })).toBeVisible();
  await expect(page.getByTestId("signal-missing-value")).toHaveText("1,840");

  await page.getByTestId("expand-control").click();
  await page.getByTestId("action-rollback").click();
  await expect(page.getByTestId("signal-rollout-value")).toHaveText("0%");

  const reloaded = await page.reload();
  expect(reloaded?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Release Recovery Lab" })).toBeVisible();
  await expect(page.getByTestId("signal-rollout-value")).toHaveText("25%"); // a refresh restarts the simulation
  await expect(page.getByTestId("minute")).toHaveText("15");

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
  const home = await page.reload();
  expect(home?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout is back. Can you close the incident?");
});
