"""Step 2. Sunset panorama built from the photograph's own sky, for light and reflections."""

from pathlib import Path

CLIENT = Path(__file__).resolve().parents[2]
FEATURE = CLIENT / "src/features/login-entrance"
PHOTO = str(Path(__file__).resolve().parent / "source/login-photograph.jpg")
WORK = Path(__file__).resolve().parent / "work"
WORK.mkdir(exist_ok=True)
import numpy as np, cv2

P = PHOTO
img = (cv2.imread(P)[:, :, ::-1] / 255.0).astype(np.float32)
lin = np.where(img <= 0.04045, img / 12.92, ((img + 0.055) / 1.055) ** 2.4).astype(np.float32)
f, hy, yaw = np.load(WORK / "cam.npy")[:3]
H, W = 1024, 2048
u, v = np.meshgrid((np.arange(W) + 0.5) / W, (np.arange(H) + 0.5) / H)
a = -(u - 0.5) * 2 * np.pi
el = (0.5 - v) * np.pi  # blender equirect: u=.5 -> +X
x, y = np.cos(a), np.sin(a)
az = np.arctan2(x, y)  # yaw, 0=+Y
tri = lambda t: 1 - np.abs((t % 2) - 1)
hw = np.radians(64)
wob = 0.22 * np.sin(el * 5.1 + 1.3 * np.sin(az)) + 0.10 * np.sin(az * 3 + el * 2)
px = 8 + 360 * tri((az + np.radians(58) + wob) / hw + 0.9)
py = 350 - 342 * np.clip(el / np.radians(62), 0, 1) ** 0.85
sky = cv2.remap(
    lin,
    px.astype(np.float32),
    np.clip(py, 2, 480).astype(np.float32),
    cv2.INTER_LINEAR,
    borderMode=cv2.BORDER_REFLECT,
)
sky = cv2.GaussianBlur(sky, (0, 0), 1.2)
sun = np.radians(-58)
w = np.exp(-(((np.angle(np.exp(1j * (az - sun)))) / 1.0) ** 2))
hor = np.exp(-np.clip(el, 0, None) / np.radians(13))
warm = np.array([1.25, 0.50, 0.13])
peach = np.array([0.95, 0.47, 0.25])
glow = warm * w[..., None] * 1.5 + peach * (1 - w[..., None]) * 0.8
k = (hor * 0.85)[..., None]
out = sky * (1 - k) + glow * k
sd = np.exp(
    -(((np.angle(np.exp(1j * (az - sun)))) / 0.05) ** 2 + ((el - np.radians(7)) / 0.05) ** 2)
)
out += sd[..., None] * np.array([14, 7, 2.4])
rng = np.random.default_rng(4)


def noise(n, s):
    r = rng.random(n)
    r = np.r_[r, r[:1]]
    return np.interp((az + np.pi) / (2 * np.pi) * n, np.arange(n + 1), r) * s


tree = np.radians(2.2 + noise(24, 3) + noise(90, 2) + noise(420, 1.0))
tree = tree * np.clip((0.45 - np.cos(az)) * 3, 0, 1)
m = (el < tree) & (el > 0)
fol = (
    np.array([0.020, 0.024, 0.010])
    * (
        0.5
        + 1.3
        * cv2.resize(
            rng.random((256, 512)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC
        )
    )[..., None]
)
out = np.where(m[..., None], fol, out)
# covered parking opposite the entrance, the golden band visible in the photo's glass
c = np.angle(np.exp(1j * (az - np.radians(170))))
inb = np.abs(c) < np.radians(48)
top = np.radians(3.4) * np.cos(c)
b = inb & (el < top) & (el > top - np.radians(0.9))
out = np.where(b[..., None], np.array([1.7, 0.85, 0.22]), out)
posts = inb & (np.abs(((np.degrees(c) + 60) % 12) - 6) < 0.22) & (el < top) & (el > -0.02)
out = np.where(posts[..., None], np.array([0.5, 0.27, 0.09]), out)
g = el <= 0
gb = np.clip(-el / np.radians(5), 0, 1)[..., None]
fade = np.exp(el / np.radians(9))[..., None]
out = np.where(
    g[..., None],
    np.array([0.055, 0.045, 0.042])
    + np.array([0.30, 0.17, 0.09]) * fade * 0.45 * gb
    + np.array([-0.035, -0.021, -0.032]) * (1 - gb),
    out,
)
cv2.imwrite(str(WORK / "env.hdr"), out[:, :, ::-1].astype(np.float32))
t = np.clip(out, 0, 1)
t = np.where(t <= 0.0031308, t * 12.92, 1.055 * t ** (1 / 2.4) - 0.055)
cv2.imwrite(str(WORK / "env.png"), (t[:, :, ::-1] * 255).astype(np.uint8))
