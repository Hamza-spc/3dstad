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

async function verifiedFan(page) {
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
}

test("verified fan books from the 3D view after a simulated decline", async ({ page }) => {
  await verifiedFan(page);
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

async function explorePreview(page, key) {
  const lounge = page.locator(".vipLounge");
  const canvas = lounge.locator("canvas");
  const frame = () => canvas.evaluate(c => c.toDataURL("image/jpeg", 0.4));
  await expect(lounge).toHaveAttribute("data-phase", "seated");
  const chair = await lounge.locator(".vipSummary strong").textContent();
  const price = await lounge.locator(".vipBook").textContent();
  const seated = await frame();
  await page.keyboard.press(key);
  await expect(lounge).toHaveAttribute("data-phase", "exploring");
  await expect.poll(frame).not.toBe(seated);
  const standing = await frame();
  await page.keyboard.down("w");
  try {
    await expect.poll(frame).not.toBe(standing);
  } finally {
    await page.keyboard.up("w");
  }
  await lounge.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(lounge.locator(".suiteItem")).toHaveCount(9);
  await page.keyboard.press("Escape");
  await lounge.getByRole("button", { name: "My seat", exact: true }).click();
  await expect(lounge.locator(".vipSummary strong")).toHaveText(chair);
  await expect(lounge.locator(".vipBook")).toHaveText(price);
  await expect.poll(frame).toBe(seated);
}

test("VIP lounge reserves the exact chairs and keeps sold seats in place", async ({ page }) => {
  await verifiedFan(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  async function enter() {
    await page.goto("/?fixture=7");
    await page.getByRole("button", { name: "VIP lounge" }).click();
    await expect(page.locator(".vipChair")).toHaveCount(11);
  }
  await enter();
  const lounge = page.locator(".vipLounge");
  const key = await lounge.getAttribute("data-box");
  const block = Number(key.split("-")[0]);
  const unit = Number((await lounge.locator(".vipPrice strong").textContent()).slice(1));
  const seats = [];
  for (const row of ["front", "rear"]) {
    const target = lounge.locator('.vipChair[data-row="' + row + '"]:enabled').first();
    const id = Number(await target.getAttribute("data-seat"));
    seats.push(id);
    await target.click();
    await expect(lounge).toHaveAttribute("data-phase", "seated");
    await expect(lounge.locator(".vipSummary strong")).toHaveText("Row " + Math.floor(id/1000) + " · Seat " + id%1000);
    await expect(lounge.locator(".vipBook")).toContainText("€" + unit * seats.length);
    await explorePreview(page, row === "front" ? "w" : "s");
    if (row === "front") {
      await lounge.locator(".vipAdd").click();
      await expect(lounge.locator('.vipChair[aria-pressed="true"]')).toHaveCount(1);
    }
  }
  await lounge.locator(".vipNavigate").click();
  await expect(lounge).toHaveAttribute("data-phase", "seated");
  await lounge.locator(".vipBook").click();
  await page.locator(".payScenario select").selectOption("APPROVE");
  await page.locator(".paySubmit").click();
  await expect(page.locator(".success h1")).toContainText("Reservation confirmed");
  const stock = await (await page.request.get("/api/tifo/stock?fixture=7")).json();
  expect(stock.tickets).toHaveLength(1);
  expect(stock.tickets[0]).toMatchObject({ block, amount: unit * seats.length });
  expect(JSON.parse(stock.tickets[0].codes)).toEqual(seats);
  await page.locator(".seatVisit").click();
  const visit = page.locator(".seatJourney");
  await expect(visit.locator(".skyTitle")).toContainText("VIP lounge");
  await page.keyboard.press("w");
  await expect(visit.locator(".clubGold")).toHaveText("My seat");
  await visit.locator(".exitJourney").click();
  await enter();
  await expect(lounge).toHaveAttribute("data-box", key);
  for (const id of seats) {
    expect(stock.sold).toContain(block + "-" + id);
    await expect(lounge.locator('.vipChair[data-seat="' + id + '"]')).toBeDisabled();
  }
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

test("calendar, standings, team pages and knockout links share the draw", async ({ page }) => {
  await page.goto("/tournament");
  await expect(page.locator(".cupGame")).toHaveCount(104);
  await page.getByLabel("All teams").selectOption("Morocco");
  await expect(page.locator(".cupGame").first()).toContainText("Morocco");
  await page.locator('a[href="/teams/MAR"]').first().click();
  await expect(page.locator(".teamStats")).toBeVisible();
  await page.locator(".groupCard h2 a").click();
  await expect(page.locator(".cupGame")).toHaveCount(6);
  await page.locator('.cupNav a[href="/tournament/bracket"]').click();
  await expect(page.locator(".cupTie")).toHaveCount(32);
  await page.locator("#tie-104").click();
  await expect(page.locator(".bracketInfo")).toContainText("Winner #101");
});

test("result correction opens the final for 3D booking, then publishing closes it", async ({ page }) => {
  await submit(page,"auth/login",{email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD});
  const desk=async()=>{
    await page.goto("/admin/tournament");
    await page.locator(".reportFilters select").last().selectOption("104");
  };
  await desk();
  page.once("dialog", dialog=>dialog.accept());
  await page.getByRole("button",{name:"Clear result"}).click();
  await expect(page.getByText(/Result saved/)).toBeVisible();
  await page.goto("/tournament");
  await page.locator(".cupFilters input").check();
  await expect(page.locator(".cupBuy")).toHaveCount(1);
  await page.locator("#match-104 .cupBuy").click();
  await page.locator(".watchSeat").click();
  await expect(page.locator(".watchSeat")).toContainText("Leave waitlist");
  await page.locator(".finderToggle").click();
  await page.locator(".seatResult").first().click();
  await expect(page.locator(".walkStart")).toBeEnabled();
  await desk();
  await page.locator(".scoreForm input").first().fill("2");
  await page.locator(".scoreForm input").nth(1).fill("0");
  await page.getByRole("button",{name:"Publish result"}).click();
  await expect(page.getByText(/Result saved/)).toBeVisible();
  await page.goto("/admin/matchday");
  await expect(page.locator(".heatCanvas")).toBeVisible();
  await expect(page.locator(".heatCanvas p")).toHaveCount(0);
  await page.getByRole("button",{name:"Zoom in"}).click();
  await expect(page.locator(".operatorGrid tbody tr").first()).toBeVisible();
});

test("skybox zone opens the three corresponding rooms from the stadium map", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?fixture=6");
  const zone = page.locator(".skyGallery");
  await expect(zone).toHaveAttribute("data-mode", "map");
  await expect(zone.getByText("Skyboxes", { exact: true })).toHaveCount(0);
  await expect(zone.locator(".skySectionView")).toBeHidden();
  await zone.locator(".skyBay").first().click();
  await expect(zone).toHaveAttribute("data-mode", "detail");
  const bays = zone.locator(".skyBay");
  await expect(bays).toHaveCount(3);
  for (const [i, name] of ["Executive", "Royal", "Panoramic"].entries()) {
    const block = await bays.nth(i).getAttribute("data-block");
    await bays.nth(i).click();
    await expect(page.locator(".skyTitle b")).toHaveText(name);
    await expect(page.locator(".vipLounge")).toHaveAttribute("data-box", block + "-suite");
    await page.locator(".suiteBar .clubGold").click();
    await expect(page.locator(".vipChair")).toHaveCount(5);
    await page.locator(".vipExit").click();
    await expect(page.locator(".skyTitle")).toBeVisible();
    await page.locator(".vipExit").click();
    await expect(zone).toHaveAttribute("data-mode", "detail");
  }
  await page.locator(".returnToMatch").click();
  await expect(zone).toHaveAttribute("data-mode", "map");
});

test("skybox services, balcony purchase and QR rehearsal on a phone",async({page})=>{
  await verifiedFan(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/?fixture=8");
  await page.locator(".skyLaunch").click();
  const button=name=>page.getByRole("button",{name,exact:true});
  const lounge=page.locator(".vipLounge");
  for(const title of ["Executive","Royal","Panoramic"]){
    await expect(page.locator(".skyTitle")).toContainText(title);
    await button("Menu").click();
    await expect(page.locator(".suiteItem")).toHaveCount(9);
    await expect(page.locator(".suiteSheet")).toContainText("€22");
    await button("Close").click();
    await button("Match TV").click();
    await expect(page.locator(".suiteSheet")).toContainText("Ibn Batouta");
    await page.keyboard.press("Escape");
    await button("Sofa").click();
    await button("Stand up").click();
    await button("Balcony").click();
    if(title!=="Panoramic")await button("Next skybox").click();
  }
  await page.locator(".suiteBar .clubGold").click();
  await expect(lounge.locator(".vipChair")).toHaveCount(5);
  const block=Number((await lounge.getAttribute("data-box")).split("-")[0]);
  const chair=lounge.locator(".vipChair:enabled").first();
  const seat=Number(await chair.getAttribute("data-seat"));
  await chair.click();
  await explorePreview(page, "a");
  await lounge.locator(".vipNavigate").click();
  await expect(lounge).toHaveAttribute("data-phase","seated");
  await explorePreview(page, "d");
  await lounge.locator(".vipBook").click();
  await page.locator(".paySubmit").click();
  const dialog=page.locator(".seatJourney");
  const canvas=dialog.locator("canvas").first();
  const returned=dialog.locator(".exitJourney");
  const frame=()=>canvas.evaluate(c=>c.toDataURL("image/jpeg",0.4));
  await page.locator(".seatVisit").click();
  await expect(dialog.locator(".skyTitle")).toContainText("Panoramic");
  await expect(dialog.locator(".vipChair")).toHaveCount(0);
  await expect(button("Next skybox")).toHaveCount(0);
  const seated=await frame();
  await expect(button("Stand up")).toBeVisible();
  await page.keyboard.press("w");
  await expect(dialog.locator(".clubGold")).toHaveText("My seat");
  await expect.poll(frame).not.toBe(seated);
  const standing=await frame();
  await page.keyboard.down("d");
  try {
    await expect.poll(frame).not.toBe(standing);
  } finally {
    await page.keyboard.up("d");
  }
  await button("Explore").click();
  await button("Menu").click();
  await expect(dialog.locator(".suiteItem")).toHaveCount(9);
  await page.keyboard.press("Escape");
  await expect(dialog.locator(".suiteSheet")).not.toBeVisible();
  await button("Match TV").click();
  await expect(dialog.locator(".suiteSheet")).toContainText("Ibn Batouta");
  await button("Close").click();
  await button("Sofa").click();
  await button("Stand up").click();
  await dialog.getByRole("button",{name:"My seat",exact:true}).click();
  await expect.poll(frame).toBe(seated);
  await returned.click();
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.locator(".seatVisit").click();
  await dialog.locator(".walkSkip").click();
  await expect(dialog.locator(".suitePad")).toBeVisible();
  await button("Stand up").click();
  await expect(dialog.locator(".clubGold")).toHaveText("My seat");
  await returned.click();
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.locator(".chooseQr").click();
  await page.locator(".confirmQr").click();
  await page.locator(".simulateEntry").click();
  await expect(dialog).toHaveAttribute("data-phase","reader");
  await expect(dialog.locator(".walkSkip")).toHaveCount(0);
  await expect(dialog.locator(".suitePad")).toHaveCount(0);
  await expect(dialog).toHaveAttribute("data-phase","seat");
  await expect(dialog.locator(".skyTitle")).toContainText("Panoramic");
  await page.keyboard.press("w");
  await expect.poll(frame).toBe(standing);
  await dialog.locator(".clubGold").click();
  await expect.poll(frame).toBe(seated);
  const pad=await dialog.locator(".suitePad").boundingBox();
  const before=await frame();
  await page.mouse.move(pad.x+pad.width*.85,pad.y+pad.height*.5);
  await page.mouse.down();
  try {
    await expect.poll(frame).not.toBe(before);
  } finally {
    await page.mouse.up();
  }
  await returned.click();
  const wallet=await (await page.request.get("/api/tifo/wallet")).json();
  expect(wallet[0].block).toBe(block);
  expect(JSON.parse(wallet[0].passes)[seat]).toMatchObject({qrSelected:true,faceVerified:false,admitted:null});
  const {csrf}=await (await page.request.get("/api/tifo/session")).json();
  const res=await page.request.post("/api/tifo/ticket-face/start",{headers:{"X-XSRF-TOKEN":csrf},data:{ticket:{booking:wallet[0].booking,seat},consent:true}});
  expect(res.status()).toBe(409);
});
