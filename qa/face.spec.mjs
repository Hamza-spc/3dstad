import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const origin = process.env.APP_ORIGIN;
test.use({ baseURL: origin });
test("My seat requires per-seat verification followed by a single frontal gate check", async ({
  page,
  playwright,
}) => {
  expect(process.env.TIFO_QA_MAIL).toMatch(
    /\/\.data\/qa\.[\w]+\/\.data\/mail$/,
  );
  expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:1808[01]$/);
  const api = async (path, data, status = 200) => {
    const session = await (await page.request.get("/api/tifo/session")).json();
    const response = await page.request.post("/api/tifo/" + path, {
      headers: { origin, "X-XSRF-TOKEN": session.csrf },
      data,
    });
    expect(response.status(), path).toBe(status);
    return response;
  };
  await api("auth/login", {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  const stock = async () =>
    (await page.request.get("/api/tifo/stock?fixture=5")).json();
  const { sold, match } = await stock();
  const seats = Array.from({ length: 16 }, (_, i) => 1001 + i)
    .filter((s) => !sold.includes("5005-" + s))
    .slice(-2);
  const amount = (match.base + 105) * 2;
  const { booking } = await (
    await api("holds", { fixture: 5, block: 5005, seats, amount })
  ).json();
  await api("confirm", {
    booking,
    amount,
    scenario: "APPROVE",
    method: "VISA",
    requestId: randomUUID(),
  });
  test.setTimeout(150000);
  const ticket = { booking, seat: seats[0] },
    second = { booking, seat: seats[1] };
  await api("ticket-face/start", { ticket, consent: false }, 400);
  const early = await (
    await api("ticket-face/start", { ticket, consent: true })
  ).json();
  // A session for the same account still cannot reuse a challenge from this browser.
  const other = await playwright.request.newContext({ baseURL: origin });
  const postOther = async (path, data, status = 200) => {
    const { csrf } = await (await other.get("/api/tifo/session")).json();
    const res = await other.post("/api/tifo/" + path, {
      headers: { "X-XSRF-TOKEN": csrf },
      data,
    });
    expect(res.status(), path).toBe(status);
  };
  await postOther("ticket-face/status", ticket, 401);
  await postOther("auth/login", {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  await postOther("ticket-face/cancel", { id: early.id }, 409);
  await postOther("ticket-face/finish", { id: early.id }, 409);
  // Malformed frames fail before inference and consume the challenge.
  const { csrf } = await (await page.request.get("/api/tifo/session")).json();
  const wrong = await page.request.post(
    "/api/tifo/ticket-face/frame/" + early.id + "/0",
    {
      headers: { "X-XSRF-TOKEN": csrf, "Content-Type": "image/jpeg" },
      data: Buffer.from("invalid"),
    },
  );
  expect(wrong.status()).toBe(400);
  await api("ticket-face/finish", { id: early.id }, 409);
  const incomplete = await (
    await api("ticket-face/start", { ticket, consent: true })
  ).json();
  await api("ticket-face/finish", { id: incomplete.id }, 409);
  await api("ticket-face/finish", { id: incomplete.id, verified: true }, 400);
  // Create a second verified fan using the local outbox in this disposable database.
  const email = randomUUID() + "@example.test",
    password = randomUUID();
  await postOther("auth/signup", { name: "Other Fan", email, password });
  await postOther("auth/login", { email, password });
  let code;
  await expect
    .poll(() => {
      for (const file of readdirSync(process.env.TIFO_QA_MAIL).filter((f) =>
        f.endsWith(".txt"),
      )) {
        const body = readFileSync(join(process.env.TIFO_QA_MAIL, file), "utf8");
        if (body.startsWith("To: " + email + "\n")) {
          code = body.match(/^(\d{6})$/m)?.[1];
          if (code) return true;
        }
      }
      return false;
    })
    .toBe(true);
  await postOther("profile/verify", { code });
  await postOther("ticket-face/status", ticket, 404);
  await postOther("ticket-face/start", { ticket, consent: true }, 404);
  await api("transfers", { ...ticket, email });
  await api("ticket-face/start", { ticket, consent: true }, 409);
  const offers = await (await page.request.get("/api/tifo/transfers")).json();
  const invitation = offers.find(
    (t) => t.contact === email && t.status === "PENDING",
  );
  await api("transfers/decision", { id: invitation.id, status: "REVOKED" });
  await other.dispose();
  const fixtures = {};
  for (const who of ["id0015", "id0002"]) {
    for (const pose of ["base", "v00", "v01"]) {
      const file = new URL(
        "../backend/src/test/resources/faces/" + who + "-" + pose + ".jpg",
        import.meta.url,
      );
      fixtures[who + pose] =
        "data:image/jpeg;base64," + readFileSync(file).toString("base64");
    }
  }
  await page.addInitScript((images) => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === "webgl2" ? null : original.call(this, type, ...args);
    };
    // Substitute only the webcam hardware. Spring receives real JPEGs and makes every decision.
    window.feed = "denied";
    window.opened = 0;
    window.tracks = [];
    navigator.mediaDevices.getUserMedia = async ({ audio }) => {
      if (audio !== false) throw Error("Unexpected microphone request");
      window.opened++;
      if (window.feed === "denied")
        throw new DOMException("Denied", "NotAllowedError");
      const photos = {};
      for (const [k, src] of Object.entries(images)) {
        const image = new Image();
        image.src = src;
        await image.decode();
        photos[k] = image;
      }
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 480;
      const ctx = canvas.getContext("2d");
      const stream = canvas.captureStream(25);
      const [track] = stream.getTracks();
      window.tracks.push(track);
      let i = 0;
      function draw() {
        if (track.readyState === "ended") return;
        const cue = document.querySelector(".gatePrompt h2")?.textContent || "";
        const tilt = cue.includes("Tilt");
        const sign = cue.includes("left") ? 1 : -1;
        const frozen = window.feed === "frozen";
        const who = window.feed === "other" ? "id0002" : "id0015";
        const pose =
          !frozen && cue.includes("Turn") ? (sign > 0 ? "v01" : "v00") : "base";
        ctx.fillStyle = "#8593a5";
        ctx.fillRect(0, 0, 480, 480);
        if (window.feed === "two") {
          ctx.drawImage(photos.id0015base, 0, 120, 240, 240);
          ctx.drawImage(photos.id0002base, 240, 120, 240, 240);
        } else if (window.feed !== "empty") {
          ctx.save();
          ctx.translate(240, 240);
          if (!frozen) {
            ctx.translate(Math.sin(i * 0.3) * 3, Math.cos(i * 0.19) * 3);
            ctx.rotate(tilt ? sign * 0.34 : Math.cos(i * 0.4) * 0.015);
          }
          ctx.drawImage(photos[who + pose], -240, -240, 480, 480);
          ctx.restore();
        }
        i++;
        requestAnimationFrame(draw);
      }
      draw();
      return stream;
    };
  }, fixtures);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (process.env.FACE_SHOTS)
    page.on("response", async (r) => {
      if (r.url().includes("/ticket-face/") && !r.url().endsWith("cancel")) {
        const data = await r.json().catch(() => ({}));
        console.log(
          r.status(),
          data.action || "",
          data.step ?? "",
          data.hint || "",
          data.error || "",
        );
      }
    });
  const shot = async (name) => {
    if (process.env.FACE_SHOTS)
      await page.screenshot({
        path: "../.cache/face/" + name + ".png",
        animations: "disabled",
      });
  };
  await page.goto("/");
  await expect(page.locator(".accountBtn")).not.toHaveAttribute(
    "aria-label",
    "Sign in",
  );
  await page.getByRole("button", { name: "My tickets", exact: true }).click();
  await page.locator(".saved").filter({ hasText: "5005" }).first().click();
  const dialog = page.locator(".seatJourney");
  const start = dialog.locator(".startScan");
  const switchCamera = (mode) =>
    page.evaluate((v) => {
      window.feed = v;
    }, mode);
  const stopped = () =>
    expect
      .poll(() =>
        page.evaluate(() =>
          window.tracks.every((t) => t.readyState === "ended"),
        ),
      )
      .toBe(true);
  const visit = page.locator(".seatVisit");
  const verify = page.locator(".verifySeat");
  const hint = page.locator(".seatVisitHint");
  const explanation = "Please verify with face id";
  const checkLocked = async (message = explanation) => {
    await expect(verify).toBeEnabled();
    await expect(visit).toBeDisabled();
    await expect(visit).toHaveAccessibleDescription(message);
    await visit.hover();
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(message);
    await expect(hint).toBeInViewport({ ratio: 1 });
    const details = await page.locator(".ticket .details").boundingBox();
    const tip = await hint.boundingBox();
    const actions = await page.locator(".ticketSeats").boundingBox();
    expect(tip.y).toBeGreaterThanOrEqual(details.y + details.height);
    expect(tip.y + tip.height).toBeLessThanOrEqual(actions.y);
  };
  await expect
    .poll(() =>
      page
        .locator(".ticket")
        .evaluate((node) =>
          Number(getComputedStyle(node.closest(".success")).opacity),
        ),
    )
    .toBe(1);
  await checkLocked();
  await shot("ticket");
  const box = await visit.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(dialog).not.toBeVisible();
  await page.mouse.move(0, 0);
  await expect(hint).toBeHidden();
  await verify.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(hint).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(dialog).not.toBeVisible();
  await page.keyboard.press("Tab");
  await expect(verify).toBeFocused();
  await expect(hint).toBeHidden();
  for (const [language, title, message] of [
    ["fr", "Vérifiez votre visage", "Veuillez vérifier votre visage"],
    ["ar", "تحقّق من وجهك", "يرجى التحقق من وجهك"],
  ]) {
    await page.locator("select.language").selectOption(language);
    await page.setViewportSize({ width: 360, height: 740 });
    await checkLocked(message);
    await shot("locked-" + language);
    await verify.click();
    await expect(dialog.getByRole("heading")).toHaveText(title);
    await expect(start).toBeInViewport();
    expect(
      await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    await shot("consent-" + language);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  await page.locator("select.language").selectOption("en");
  await expect(visit).toBeDisabled();
  await verify.click();
  await expect(dialog).toHaveAttribute("data-phase", "verify");
  await expect(dialog.locator(".walkSkip")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.opened)).toBe(0);
  await shot("verify-notice");
  await start.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Camera access is blocked",
  );
  await switchCamera("empty");
  await start.click();
  await expect(dialog.locator(".cameraHint")).toContainText("Place your face");
  await switchCamera("two");
  await expect(dialog.locator(".cameraHint")).toContainText("Only one person");
  await page.keyboard.press("Escape");
  await stopped();
  await expect(page.locator(".transferButton")).toBeVisible();
  await expect(visit).toBeDisabled();
  await verify.click();
  await switchCamera("frozen");
  await start.click();
  await expect(dialog.getByRole("alert")).toContainText("frozen");
  await stopped();
  expect(
    (await (await api("ticket-face/status", ticket)).json()).verified,
  ).toBe(false);
  await switchCamera("normal");
  const answer = page.waitForRequest((r) =>
    r.url().endsWith("/ticket-face/finish"),
  );
  await start.click();
  await expect(dialog.locator(".scanProgress")).toBeVisible();
  await shot("camera");
  await expect(dialog).not.toBeVisible();
  await stopped();
  await expect(visit).toBeEnabled();
  await expect(hint).toHaveCount(0);
  await expect(visit).toHaveAccessibleDescription("");
  await expect(page.locator(".seatBound")).toBeVisible();
  await expect(page.locator(".transferButton")).toHaveCount(0);
  await shot("bound");
  await api("ticket-face/finish", (await answer).postDataJSON(), 409);
  await api("transfers", { ...ticket, email }, 409);
  const passes = JSON.parse(
    (await stock()).tickets.find((t) => t.booking === booking).passes,
  );
  expect(passes[seats[0]].bound).toBe(true);
  expect(passes[seats[0]].faceVerified).toBe(true);
  expect(passes[seats[1]].bound).toBe(false);
  // A verified ticket still requires a fresh, single frontal check on every visit.
  // The browser cannot opt an unverified sibling into the short challenge.
  await api(
    "ticket-face/start",
    { ticket: second, consent: true, quick: true },
    409,
  );
  const openReturnGate = async () => {
    await visit.click();
    await expect(dialog).toHaveAttribute("data-phase", "gate");
    await expect(dialog.getByRole("heading")).toHaveText("Quick face check");
    await expect(dialog.locator(".walkSkip")).toHaveCount(0);
    await expect(start).toHaveText("Start camera");
  };
  await openReturnGate();
  await shot("return-gate");
  await page.keyboard.press("Escape");
  await expect(page.locator(".seatBound")).toBeVisible();
  await openReturnGate();
  await switchCamera("other");
  await start.click();
  await expect(dialog.getByRole("alert")).toContainText("does not match");
  await stopped();
  await expect(dialog).toHaveAttribute("data-phase", "gate");
  await expect(dialog.locator(".walkSkip")).toHaveCount(0);
  await switchCamera("normal");
  const opened = await page.evaluate(() => window.opened);
  const returning = page.waitForResponse((r) =>
    r.url().endsWith("/ticket-face/start"),
  );
  const rechecked = page.waitForRequest((r) =>
    r.url().endsWith("/ticket-face/finish"),
  );
  await start.click();
  const challenge = await (await returning).json();
  expect(challenge.progress).toMatchObject({
    action: "CENTER",
    step: 0,
    total: 1,
    complete: false,
  });
  await expect(dialog.getByRole("heading")).toHaveText(
    "Look straight at the camera",
  );
  await expect(dialog.locator(".scanProgress")).toHaveCount(0);
  await shot("return-straight");
  await expect(dialog).toHaveAttribute("data-phase", "walking");
  await stopped();
  expect(await page.evaluate(() => window.opened)).toBe(opened + 1);
  await api("ticket-face/finish", (await rechecked).postDataJSON(), 409);
  await api("transfers", { ...ticket, email }, 409);
  await dialog.locator(".walkSkip").click();
  await expect(dialog).toHaveAttribute("data-phase", "seat");
  await shot("pov");
  await dialog.locator(".seatReturn").click();
  await openReturnGate();
  await page.keyboard.press("Escape");
  await page.locator(".ticketSeats button[aria-pressed=false]").click();
  await expect(page.locator(".transferButton")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await checkLocked();
  await shot("locked-mobile");
  await verify.click();
  await expect(dialog).toHaveAttribute("data-phase", "verify");
  await shot("mobile");
  await switchCamera("other");
  await start.click();
  await expect(dialog.locator(".scanProgress")).toBeVisible();
  await shot("mobilecamera");
  await expect(dialog.getByRole("alert")).toContainText("does not match");
  await stopped();
  expect(
    (await (await api("ticket-face/status", second)).json()).verified,
  ).toBe(false);
  await switchCamera("normal");
  await start.click();
  await expect(dialog).not.toBeVisible();
  await stopped();
  await expect(page.locator(".seatBound")).toBeVisible();
  await expect(visit).toBeEnabled();
  await expect(hint).toHaveCount(0);
  await page.locator(".accountBtn").click();
  const remove = page.getByRole("button", { name: "Delete face reference" });
  await remove.click();
  await remove.click();
  await expect(page.getByText("Face reference deleted.")).toBeVisible();
  expect(await (await api("ticket-face/status", ticket)).json()).toEqual({
    verified: true,
    enrolled: false,
  });
  await api("transfers", { ...ticket, email: "other@example.test" }, 409);
  await api("ticket-face/start", { ticket, consent: true, quick: true }, 409);
  await page.keyboard.press("Escape");
  await visit.click();
  await expect(dialog.getByRole("heading")).toHaveText(
    "Set up face matching again",
  );
  await expect(dialog.locator(".walkSkip")).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});
