"""Step 1. Solves the photograph's camera and the entrance size from measured points."""

from pathlib import Path

CLIENT = Path(__file__).resolve().parents[2]
FEATURE = CLIENT / "src/features/login-entrance"
PHOTO = str(Path(__file__).resolve().parent / "source/login-photograph.jpg")
WORK = Path(__file__).resolve().parent / "work"
WORK.mkdir(exist_ok=True)
import numpy as np
from scipy.optimize import least_squares

c = lambda x, y: (470 + x / 5, 590 + y / 5)


# building frame: x along front (left->corner), y into building, z up. corner = (W/2,0)
def cam(p, P):
    f, hy, yaw, cx, cy = p[:5]
    eye = 1.7
    P = np.asarray(P, float)
    d = P - np.array([cx, cy, eye])
    fw = np.array([np.sin(yaw), np.cos(yaw)])
    rt = np.array([np.cos(yaw), -np.sin(yaw)])
    Z = d[:, 0] * fw[0] + d[:, 1] * fw[1]
    X = d[:, 0] * rt[0] + d[:, 1] * rt[1]
    return np.c_[836 + f * X / Z, hy - f * d[:, 2] / Z]


def model(p):
    W, D, Ht, Hf, o = p[5:10]
    pts = [
        (-W / 2 - o, -o, Ht),
        (W / 2 + o, -o, Ht),
        (W / 2 + o, D, Ht),
        (-W / 2 - o, -o, Hf),
        (W / 2 + o, -o, Hf),
        (W / 2 + o, D, Hf),
        (-W / 2, 0, 0),
        (W / 2, 0, 0),
        (W / 2, D, 0),
    ]
    return cam(p, pts)


obs = np.array(
    [
        c(118, 180),
        c(838, 118),
        c(1565, 232),
        c(118, 243),
        c(838, 195),
        c(1565, 298),
        c(115, 1052),
        c(805, 1097),
        c(1512, 1055),
    ]
)


def res(p):
    r = (model(p) - obs).ravel()
    # facade parapet and kerb line converge at the front VP
    f, hy, yaw = p[:3]
    v1 = 836 + f / np.tan(yaw) if abs(np.tan(yaw)) > 1e-6 else 1e9
    return np.r_[r, (v1 + 678) / 60, (hy - 705) / 6, (p[9] - 0.12) * 20, (p[0] - 1300) / 400]


best = None
for f0 in (900, 1150, 1500):
    for y0 in (-0.5, -0.75, -1.0):
        p0 = [f0, 705, y0, -2, -20, 3.2, 2.8, 3.4, 3.1, 0.1]
        p0[3] = -20 * np.sin(y0) + 4
        p0[4] = -20 * np.cos(y0)
        s = least_squares(res, p0, loss="soft_l1")
        if best is None or s.cost < best.cost:
            best = s
p = best.x
print(best.cost)
print(dict(zip("f hy yaw cx cy W D Ht Hf o".split(), p.round(4))))
print(np.degrees(p[2]))
print((model(p) - obs).round(1))
np.save(WORK / "cam.npy", p)
f, hy, yaw, cx, cy, W, D = p[:7]
fw = np.array([np.sin(yaw), np.cos(yaw)])
rt = np.array([np.cos(yaw), -np.sin(yaw)])


def ray(u, v):
    return np.r_[fw + rt * (u - 836) / f, -(v - hy) / f]


def onplane(u, v, y):
    r = ray(u, v)
    t = (y - cy) / r[1]
    return cx + t * r[0], 1.7 + t * r[2]


def onground(u, v):
    r = ray(u, v)
    t = -1.7 / r[2]
    return cx + t * r[0], cy + t * r[1]


print(
    "front mullions",
    [round(onplane(470 + x / 5, 700, 0)[0], 2) for x in (120, 285, 455, 510, 565, 595, 740, 815)],
)
print(
    "front heights transom",
    [
        round(onplane(470 + x / 5, 590 + y / 5, 0)[1], 2)
        for x, y in ((370, 362), (700, 335), (530, 600), (515, 1020))
    ],
)
print(
    "back plane D",
    {
        k: np.round(onplane(*k, D), 2).tolist()
        for k in (
            (388, 375),
            (388, 775),
            (430, 360),
            (640, 278),
            (640, 785),
            (748, 240),
            (748, 560),
            (790, 555),
            (865, 420),
            (1490, 300),
            (1490, 820),
            (1672, 0),
            (783, 640),
            (895, 550),
            (895, 790),
        )
    },
)
print(
    "ground",
    {
        k: np.round(onground(*k), 2).tolist()
        for k in (
            (380, 793),
            (490, 797),
            (633, 819),
            (770, 823),
            (1000, 836),
            (1672, 868),
            (0, 800),
            (633, 812),
            (836, 941),
            (0, 941),
            (1672, 941),
        )
    },
)
