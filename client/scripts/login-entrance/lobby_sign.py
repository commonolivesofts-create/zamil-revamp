"""Makes the lit company sign above the lobby display (assets/lobby-sign.webp) from the official
logo. Red holds the lettering and green the green parts, each with a margin for its halo."""

from pathlib import Path

import cv2
import numpy as np
from PIL import Image

CLIENT = Path(__file__).resolve().parents[2]
TARGET = CLIENT / "src/features/login-entrance/assets/lobby-sign.webp"
ENLARGE = 4  # work size; the file is stored at half of it

logo = np.asarray(Image.open(CLIENT / "public/zamil-logo.png").convert("RGB")).astype(np.float32)
size = logo.shape[:2]
ink = (255 - logo).reshape(-1, 3)
# How much of each ink, grey and green, explains a pixel.
inks = np.array([[102, 102, 102], [255, 115, 245]], np.float32).T
share = np.linalg.lstsq(inks, ink.T, rcond=None)[0].T
share = np.clip(share, 0, 1).reshape(*size, 2)
# Decided on smoothed values, so antialiased rims do not change ink.
near = cv2.GaussianBlur(share, (0, 0), 1.5)
green = near[..., 1] > near[..., 0] * 0.6
as_green = ink.reshape(logo.shape) @ np.array([0.6, 0, 0.4], np.float32) / 251
as_grey = ink.reshape(logo.shape)[..., 1] / 102
coverage = np.where(green, as_green, as_grey)

channels = []
for part in (~green, green):
    mask = np.clip(coverage * part, 0, 1).astype(np.float32)
    mask = cv2.resize(mask, None, fx=ENLARGE, fy=ENLARGE, interpolation=cv2.INTER_CUBIC)
    mask = cv2.GaussianBlur(mask, (0, 0), 2.1)
    mask = np.clip((mask - 0.5) / 0.40 + 0.5, 0, 1)
    channels.append(mask * mask * (3 - 2 * mask))
height, width = channels[0].shape
margin = width // 8
sign = np.zeros((height + 2 * margin, width + 2 * margin, 3), np.float32)
for i, channel in enumerate(channels):
    sign[margin : margin + height, margin : margin + width, i] = channel
sign = cv2.resize(sign, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
Image.fromarray((sign * 255 + 0.5).astype(np.uint8)).save(TARGET, lossless=True, method=6)
print(TARGET.name, TARGET.stat().st_size // 1024, "KB")
