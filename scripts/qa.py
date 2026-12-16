"""Verify the delivered bitstream and render a contact sheet from the decoded frames."""

import numpy as np, cv2 as cv, json, subprocess, pathlib
from film import cams, project, warp, W, H, seats, screen

src = "output/final_video.mp4"
meta = json.loads(
    subprocess.check_output(
        ["ffprobe", "-v", "error", "-of", "json", "-show_format", "-show_streams", src]
    )
)
video = next(s for s in meta["streams"] if s["codec_type"] == "video")
assert (video["width"], video["height"], video["avg_frame_rate"], video["nb_frames"]) == (
    1920,
    1080,
    "25/1",
    "880",
)
assert any(s["codec_type"] == "audio" for s in meta["streams"])
assert abs(float(meta["format"]["duration"]) - 35.2) < 0.02
sample = [
    0,
    1.6,
    3.9,
    5.9,
    7,
    8.36,
    9.6,
    10.9,
    12.32,
    13.88,
    14.64,
    15.72,
    17.92,
    19.4,
    21.6,
    22.8,
    23.52,
    24,
    24.96,
    25.68,
    26.56,
    27.64,
    28.72,
    30.8,
    32.2,
    35.12,
]
samples = {1 + round(t * 25): t for t in sample}
c = cv.VideoCapture(src)
last = None
f = 0
sheet = []
changes = []
qr = None
while True:
    ok, im = c.read()
    if not ok:
        break
    f += 1
    small = cv.resize(im, (384, 216), interpolation=cv.INTER_AREA)
    assert small.std() > 12, f
    if last is not None:
        changes.append(float(cv.absdiff(small, last).mean()))
    last = small.copy()
    if f in samples:
        cv.putText(
            small,
            "%05.2f" % samples[f],
            (7, 207),
            cv.FONT_HERSHEY_SIMPLEX,
            0.45,
            (255, 255, 255),
            1,
            cv.LINE_AA,
        )
        sheet.append(small)
    if f == 830:
        qr = cv.QRCodeDetector().detectAndDecode(im)[0]
c.release()
assert f == 880 and "B114 R12 S10-11" in qr, (f, qr)
while len(sheet) % 4:
    sheet.append(np.zeros_like(sheet[0]))
cv.imwrite(
    "renders/contact.jpg",
    np.vstack([np.hstack(sheet[i : i + 4]) for i in range(0, len(sheet), 4)]),
    [cv.IMWRITE_JPEG_QUALITY, 94],
)
# Check coverage of every seated pan pose, including the image corners.
gap = 0
for f in range(602, 683):
    a, b = (601, 642) if f < 642 else (642, 683)
    m = 1 + 0.158 * max(0, np.sin(np.pi * (cams[f - 1][3] - 134) / 86)) ** 0.8
    T = np.array([[m, 0, 960 * (1 - m)], [0, m, 540 * (1 - m)], [0, 0, 1]])
    src_mask = np.full((H, W), 255, np.uint8)
    cov = np.maximum(*[warp(src_mask, T @ project(k, f), cv.BORDER_CONSTANT) for k in [a, b]])
    gap = max(gap, int((cov == 0).sum()))
assert gap == 0, gap
report = {
    "frames": 880,
    "duration": 35.2,
    "resolution": "1920x1080",
    "fps": 25,
    "audio": "AAC",
    "qr": qr,
    "max_missing_pan_pixels": gap,
    "peak_mean_frame_difference": max(changes),
    "peak_frame": int(np.argmax(changes) + 2),
    "samples_s": sample,
}
print(report)
json.dump(report, open("data/qa.json", "w"), indent=2)
