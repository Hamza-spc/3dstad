// Bake the original LED artwork at its display resolution once, offline.
// Only run when changing the source logos. No browser build dependency in production.
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
const dir = new URL("../website/public/boards/", import.meta.url);
const input = await Promise.all(
  ["1xbet.png", "daniox.png"].map(
    async (name) =>
      "data:image/png;base64," +
      (await readFile(new URL(name, dir))).toString("base64"),
  ),
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const encoded = await page.evaluate(async (sources) => {
    const [bet, daniox] = await Promise.all(
      sources.map(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return image;
      }),
    );
    const strip = document.createElement("canvas");
    strip.width = 2048;
    strip.height = 160;
    const g = strip.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.fillStyle = "#f1faff";
    g.fillRect(0, 0, 900, 160);
    g.drawImage(bet, 12, 124, 296, 71, 139, 5, 622, 150);
    const blue = g.createLinearGradient(900, 0, 2048, 0);
    blue.addColorStop(0, "#07237d");
    blue.addColorStop(0.5, "#031344");
    blue.addColorStop(1, "#1036bc");
    g.fillStyle = blue;
    g.fillRect(900, 0, 1148, 160);
    // Place the icon beside the wordmark to fit a panoramic LED panel.
    g.drawImage(daniox, 674, 151, 419, 414, 1005, 10, 142, 140);
    g.drawImage(daniox, 446, 616, 902, 166, 1178, 9, 776, 142);
    g.fillStyle = "#44deff";
    for (const x of [0, 892]) g.fillRect(x, 0, 8, 160);
    g.fillStyle = "#081123";
    g.fillRect(0, 0, 2048, 4);
    g.fillRect(0, 156, 2048, 4);
    return strip.toDataURL("image/webp", 0.94);
  }, input);
  if (!encoded.startsWith("data:image/webp;base64,"))
    throw Error("WebP encoding failed");
  const bytes = Buffer.from(encoded.split(",")[1], "base64");
  await writeFile(new URL("ribbon.webp", dir), bytes);
  console.log("LED ribbon", bytes.length, "bytes");
} finally {
  await browser.close();
}
