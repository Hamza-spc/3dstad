// Read-only, loopback-only visual checks for the six stadiums.
// Run after a local Spring build. Requires Playwright and Chrome.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const origin = "http://127.0.0.1:8080";
const out = fileURLToPath(new URL("../.cache/realism/", import.meta.url));
await mkdir(out, { recursive: true });
const mobile = process.env.MOBILE === "1";
const lighting = process.env.LIGHT || "auto";
if (!["auto", "day", "sunset", "night"].includes(lighting)) throw Error("Invalid lighting");
const selected = process.argv.slice(2).map(Number);
const ids = selected.length ? selected : [5, 6, 7, 8, 9, 10];
if (!ids.every(id => Number.isInteger(id) && id >= 5 && id <= 10)) throw Error("Expected venue IDs 5–10");
const browser = await chromium.launch({
  channel: "chrome",
  args: process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu"] : [],
});
try {
  for (const id of ids) {
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
    const page = await browser.newPage({ viewport, reducedMotion: "reduce", hasTouch: mobile, isMobile: mobile });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => {
      if (m.text().includes("Shader Error")) errors.push(m.text());
    });
    await page.route("**/*", route => {
      const request = route.request();
      return new URL(request.url()).origin === origin && ["GET", "HEAD"].includes(request.method())
        ? route.continue() : route.abort();
    });
    if (lighting !== "auto") {
      await page.addInitScript(mode => localStorage.setItem("wc2030.lighting", mode), lighting);
    }
    async function capture(view) {
      // Allow GPU work and lazy-loaded textures to reach the next paint.
      await page.waitForTimeout(1000);
      const file = [mobile ? "phone" : "desktop", lighting, id, view].join("-") + ".jpg";
      await page.screenshot({ path: out + file, quality: 95 });
      console.log(file);
    }
    await page.goto(origin + "/?fixture=" + id);
    await page.locator(".vipLaunch:enabled").waitFor();
    await capture("map");
    await page.getByRole("button", { name: "Explore stadium exterior" }).click();
    await capture("exterior");
    await page.getByRole("button", { name: "Show seating sections" }).click();
    await page.locator(".finderToggle").click();
    await page.locator(".seatResult").first().click();
    await page.locator(".walkStart:enabled").waitFor();
    await capture("seat");
    if (!mobile) {
      await page.mouse.move(1020, 430);
      await page.mouse.down();
      await page.mouse.move(620, 490, { steps: 7 });
      await page.mouse.up();
      await capture("row");
    }
    await page.close();
    if (errors.length) throw Error(errors.join("\n"));
  }
} finally {
  await browser.close();
}
