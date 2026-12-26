"""Step 4. Grades and compresses the renders into the feature's assets, and sets the rebuilt
entrance into the photograph (view-0), which the live scene and the login background share.
Step 6. `package_assets.py login-background.png` installs the captured login background."""

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
FEATURE = HERE.parents[1] / "src/features/login-entrance"
WORK = HERE / "work"
SIZE = (2508, 1412)  # view-0: 1.5 times the photograph
ENTRANCE_CROP = (472, 600, 800, 824)  # as in scene.py
HALF_WIDTH, DEPTH, HEIGHT = 2.372, 5.65, 4.287


def grade(image):
    """Contrast, saturation and local contrast matched to the photograph."""
    x = np.clip(image.astype(np.float32) / 255 * 1.10, 0, 1)
    x = x * 0.55 + x * x * (3 - 2 * x) * 0.45
    luma = (x @ np.array([0.114, 0.587, 0.299], np.float32))[..., None]
    x = luma + (x - luma) * 1.18
    wide = cv2.GaussianBlur(luma[..., 0], (0, 0), image.shape[1] / 60)[..., None]
    fine = cv2.GaussianBlur(luma[..., 0], (0, 0), 1.4)[..., None]
    x = x + (luma - wide) * 0.16 + (luma - fine) * 0.35
    return (np.clip(x, 0, 1) * 255).astype(np.uint8)


def save(bgr, name, quality):
    path = FEATURE / "assets" / name
    Image.fromarray(bgr[:, :, ::-1]).save(path, quality=quality, method=6)
    print(name, path.stat().st_size // 1024, "KB")


def without_pergola(photo):
    """Fills in what stands behind the pergola, which the live scene draws as real geometry."""
    out = photo.astype(np.float32)

    def feathered(polygon):
        mask = np.zeros(photo.shape[:2], np.uint8)
        cv2.fillPoly(mask, [np.array(polygon, np.int32)], 255)
        return cv2.GaussianBlur(cv2.dilate(mask, np.ones((3, 3))), (0, 0), 0.8)[..., None] / 255

    def blend(patch, mask):
        out[:] = out * (1 - mask) + patch * mask

    # Legs: planting beside each one, matched in brightness row by row.
    for foot, head, end, shift, sky in [
        ((12, 33), (25, 41), 790, 21, 625),
        ((67, 90), (80, 99), 797, 26, 690),
        ((261, 278), (266, 281), 790, 20, 690),
        ((337, 354), (344, 360), 797, -21, 690),
    ]:
        start = 600
        patch = np.roll(out, -shift, axis=1)
        for y in range(start, end):
            t = (y - start) / (end - start)
            left = round(head[0] * (1 - t) + foot[0] * t) - 2
            right = round(head[1] * (1 - t) + foot[1] * t) + 2
            ends = out[y, max(left - 3, 0) : left].mean(0), out[y, right : right + 3].mean(0)
            s = np.linspace(0, 1, right - left)[:, None]
            straight = ends[0] * (1 - s) + ends[1] * s
            planted = np.clip((y - sky) / 14, 0, 1)
            patch[y, left:right] = patch[y, left:right] * planted + straight * (1 - planted)
        blend(
            patch, feathered([(head[0], start), (head[1], start), (foot[1], end), (foot[0], end)])
        )
    # Roof: each column runs on from the wall or sky above it to that below it.
    top = np.interp(np.arange(400), [22, 78, 79, 362], [584, 588, 572, 607]).round().astype(int)
    bottom = np.interp(np.arange(400), [22, 85, 270, 362], [615, 611, 636, 630]).round().astype(int)
    source, patch = out.copy(), out.copy()
    for x in range(20, 362):
        a, b = top[x], bottom[x]
        above, below = source[a - 5 : a, x].mean(0), source[b : b + 5, x].mean(0)
        t = np.linspace(0, 1, b - a)[:, None]
        patch[a:b, x] = above * (1 - t) + below * t
    roof = [(x, top[x]) for x in range(20, 362)] + [(x, bottom[x]) for x in range(361, 19, -1)]
    blend(patch, feathered(roof))
    return np.clip(out, 0, 255).astype(np.uint8)


def photograph_with_entrance(view):
    photo = without_pergola(cv2.imread(str(HERE / "source/login-photograph.jpg")))
    base = cv2.resize(photo, SIZE, interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    base += (base - cv2.GaussianBlur(base, (0, 0), 1.6)) * 0.45
    scale = np.array([SIZE[0] / view["w"], SIZE[1] / view["h"]])

    x0, y0, x1, y1 = (np.array(ENTRANCE_CROP) * np.tile(scale, 2)).round().astype(int)
    render = grade(cv2.imread(str(WORK / "photo.png")))
    render = cv2.resize(render, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)

    # Outline of the entrance as the photograph's camera sees it.
    corners = np.array(
        [(x, y, z) for x in (-HALF_WIDTH, HALF_WIDTH) for y in (-0.05, DEPTH) for z in (0, HEIGHT)]
    )
    dx, dy = corners[:, 0] - view["x"], corners[:, 1] - view["y"]
    sin, cos = np.sin(view["yaw"]), np.cos(view["yaw"])
    depth = dx * sin + dy * cos
    px = view["px"] + view["f"] * (dx * cos - dy * sin) / depth
    py = view["py"] - view["f"] * (corners[:, 2] - 1.7) / depth
    hull = cv2.convexHull((np.c_[px, py] * scale).astype(np.float32))
    mask = np.zeros(SIZE[::-1], np.float32)
    cv2.fillConvexPoly(mask, (hull * 16).round().astype(np.int32), 1.0, cv2.LINE_AA, 4)
    mask = cv2.GaussianBlur(mask, (0, 0), 0.8)[y0:y1, x0:x1, None]
    base[y0:y1, x0:x1] = base[y0:y1, x0:x1] * (1 - mask) + render * mask
    return np.clip(base, 0, 255).astype(np.uint8)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        target = HERE.parents[1] / "public/assets/zamil-plastics-entrance.webp"
        Image.open(sys.argv[1]).convert("RGB").save(target, quality=84, method=6)
        print(target.name, target.stat().st_size // 1024, "KB")
        sys.exit()
    # int16 positions in 2 mm steps: x right, y up, z out of the building.
    solid = np.clip(np.round(np.load(WORK / "solid.npy") / 0.002), -32767, 32767)
    solid.astype("<i2").tofile(FEATURE / "assets/entrance-geometry.bin")
    panes = json.loads((WORK / "glass.json").read_text())
    panes = [[v if isinstance(v, str) else round(v, 4) for v in pane] for pane in panes]
    lines = ",\n".join(f"  {json.dumps(pane)}" for pane in panes)
    (FEATURE / "panes.json").write_text(f"[\n{lines}\n]\n", newline="\n")
    views = json.loads((FEATURE / "views.json").read_text())["views"]
    save(photograph_with_entrance(views[0]), "view-0.webp", 82)
    for view in views[1:]:
        save(grade(cv2.imread(str(WORK / f"{view['id']}.png"))), f"{view['id']}.webp", 84)
