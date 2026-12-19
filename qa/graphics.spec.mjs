import { expect, test } from "@playwright/test";

test("lighting, quality and opt-in effects survive seat selection on mobile", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (/THREE.WebGLProgram: Shader Error/.test(msg.text())) errors.push(msg.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const button = page.getByRole("button", { name: "Stadium settings" });
  const dialog = page.getByRole("dialog", { name: "Stadium settings" });
  const atmosphere = dialog.getByRole("switch", { name: "Matchday atmosphere" });
  await button.click();
  await expect(atmosphere).not.toBeChecked();
  await expect(dialog.getByRole("switch", { name: "Stadium sound" })).not.toBeChecked();
  await dialog.getByRole("button", { name: "Sunset" }).click();
  await dialog.getByRole("combobox").selectOption("low");
  await atmosphere.check();
  await page.keyboard.press("Escape");

  await page.goto("/?fixture=8");
  await page.locator(".finderToggle").waitFor();
  await button.click();
  await expect(dialog.getByRole("button", { name: "Sunset" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByRole("combobox")).toHaveValue("low");
  await dialog.getByRole("combobox").selectOption("high");
  await page.keyboard.press("Escape");
  await page.locator(".finderToggle").click();
  await page.locator(".seatResult").first().click();
  await page.locator(".walkStart").click();
  await expect(button).toHaveCount(0);
  await page.locator(".walkSkip").click();
  await button.click();
  await expect(atmosphere).toBeChecked();
  await atmosphere.uncheck();
  await expect(dialog.getByRole("combobox")).toHaveValue("high");
  await page.keyboard.press("Escape");
  await expect(page.locator(".walkStart")).toBeEnabled();
  expect(errors).toEqual([]);
});
