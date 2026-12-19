// Read-only browser measurement. New profile and HTTP cache per device.
import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const origin = process.env.APP_ORIGIN || "http://localhost:8080";
const out = resolve(process.env.PERF_DIR || "../.cache/performance");
const report = [];
const check = process.argv.includes("--check");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const [device, width, height, dpr] of [
    ["desktop", 1280, 720, 1],
    ["phone", 390, 844, 3],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: dpr,
      isMobile: device === "phone",
      hasTouch: device === "phone",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((phone) => {
      window.longFrames = [];
      if (phone) Object.defineProperty(navigator, "deviceMemory", { value: 2 });
      if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries())
            window.longFrames.push([e.startTime, e.duration]);
        }).observe({ type: "longtask", buffered: true });
      }
    }, device === "phone");
    const measure = async (since) =>
      page.evaluate((since) => {
        const entries = [
          ...performance.getEntriesByType("navigation"),
          ...performance.getEntriesByType("resource"),
        ].filter(
          (r) => r.name.startsWith(location.origin) && r.startTime >= since,
        );
        const long = window.longFrames
          .filter((e) => e[0] >= since)
          .map((e) => e[1]);
        return {
          bytes: entries.reduce((a, b) => a + b.transferSize, 0),
          stock: entries.filter(
            (e) => new URL(e.name).pathname === "/api/tifo/stock",
          ).length,
          longestTask: Math.max(0, ...long),
          files: entries.map((e) => [new URL(e.name).pathname, e.transferSize]),
        };
      }, since);
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await page.locator(".accountBtn").waitFor();
    const go = page.getByRole("button", { name: /^Get tickets/i }).first();
    await expect(go).toBeVisible();
    await page.waitForLoadState("networkidle");
    const home = await measure(0);
    const start = await page.evaluate(() => performance.now());
    await go.click();
    const board = page.locator(".stadium .arena3d");
    await expect(board).toBeVisible();
    await expect(page.locator(".stadium .waiting")).toHaveCount(0);
    await expect(page.locator(".finderToggle")).toBeEnabled();
    const ready = await board.evaluate(
      (el, start) => ({
        ms: Math.round(performance.now() - start),
        width: el.width,
        height: el.height,
      }),
      start,
    );
    await page.waitForLoadState("networkidle");
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    const stadium = await measure(start);
    const result = { device, home, stadium, ready, errors };
    report.push(result);
    await writeFile(
      resolve(out, "transfer.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(device, {
      home: home.bytes,
      homeStock: home.stock,
      stadium: stadium.bytes,
      stadiumStock: stadium.stock,
      ready,
      longestTask: stadium.longestTask,
      errors,
    });
    await page.screenshot({
      path: resolve(out, device + ".png"),
      scale: "css",
    });
    if (check) {
      expect(errors).toEqual([]);
      expect(home.stock).toBe(0);
      expect(home.bytes).toBeLessThan(580000);
      expect(stadium.bytes).toBeLessThan(1550000);
      expect(stadium.stock).toBe(1);
      expect(stadium.files.some(([s]) => s.includes("daniox.png"))).toBe(false);
      if (device === "phone")
        expect(ready.width * ready.height).toBeLessThan(610000);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
