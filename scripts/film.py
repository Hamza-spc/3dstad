"""1080p compositor. Frame numbers start at 1, timeline in seconds."""

import os, sys, math, subprocess, json, functools
from math import sin, cos, pi, radians
from functools import lru_cache
import numpy as np, cv2 as cv
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance, ImageChops
import qrcode

cv.setNumThreads(3)
W, H = 1920, 1080
size = W, H
screen = np.float32([(0, 0), (W, 0), (W, H), (0, H)])


def read(name):
    return json.load(open("data/" + name + ".json"))


cams = read("camera")
seats = read("seats")
xy = read("screen")
pos = {v["id"]: v["xy"] for v in xy["367"]}
targets = [pos["B114-R12-S10"], pos["B114-R12-S11"]]


def step(t, a, b):
    u = min(1, max(0, (t - a) / (b - a)))
    return u * u * (3 - 2 * u)


def blur(im, r):
    n = max(1, int(r / 2))
    v = cv.resize(im, (W // n, H // n), interpolation=cv.INTER_AREA) if n > 1 else im
    v = cv.GaussianBlur(v, (0, 0), r / n)
    return cv.resize(v, size) if n > 1 else v


def load(p):
    im = cv.imread(p)
    if im is None:
        raise FileNotFoundError(p)
    return cv.cvtColor(im, cv.COLOR_BGR2RGB)


def warp(im, M, border=cv.BORDER_REPLICATE):
    return cv.warpPerspective(im, M, size, flags=cv.INTER_LINEAR, borderMode=border)


def lens(k):
    x, y, z, a, p, l, d = cams[k - 1]
    a = radians(a)
    p = radians(p)
    f = l * W / 36
    R = np.array(
        [
            [cos(a), -sin(a), 0],
            [-sin(a) * sin(p), -cos(a) * sin(p), -cos(p)],
            [sin(a) * cos(p), cos(a) * cos(p), -sin(p)],
        ]
    )
    return np.array([[f, 0, W / 2], [0, f, H / 2], [0, 0, 1]]) @ R, np.array([x, y, z]), R[2] * d


def project(src, dest):
    A, a, v = lens(src)
    B, b, _ = lens(dest)
    return B @ (np.eye(3) + np.outer(a - b, v) / (v @ v)) @ np.linalg.inv(A)


@lru_cache(4)
def plate(f):
    path = "renders/plates/%04d.png" % f
    p = load(path)
    if p.shape[1] != W:
        p = cv.resize(p, size, interpolation=cv.INTER_CUBIC)
    return p


def pan(f):
    # Exact pure rotation, anchored at a single 3D eye. Blend only overlap.
    if f in (601, 683):
        return plate(f)
    if f < 642:
        a, b = 601, 642
    else:
        a, b = 642, 683
    u = (cams[f - 1][3] - cams[a - 1][3]) / (cams[b - 1][3] - cams[a - 1][3])
    m = 1 + 0.158 * max(0, sin(pi * (cams[f - 1][3] - 134) / 86)) ** 0.8
    T = np.array([[m, 0, 960 * (1 - m)], [0, m, 540 * (1 - m)], [0, 0, 1]])
    A = T @ project(a, f)
    B = T @ project(b, f)
    p = warp(plate(a), A)
    q = warp(plate(b), B)
    # feather invalid source boundaries by warping back a narrow ramp
    ramp = (
        np.minimum(1, np.minimum(np.arange(W), np.arange(W)[::-1]) / 90)[None, :]
        * np.minimum(1, np.minimum(np.arange(H), np.arange(H)[::-1]) / 45)[:, None]
    )
    wa = warp(np.float32(ramp), A, cv.BORDER_CONSTANT) * (1 - u)
    wb = warp(np.float32(ramp), B, cv.BORDER_CONSTANT) * u
    holes = wa + wb < 0.0001
    wa[holes] = 0.002 * (1 - u)
    wb[holes] = 0.002 * u
    return cv.blendLinear(p, q, wa, wb)


moves = [(122, 176, 1), (220, 268, 176), (322, 367, 268), (560, 601, 367)]


def source(f):
    for a, b, h in moves:
        if f <= a:
            return plate(h)
        if f < b:
            if f < a + 4:
                return warp(plate(h), project(a, f))
            if f > b - 4:
                return warp(plate(b), project(b, f))
            if f <= a + 7 or f >= b - 7:
                j = a if f <= a + 7 else b
                alpha = step(abs(f - j), 3, 8)
                return cv.addWeighted(
                    warp(plate(h if j == a else b), project(j, f)), 1 - alpha, plate(f), alpha, 0
                )
            return plate(f)
    return pan(min(f, 683))


def vignette():
    x = np.linspace(-1, 1, W, dtype=np.float32)[None, :]
    y = np.linspace(-1, 1, H, dtype=np.float32)[:, None]
    return np.uint8(
        np.clip(
            1.042
            - 0.225 * x * x
            - 0.112 * y * y
            - 0.164 * (x * y) ** 2
            - 0.22 * np.maximum(0, y) ** 6,
            0,
            1,
        )
        * 255
    )


vig = cv.cvtColor(vignette(), cv.COLOR_GRAY2RGB)


def grade(p):
    # luminance scatter, localized LED halation and mild contrast curve
    sm = cv.resize(p, (480, 270), interpolation=cv.INTER_AREA)
    mask = cv.convertScaleAbs(cv.subtract(cv.cvtColor(sm, cv.COLOR_RGB2GRAY), 193), alpha=4)
    bright = cv.cvtColor(mask, cv.COLOR_GRAY2RGB)
    glow = cv.addWeighted(
        cv.GaussianBlur(bright, (0, 0), 2.8), 0.95, cv.GaussianBlur(bright, (0, 0), 9), 0.93, 0
    )
    p = cv.addWeighted(
        p, 1.14, cv.cvtColor(cv.cvtColor(p, cv.COLOR_RGB2GRAY), cv.COLOR_GRAY2RGB), -0.085, -2
    )
    # diffraction from the lamp banks, strongest in the top half
    highlights = cv.convertScaleAbs(cv.subtract(mask, 120), alpha=1.87)
    highlights[118:] = 0
    streak = cv.GaussianBlur(highlights, (0, 0), 13, sigmaY=1.2)
    haze = cv.GaussianBlur(highlights, (0, 0), 5.3)
    flare = cv.addWeighted(streak, 1.03, haze, 2.18, 0)
    glow = cv.add(glow, cv.merge((flare, flare, cv.convertScaleAbs(flare, alpha=1.18))))
    p = cv.add(p, cv.resize(glow, size))
    return cv.multiply(p, vig, scale=1 / 255.0)


@lru_cache(3)
def still(f):
    return Image.fromarray(grade(plate(f)))


def shutter(p, f):
    # Approximate a short shutter using the projected displacement at focus distance.
    if f >= 601:
        return p
    m = project(f, f + 1)
    pts = cv.perspectiveTransform(screen[None, :, :], m)[0]
    d = pts - screen
    mx = np.max(np.abs(d))
    if mx < 5:
        return p
    k = min(0.142, 18 / mx)
    out = cv.resize(p, (960, 540), interpolation=cv.INTER_AREA)
    layers = [warp_half(out, d, k * z) for z in [-1, -0.52, 0.52, 1]]
    L = cv.addWeighted(layers[0], 0.5, layers[-1], 0.5, 0)
    R = cv.addWeighted(layers[1], 0.5, layers[-2], 0.5, 0)
    opening = cv.addWeighted(L, 0.39, R, 0.61, 0)
    amount = min(0.74, 0.22 + mx / 183)
    return cv.addWeighted(p, 1 - amount, cv.resize(opening, size), amount, 0)


def warp_half(im, d, k):
    M = cv.getPerspectiveTransform(screen * 0.5, (screen + d * k) * 0.5)
    return cv.warpPerspective(im, M, (960, 540), borderMode=cv.BORDER_REPLICATE)


def base(f):
    for a, b, h in moves:
        if f <= a:
            return still(h).copy()
        if f < b:
            break
    if f >= 683:
        return still(683).copy()
    return Image.fromarray(grade(shutter(source(f), f)))


@lru_cache(1)
def studio():
    img = load("assets/studio.png")
    points = np.float32(read("studio"))
    return img, cv.getPerspectiveTransform(screen, points)


def monitor(im, t):
    if t >= 5.2:
        return im
    studioimg, M = studio()
    u = 0.38 * step(t, -1.8, 3.65) + 0.62 * step(t, 2.3, 5.2)
    v = 1 - (1 - u) ** 1.6
    corners = cv.perspectiveTransform(screen[None, :, :], M)[0]
    dst = corners * (1 - u) + screen * u
    # reduce yaw while moving closer
    dst[:, 1] += (v - u) * np.array([28, -28, 28, -28])
    P = cv.getPerspectiveTransform(screen, dst)
    room = warp(studioimg, P @ np.linalg.inv(M))
    pic = warp(np.asarray(im), P)
    mask = np.zeros((H, W), np.uint8)
    cv.fillConvexPoly(mask, np.int32(dst), 255, cv.LINE_AA)
    cv.copyTo(pic, mask, room)
    return Image.fromarray(room)


snow = (249, 250, 255)
mist = (198, 200, 211)
azure = (53, 152, 255)


@lru_cache(90)
def font(n, b=0):
    return ImageFont.truetype("/System/Library/Fonts/HelveticaNeue.ttc", n, index=[0, 10, 1, 3][b])


def txt(im, x, y, body, n, b=0, c=snow, anchor="lm"):
    ImageDraw.Draw(im).text((round(x), round(y)), body, font=font(n, b), fill=c, anchor=anchor)


def center(im, x, y, body, n=22, b=1, c=snow):
    txt(im, x, y, body, n, b, c, "mm")


def stroke(im, coords, c, w=1):
    ImageDraw.Draw(im).line(coords, c, w, joint="curve")


def dot(im, x, y, r, c):
    ImageDraw.Draw(im).ellipse((x - r, y - r, x + r, y + r), fill=c)


@lru_cache(40)
def badge(team, d):
    return Image.open("assets/" + team + ".png").convert("RGBA").resize((d, d), 1)


def logo(im, x, y, club, d):
    b = badge(club, d)
    im.paste(b, (round(x - d / 2), round(y - d / 2)), b)


def pair(im, x, y, d):
    logo(im, x, y, "Bayern", d)
    logo(im, x + d * 0.76, y, "Dortmund", d)


@lru_cache(32)
def radial(w, h, x, y, r):
    yy, xx = np.ogrid[:h, :w]
    return Image.fromarray(np.uint8(np.exp(-((xx - x) ** 2 + (yy - y) ** 2) / r**2) * 255))


def light(im, x, y, r, c, p):
    w = int(r * 4)
    m = radial(w, w, w // 2, w // 2, r)
    im.paste(
        c,
        (int(x - w / 2), int(y - w / 2), int(x - w / 2) + w, int(y - w / 2) + w),
        m.point(lambda v: v * p),
    )


@lru_cache(60)
def tile(w, h, r, kind):
    mask = Image.new("L", (w * 2, h * 2))
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((0, 0, w * 2 - 1, h * 2 - 1), 2 * r, 255)
    if kind == "pass":
        for y in [0, h * 2]:
            d.ellipse((w * 2 - 660, y - 38, w * 2 - 584, y + 38), 0)
        for x in [0, w * 2]:
            for y in range(56, h * 2 - 30, 28):
                d.ellipse((x - 6, y - 6, x + 6, y + 6), 0)
    if kind == "card":
        for x in [0, w * 2]:
            d.ellipse((x - 19, int(h * 1.36) - 19, x + 19, int(h * 1.36) + 19), 0)
    mask = mask.resize((w, h), 1)
    pad = Image.new("L", (w + 6, h + 6))
    pad.paste(mask, (3, 3))
    rim = ImageChops.subtract(mask, pad.filter(ImageFilter.MinFilter(5)).crop((3, 3, w + 3, h + 3)))
    grad = Image.linear_gradient("L").resize((w, h))
    return mask, rim, grad


def glass(im, x, y, w, h, r=32, kind="base", strength=0.66):
    x, y = round(x), round(y)
    mask, rim, grad = tile(w, h, r, kind)
    bg = (
        im.crop((x, y, x + w, y + h))
        .resize((max(w // 6, 2), max(h // 6, 2)), 2)
        .filter(ImageFilter.GaussianBlur(4))
        .resize((w, h), 2)
    )
    fill = Image.new("RGB", (w, h), (47, 47, 57))
    fill.paste((6, 7, 12), (0, 0, w, h), grad)
    panel = Image.blend(bg, fill, strength)
    if kind in ("pass", "card"):
        light(
            panel,
            15,
            -20,
            120 if kind == "card" else 195,
            (239, 39, 59),
            0.65 if kind == "pass" or strength < 0.5 else 0.12,
        )
        light(panel, w - 5, h + 22, 135, (255, 197, 52), 0.7 if kind == "pass" else 0.13)
    if kind == "button":
        panel = Image.new("RGB", (w, h), (81, 177, 255))
        panel.paste((11, 99, 231), (0, 0, w, h), grad)
        light(panel, w * 0.35, 0, 100, (130, 203, 255), 0.28)
    if kind == "highlight":
        panel = Image.blend(
            im.crop((x, y, x + w, y + h)), Image.new("RGB", (w, h), (37, 137, 255)), strength
        )
    sheen = grad.point(lambda v: 138 * (1 - v / 255) ** 4 + 26)
    panel.paste((245, 247, 255), (0, 0, w, h), ImageChops.multiply(rim, sheen))
    if kind in ("base", "pass", "card"):
        back = Image.new("L", (w + 80, h + 80))
        back.paste(mask, (40, 52))
        back = back.filter(ImageFilter.GaussianBlur(18))
        im.paste(
            (0, 1, 8), (x - 40, y - 40, x + w + 40, y + h + 40), back.point(lambda v: v * 0.56)
        )
    im.paste(panel, (x, y), mask)


def button(im, x, y, w, h, title, hot=0):
    light(im, x + w / 2, y + h * 0.7, w * 0.31, (14, 115, 255), 0.24 + 0.14 * hot)
    glass(im, x, y, w, h, h // 2, "button")
    center(im, x + w / 2, y + h / 2 - 1, title, 22, 1)


def back(im, x, y, flip=1):
    glass(im, x - 34, y - 34, 68, 68, 34, "minor", 0.55)
    stroke(im, [(x + 5 * flip, y - 11), (x - 6 * flip, y), (x + 5 * flip, y + 11)], snow, 2)


@lru_cache(1)
def fadefloor():
    return Image.linear_gradient("L").resize(size).point(lambda v: 204 * (v / 255) ** 4)


def cards(im, t):
    im.paste((0, 1, 9), (0, 0, W, H), fadefloor())
    txt(im, 78, 660, "Select a match to continue", 30, 1)
    fixtures = [
        ("Dortmund", "City", "Sat, Dec 5", "Dortmund", "Man City", "Signal Iduna Park"),
        ("Madrid", "Barcelona", "Sun, Dec 6", "Real Madrid", "Barcelona", "Bernabéu"),
        ("Bayern", "Dortmund", "Sat, Dec 12", "Bayern", "Dortmund", "Allianz Arena"),
        ("City", "Chelsea", "Sun, Dec 13", "Man City", "Chelsea", "Etihad Stadium"),
        ("Bayern", "City", "Wed, Dec 16", "Bayern", "Man City", "Allianz Arena"),
    ]
    for j, (a, b, day, L, R, ground) in enumerate(fixtures):
        x = round(745 + (j - 2) * 448 + 395 * (1 - step(t, -0.1, 1.21)))
        if x < -430 or x > 1920:
            continue
        y = round(746 - (35 if j == 2 else 0) * step(t, 0.42, 1.24))
        glass(im, x, y, 430, 256, 30, "card", 0.35 if j == 2 else 0.81)
        logo(im, x + 48, y + 46, a, 56)
        logo(im, x + 90, y + 46, b, 56)
        glass(im, x + 220, y + 26, 189, 38, 19, "minor", 0.15)
        center(im, x + 314, y + 45, day + "  ·  20:45", 16, 1)
        txt(im, x + 23, y + 107, L + "  vs  " + R, 27, 1)
        txt(im, x + 23, y + 143, day + "   ·   " + ground, 17, 0, mist)
        for k in range(25, 410, 11):
            stroke(im, [(x + k, y + 174), (x + k + 4, y + 174)], (113, 111, 119))
        txt(im, x + 23, y + 214, "from", 17, 0, mist)
        txt(im, x + 69, y + 213, "€65", 23, 1)
        if j == 2:
            button(im, x + 354, y + 189, 50, 50, "", 1)
            stroke(im, [(x + 375, y + 205), (x + 383, y + 214), (x + 375, y + 223)], snow, 3)


def dock(im, t):
    if t < 5.36:
        w = 852
        y = 935
        glass(im, 960 - w // 2, y, w, 110, 55)
        pair(im, 596, y + 55, 58)
        txt(im, 695, y + 39, "Bayern vs Dortmund", 25, 1)
        txt(im, 695, y + 73, "Sat, Dec 12  ·  20:45", 17, 0, mist)
        button(im, 1018, y + 13, 354, 84, "Get tickets", step(t, 3.54, 4.14))
    elif t < 9.26:
        glass(im, 711, 938, 498, 106, 53)
        pair(im, 772, 991, 53)
        txt(im, 862, 976, "Bayern vs Dortmund", 24, 1)
        txt(im, 862, 1009, "Allianz Arena   ·   20:45", 17, 0, mist)
    else:
        seat = t >= 17.46
        view = t >= 22
        detail = t >= 13
        w = 684 if view else 973 if seat else 372
        x = 960 - w // 2
        glass(im, x, 938, w, 106, 53)
        back(im, x + 52, 991)
        if view:
            txt(im, x + 105, 976, "Seat view", 24, 1)
            txt(im, x + 105, 1009, "Block 114  ·  Row 12  ·  Seats 10, 11", 16, 0, mist)
            button(im, x + w - 273, 951, 260, 80, "Confirm", step(t, 26.8, 27.39))
        else:
            txt(im, x + 105, 976, "Block 114" if detail else "West Stand", 24, 1)
            txt(
                im,
                x + 105,
                1009,
                "Lower tier  ·  €180 a seat" if detail else "From €140 a seat",
                17,
                0,
                mist,
            )
            if seat:
                stroke(im, [(x + 330, 968), (x + 330, 1013)], (116, 117, 130))
                two = t >= 18.75
                txt(
                    im,
                    x + 367,
                    990,
                    "Row 12  ·  Seats 10, 11" if two else "Row 12  ·  Seat 10",
                    22,
                    1,
                )
                button(
                    im,
                    x + w - 317,
                    951,
                    304,
                    80,
                    "Continue  ·  €360" if two else "Continue  ·  €180",
                    step(t, 20.9, 21.52),
                )


def stand(im, t):
    u = step(t, 7.42, 8.03)
    for a, b in [(472, 320), (798, 324), (1128, 320)]:
        glass(im, a, 22, b, 263, 19, "highlight", 0.45 * u if a == 798 else 0.025)
    if u:
        glass(im, 835, 99, 250, 93, 46)
        center(im, 960, 130, "West Stand", 23)
        center(im, 960, 165, "from €140", 17, 0, mist)


def blocks(im, t):
    for j in range(4):
        for upper in (True, False):
            n = (96 if upper else 112) + j
            v = [q["xy"] for q in xy["268"] if q["id"].startswith(f"B{n}-")]
            x, y = np.min(v, axis=0)
            X, Y = np.max(v, axis=0)
            cx = round((x + X) / 2)
            cy = 65 if upper else 574
            u = step(t, 11.64, 12.2) if n == 114 else 0
            glass(
                im,
                x - 6,
                y - 6,
                round(X - x + 12),
                round(Y - y + 12),
                14,
                "highlight",
                0.025 + 0.44 * u,
            )
            glass(im, cx - 91, cy - 41, 182, 82, 41, "base", 0.8)
            center(im, cx, cy - 13, f"Block {n}", 21)
            num = sum(s["available"] for s in seats if s["block"] == n)
            center(im, cx, cy + 15, ("€140" if upper else "€180") + f"  ·  {num} left", 16, 0, mist)


def mapxy(x, y):
    return round((x - 960) * 1.39 + 960), round((y - 540) * 0.89 + 447)


@lru_cache(1)
def picker():
    bg = still(367).resize((160, 90), 2).filter(ImageFilter.GaussianBlur(5)).resize(size, 2)
    bg = Image.blend(bg, Image.new("RGB", size, (14, 13, 17)), 0.89)
    chairs = Image.open("assets/availability.png").convert("RGBA").resize((2669, 961), 1)
    col = chairs.convert("RGB").point(lambda v: min(255, v * 1.04 + 12))
    shadow = chairs.getchannel("A").filter(ImageFilter.GaussianBlur(6))
    bg.paste((0, 0, 0), (-374, -27, 2295, 934), shadow)
    bg.paste(col, (-374, -34), chairs)
    for x, n, d in [(49, 113, 1), (1624, 115, -1)]:
        glass(bg, x, 113, 247, 87, 44)
        back(bg, x + (45 if d > 0 else 202), 156, d)
        cx = x + (150 if d > 0 else 94)
        center(bg, cx, 141, "Block " + str(n), 21)
        center(
            bg,
            cx,
            171,
            "€180  ·  %d left" % sum(q["available"] for q in seats if q["block"] == n),
            16,
            0,
            mist,
        )
    for x, title, c in [
        (622, "Available", (101, 129, 174)),
        (805, "Selected", azure),
        (988, "Taken", (59, 65, 76)),
    ]:
        ImageDraw.Draw(bg).rounded_rectangle((x, 877, x + 16, 895), 4, c)
        txt(bg, x + 31, 886, title, 17, 0, mist)
    stroke(bg, [(1124, 875), (1124, 897)], (93, 93, 107))
    return bg


def choose(t):
    im = picker().copy()
    n = (t >= 17.46) + (t >= 18.75)
    txt(im, 1154, 886, ("%d of 6 selected" % n), 17, 0, mist)
    for j, (x, y) in enumerate(targets[:n]):
        X, Y = mapxy(x, y)
        light(im, X, Y, 41, (0, 104, 255), 0.85)
        glass(im, X - 17, Y - 15, 35, 32, 7, "button")
        stroke(im, [(X - 7, Y), (X - 2, Y + 5), (X + 7, Y - 5)], snow, 3)
    return im


@lru_cache(1)
def qr():
    code = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=5, border=4)
    code.add_data("3DSTAD DEMO | BAY-BVB | 2026-12-12 20:45 | W3 B114 R12 S10-11 | EUR360")
    code.make(fit=True)
    p = code.make_image(fill_color="#101620", back_color="white").convert("RGB")
    p.save("assets/ticket-qr.png")
    return p


def ticket(im, t):
    u = step(t, 27.93, 28.66)
    x = 370
    y = round(348 + 88 * (1 - u))
    w = 1180
    h = 372
    glass(im, x, y, w, h, 32, "pass", 0.42)

    def text(X, Y, *a):
        txt(im, x + X, y + Y, *a)

    text(46, 47, "3 D S T A D     /     Bundesliga  2026–27      ·      Matchday  18", 16, 1)
    text(688, 47, "Nº  0214  12  1011", 15, 0, mist)
    logo(im, x + 75, y + 111, "Bayern", 60)
    logo(im, x + 622, y + 111, "Dortmund", 60)
    text(124, 111, "Bayern", 43, 1)
    text(308, 113, "vs", 23, 0, mist)
    text(374, 111, "Dortmund", 43, 1)
    text(
        46,
        166,
        "Sat 12 Dec 2026   ·   Kick-off 20:45   ·   Allianz Arena, München",
        20,
        0,
        (232, 232, 238),
    )
    for j, (k, v) in enumerate(
        zip(
            ["G A T E", "S T A N D", "B L O C K", "R O W", "S E A T S", "P R I C E"],
            ["W3", "West", "114", "12", "10–11", "€360"],
        )
    ):
        text(46 + j * 133, 228, k, 14, 1, mist)
        text(46 + j * 133, 263, v, 31, 1)
    text(46, 328, "Admit 2    ·    Adults    ·    Demo ticket    ·    Doors 18:45", 15, 0, mist)
    for j in range(65):
        if (j * 11 + j**2) % 17 > 7:
            stroke(
                im, [(x + 641 + j * 2.6, y + 318), (x + 641 + j * 2.6, y + 336)], mist, (j % 3) + 1
            )
    for j in range(32, h - 22, 12):
        stroke(im, [(x + 869, y + j), (x + 869, y + j + 5)], mist)
    center(im, x + 1023, y + 44, "A D M I T   T W O", 15)
    r = step(t, 30.34, 31.48)
    if r:
        q = qr()
        k = round(r * q.height)
        im.paste(q.crop((0, 0, q.width, k)), (x + 1023 - q.width // 2, y + 181 - q.height // 2))
        if r < 1:
            stroke(
                im,
                [(x + 904, y + 181 - q.height // 2 + k), (x + 1143, y + 181 - q.height // 2 + k)],
                azure,
                3,
            )
    if r < 1:
        center(im, x + 1023, y + 319, "Issuing tickets…", 18)
        if r == 0:
            for j in range(10):
                a = (t * 1.5 + j / 10) * pi * 2
                dot(im, x + 1023 + 28 * cos(a), y + 180 + 28 * sin(a), 4, tuple([50 + 20 * j] * 3))
    else:
        dot(im, x + 952, y + 320, 5, (76, 239, 169))
        center(im, x + 1036, y + 319, "Ready to scan", 18)


def cursor(im, t):
    points = [
        (0, 1574, 943),
        (0.68, 1462, 902),
        (1.56, 1124, 925),
        (1.87, 1124, 925),
        (2.8, 1154, 982),
        (3.89, 1197, 984),
        (4.94, 1197, 984),
        (6.48, 1178, 388),
        (7.95, 1028, 191),
        (8.7, 1028, 191),
        (10.15, 935, 305),
        (11.3, 849, 269),
        (12.19, 1123, 735),
        (12.78, 1123, 735),
        (14.91, 1414, 829),
        (15.52, 1414, 829),
        (17.35, *mapxy(*targets[0])),
        (17.73, *mapxy(*targets[0])),
        (18.62, *mapxy(*targets[1])),
        (19.61, *mapxy(*targets[1])),
        (21.19, 1287, 990),
        (22.49, 1287, 990),
        (23.31, 1076, 813),
        (24.4, 868, 505),
        (25.63, 1302, 518),
        (27.34, 1152, 991),
        (27.99, 1152, 991),
    ]
    if t >= 28:
        return
    for (a, x, y), (b, X, Y) in zip(points, points[1:]):
        if a <= t <= b:
            u = step(t, a, b)
            x += (X - x) * u
            y += (Y - y) * u
            break
    scale = 1
    for click in [1.8, 4.58, 8.65, 12.72, 17.46, 18.75, 21.79, 27.73]:
        age = t - click
        if 0 <= age <= 0.37:
            r = round(10 + 78 * age)
            scale = 1 - 0.25 * sin(pi * age / 0.37)
            q = ImageDraw.Draw(im, "RGBA")
            q.ellipse(
                (x - r, y - r, x + r, y + r),
                outline=(242, 249, 255, int(199 * (1 - age / 0.37))),
                width=2,
            )
    poly = [
        (round(x + i * scale), round(y + j * scale))
        for i, j in [(0, 0), (11, 33), (16, 21), (31, 18)]
    ]
    d = ImageDraw.Draw(im)
    d.polygon(poly, fill=(1, 5, 10))
    stroke(im, poly + poly[:1], snow, 2)


def blend(im, fn, opacity):
    if opacity <= 0:
        return im
    a = im.copy() if opacity < 1 else im
    fn(a)
    return Image.blend(im, a, opacity) if opacity < 1 else a


@lru_cache(1)
def outfocus():
    return Image.fromarray(cv.convertScaleAbs(blur(np.array(still(683)), 14), alpha=0.63))


def compose(f):
    t = (f - 1) / 25
    im = base(f)
    picker_alpha = step(t, 14.67, 15.65) * (1 - step(t, 21.95, 22.47))
    if picker_alpha:
        p = choose(t)
        if picker_alpha < 1:
            # The isolated seats expand from their camera projection into the picker.
            k = 1 - picker_alpha
            xscale = 1 - 0.28 * k
            yscale = 1 + 0.12 * k
            transform = np.array(
                [
                    [xscale, 0, 960 * (1 - xscale)],
                    [0, yscale, 540 - 447 * yscale - 93 * picker_alpha],
                    [0, 0, 1],
                ]
            )
            p = Image.fromarray(warp(np.asarray(p), transform))
            im = Image.blend(im, p, picker_alpha)
            im = Image.fromarray(blur(np.array(im), 0.5 + 9 * sin(pi * picker_alpha)))
        else:
            im = p
    if 22.1 < t < 22.55:
        for x, y in targets:
            light(im, x, y, 45, (0, 113, 255), 0.97 * sin(pi * (t - 22.1) / 0.45))
            light(im, x, y, 14, (192, 230, 255), 0.94 * sin(pi * (t - 22.1) / 0.45))
    if t < 2.47:
        im = blend(im, lambda a: cards(a, t), 1 - step(t, 1.85, 2.47))
    if 6.97 < t < 9.11:
        im = blend(im, lambda a: stand(a, t), step(t, 7, 7.4) * (1 - step(t, 8.66, 8.98)))
    if 10.4 < t < 13.11:
        im = blend(im, lambda a: blocks(a, t), step(t, 10.48, 10.97) * (1 - step(t, 12.74, 13.08)))
    if 2 < t < 30.42:
        o = step(t, 2, 2.69) * (1 - step(t, 29.5, 30.42))
        for a in [5.36, 9.26, 13, 17.46, 22]:
            o *= step(abs(t - a), 0, 0.24)
        im = blend(im, lambda a: dock(a, t), o)
    if t > 27.75:
        im = Image.blend(im, outfocus(), step(t, 27.75, 28.61))
        im = blend(im, lambda a: ticket(a, t), step(t, 27.93, 28.65))
    txt(im, 46, 53, "tifo", 43, 3)
    cursor(im, t)
    return monitor(im, t)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        for t in sys.argv[1:]:
            f = 1 + round(float(t) * 25)
            im = compose(f)
            im.save(f"renders/shot-{t}.png")
            im.resize((864, 486), 1).save(f".cache/{t}.jpg", quality=94)
    else:
        cmd = [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            "1920x1080",
            "-r",
            "25",
            "-i",
            "pipe:0",
            "-i",
            "vd.mp4",
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-vf",
            "scale=out_color_matrix=bt709,format=yuv420p",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-threads",
            "4",
            "-crf",
            "15",
            "-c:a",
            "copy",
            "-movflags",
            "+faststart",
            "-t",
            "35.2",
            "output/final_video.mp4",
        ]
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        for f in range(1, 881):
            if f % 25 == 1:
                print("Second", f // 25, flush=True)
            proc.stdin.write(compose(f).tobytes())
        proc.stdin.close()
        assert proc.wait() == 0
