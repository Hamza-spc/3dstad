import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const mail = process.env.TIFO_QA_MAIL;
test.beforeEach(async ({ page }) => {
  expect(mail).toMatch(/\/\.data\/qa\.[\w]+\/\.data\/mail$/);
  // Exercise the real CPU renderer on runners without a GPU.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === "webgl2" ? null : original.call(this, type, ...args);
    };
  });
});

async function submit(page, route, data) {
  const session = await (await page.request.get("/api/tifo/session")).json();
  const res = await page.request.post("/api/tifo/" + route, {
    headers: { "X-XSRF-TOKEN": session.csrf }, data,
  });
  expect(res.status(), route).toBe(200);
}

test("48 teams and day/night controls", async ({ page }) => {
  await page.goto("/groups");
  await expect(page.locator(".groupCard")).toHaveCount(12);
  await expect(page.locator(".teamFlag")).toHaveCount(48);
  const light = page.locator(".lightButton");
  const before = await light.getAttribute("aria-label");
  await light.click();
  await expect(light).not.toHaveAttribute("aria-label", before);
});

test("mobile Atlas recommendation opens a seat and the Skip-only walk", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".askAtlas").click();
  const input = page.locator(".atlasChat input");
  await input.fill("Two seats for Tunisia under €95 each");
  await input.press("Enter");
  await page.locator(".chatLog article button").first().click();
  await page.locator(".walkStart").click();
  await expect(page.locator("main.walking .content button:visible")).toHaveCount(1);
  await page.locator(".walkSkip").click();
  await expect(page.locator(".walkStart")).toBeEnabled();
  await expect(page.locator(".askAtlas")).toHaveCount(0);
});

test("verified fan books from the 3D view after a simulated decline", async ({ page }) => {
  const email = randomUUID() + "@example.test";
  const password = randomUUID();
  await submit(page, "auth/signup", { name: "Test fan", email, password });
  await submit(page, "auth/login", { email, password });
  let code;
  await expect.poll(() => {
    for (const f of readdirSync(mail).filter(f => f.endsWith(".txt"))) {
      const text = readFileSync(join(mail, f), "utf8");
      if (text.startsWith("To: " + email + "\n")) {
        code = text.match(/^(\d{6})$/m)?.[1];
        if (code) return true;
      }
    }
    return false;
  }).toBe(true);
  await submit(page, "profile/verify", { code });
  expect((await page.request.get("/v3/api-docs")).status()).toBe(403);
  await page.goto("/?fixture=10");
  await page.locator(".finderToggle").click();
  await page.locator(".seatResult").first().click();
  await expect(page.locator(".walkStart")).toBeEnabled();
  await page.locator(".pointActions .primary").click();
  const scenario = page.locator(".payScenario select");
  await scenario.selectOption("DECLINE");
  await page.locator(".paySubmit").click();
  await expect(page.locator(".payDeclined")).toBeVisible();
  await scenario.selectOption("APPROVE");
  await page.locator(".paySubmit").click();
  await expect(page.locator(".success h1")).toContainText("Reservation confirmed");
  const stock = await (await page.request.get("/api/tifo/stock?fixture=10")).json();
  expect(stock.tickets).toHaveLength(1);
});

test("administrator can inspect the OpenAPI contract", async ({ page }) => {
  expect((await page.request.get("/actuator/prometheus")).status()).toBe(401);
  await submit(page, "auth/login", {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  await page.goto("/swagger-ui/index.html");
  await expect(page.locator(".swagger-ui .info .title")).toContainText("WC 2030 MOROCCO");
  await expect(page.locator(".opblock-post").first()).toBeVisible();
});
