"""Draw scalable team insignia and extract four supporting crests from the supplied film."""

from PIL import Image, ImageDraw, ImageFont, ImageOps
import subprocess, math, io


def font(pt):
    return ImageFont.truetype("/System/Library/Fonts/HelveticaNeue.ttc", pt, index=9)


size = 600
for club in ["Bayern", "Dortmund"]:
    im = Image.new("RGBA", (size, size))
    d = ImageDraw.Draw(im)

    def disc(r, c):
        d.ellipse((300 - r, 300 - r, 300 + r, 300 + r), fill=c)

    if club == "Bayern":
        for r, c in [(299, "white"), (283, "#d40d33"), (195, "white"), (181, "#0b66c9")]:
            disc(r, c)
        for word, start, step in [("FC BAYERN", -66, 16.5), ("MÜNCHEN", 237, -19)]:
            for i, ch in enumerate(word):
                a = start + i * step
                patch = Image.new("RGBA", (120, 120))
                ImageDraw.Draw(patch).text((60, 60), ch, font=font(77), anchor="mm", fill="white")
                patch = patch.rotate(-a if step > 0 else 180 - a, resample=2)
                im.alpha_composite(
                    patch,
                    (
                        round(240 + 237 * math.sin(math.radians(a))),
                        round(240 - 237 * math.cos(math.radians(a))),
                    ),
                )
        patch = Image.new("RGBA", (600, 600))
        for x in range(20, 600, 83):
            for y in range(0, 800, 174):
                ImageDraw.Draw(patch).polygon(
                    [(x, y - 87), (x + 42, y), (x, y + 87), (x - 42, y)], fill="white"
                )
        patch = patch.rotate(23, resample=2)
        mask = Image.new("L", im.size)
        ImageDraw.Draw(mask).ellipse((119, 119, 481, 481), fill=255)
        im.paste(Image.alpha_composite(im, patch), mask=mask)
    else:
        for r, c in [(299, "#191915"), (286, "#ffde00"), (266, "black"), (245, "#ffde00")]:
            disc(r, c)
        for x, y, ch in [(164, 295, "B"), (300, 205, "V"), (436, 295, "B")]:
            d.text((x, y), ch, font=font(193), fill="black", anchor="mm")
        d.text((300, 440), "09", font=font(128), fill="black", anchor="mm")
    im.save("assets/" + club + ".png")
im = Image.open(
    io.BytesIO(
        subprocess.check_output(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-ss",
                "1.45",
                "-i",
                "vd.mp4",
                "-frames:v",
                "1",
                "-vf",
                "crop=1500:300:50:660",
                "-f",
                "image2pipe",
                "-vcodec",
                "png",
                "-",
            ]
        )
    )
)
for club, x, y, w, h in [
    ("Madrid", 455, 79, 18, 27),
    ("Barcelona", 470, 82, 18, 20),
    ("City", 943, 74, 18, 24),
    ("Chelsea", 962, 74, 20, 24),
]:
    patch = im.crop((x - w // 2, y - h // 2, x + w // 2, y + h // 2)).resize((96, 96), 1)
    mask = Image.new("L", patch.size)
    ImageDraw.Draw(mask).ellipse((0, 0, 95, 95), fill=255)
    patch.putalpha(mask)
    patch.save("assets/" + club + ".png")
