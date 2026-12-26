"""Step 3 (Blender). Models the entrance and lobby, then exports the projection geometry
(`-- export`) or renders views (`-- view-1,view-2 1.0 48 .25`: ids, scale, samples, exposure)."""

from pathlib import Path

CLIENT = Path(__file__).resolve().parents[2]
FEATURE = CLIENT / "src/features/login-entrance"
PHOTO = str(Path(__file__).resolve().parent / "source/login-photograph.jpg")
WORK = Path(__file__).resolve().parent / "work"
WORK.mkdir(exist_ok=True)
import bpy, math, random, json, sys, os
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = str(WORK)
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
COL = S.collection
W2 = 2.34
D = 5.65
HT = 4.285
HF = 3.95
TR = 3.33
DL, DR = -1.18, 0.95
DM = (DL + DR) / 2


# ---------- materials ----------
def mat(name, col, rough=0.5, metal=0, emit=None, es=0, spec=0.5, build=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    b = n.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*col, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Specular IOR Level"].default_value = spec
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = es
    if build:
        build(m.node_tree, b)
    return m


def geo(t):
    return t.nodes.new("ShaderNodeNewGeometry").outputs["Position"]


def noise(t, scale, detail=6, rough=0.6, vec=None):
    n = t.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    t.links.new(vec or geo(t), n.inputs["Vector"])
    return n.outputs["Fac"] if "Fac" in n.outputs else n.outputs[0]


def rng(t, v, a, b, c, d):
    n = t.nodes.new("ShaderNodeMapRange")
    t.links.new(v, n.inputs["Value"])
    for k, x in zip(("From Min", "From Max", "To Min", "To Max"), (a, b, c, d)):
        n.inputs[k].default_value = x
    return n.outputs["Result"]


def mix(t, f, a, b):
    n = t.nodes.new("ShaderNodeMix")
    n.data_type = "RGBA"
    t.links.new(f, n.inputs["Factor"])
    for sock, v in ((n.inputs[6], a), (n.inputs[7], b)):
        if isinstance(v, tuple):
            sock.default_value = (*v, 1)
        else:
            t.links.new(v, sock)
    return n.outputs[2]


def bump(t, b, h, dist, strength=1):
    n = t.nodes.new("ShaderNodeBump")
    n.inputs["Distance"].default_value = dist
    n.inputs["Strength"].default_value = strength
    t.links.new(h, n.inputs["Height"])
    t.links.new(n.outputs["Normal"], b.inputs["Normal"])


def brick(t, w, h, mortar, c1, c2, cm, vec, offset=0.0):
    n = t.nodes.new("ShaderNodeTexBrick")
    n.offset = offset
    n.inputs["Scale"].default_value = 1
    n.inputs["Brick Width"].default_value = w
    n.inputs["Row Height"].default_value = h
    n.inputs["Mortar Size"].default_value = mortar
    n.inputs["Mortar Smooth"].default_value = 0.1
    for k, c in (("Color1", c1), ("Color2", c2), ("Mortar", cm)):
        n.inputs[k].default_value = (*c, 1)
    t.links.new(vec, n.inputs["Vector"])
    return n


def swz(t, o):  # xz plane coords for walls
    s = t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(geo(t), s.inputs[0])
    c = t.nodes.new("ShaderNodeCombineXYZ")
    t.links.new(s.outputs[o[0]], c.inputs[0])
    t.links.new(s.outputs[o[1]], c.inputs[1])
    return c.outputs[0]


def asphalt(t, b):
    big = noise(t, 0.35, 4)
    fine = noise(t, 85, 5, 0.75)
    mid = noise(t, 3, 5)
    w = rng(t, big, 0.42, 0.62, 0, 1)
    t.links.new(mix(t, mid, (0.060, 0.058, 0.058), (0.115, 0.108, 0.104)), b.inputs["Base Color"])
    t.links.new(rng(t, w, 0, 1, 0.10, 0.36), b.inputs["Roughness"])
    bump(t, b, fine, 0.009, 0.9)


def pave(t, b):
    br = brick(
        t, 0.9, 0.9, 0.006, (0.30, 0.275, 0.255), (0.26, 0.24, 0.225), (0.09, 0.082, 0.075), geo(t)
    )
    m = noise(t, 2.2, 6)
    t.links.new(
        mix(t, rng(t, m, 0.3, 0.7, 0, 0.35), br.outputs["Color"], (0.17, 0.155, 0.145)),
        b.inputs["Base Color"],
    )
    t.links.new(rng(t, m, 0.3, 0.7, 0.28, 0.6), b.inputs["Roughness"])
    bump(t, b, br.outputs["Fac"], -0.004, 0.6)


def beige(t, b):
    br = brick(
        t,
        2.4,
        2.1,
        0.008,
        (0.60, 0.59, 0.585),
        (0.58, 0.57, 0.565),
        (0.25, 0.23, 0.215),
        swz(t, (0, 2)),
    )
    m = noise(t, 1.1, 8)
    f = noise(t, 45, 3)
    t.links.new(
        mix(t, rng(t, m, 0.3, 0.7, 0, 0.25), br.outputs["Color"], (0.44, 0.42, 0.40)),
        b.inputs["Base Color"],
    )
    bump(t, b, f, 0.004, 0.35)


def blue(t, b):
    br = brick(
        t,
        1.32,
        2.12,
        0.010,
        (0.010, 0.135, 0.42),
        (0.011, 0.145, 0.45),
        (0.003, 0.02, 0.07),
        swz(t, (0, 2)),
    )
    t.links.new(br.outputs["Color"], b.inputs["Base Color"])


def stone(t, b):
    br = brick(
        t, 1.2, 1.2, 0.0035, (0.44, 0.41, 0.365), (0.41, 0.385, 0.345), (0.22, 0.20, 0.18), geo(t)
    )
    m = noise(t, 1.6, 9, 0.65)
    v = noise(t, 7, 8, 0.7)
    t.links.new(
        mix(t, rng(t, m, 0.35, 0.68, 0, 0.45), br.outputs["Color"], (0.31, 0.285, 0.25)),
        b.inputs["Base Color"],
    )
    t.links.new(rng(t, v, 0.3, 0.7, 0.10, 0.24), b.inputs["Roughness"])


def oak(t, b):
    s = t.nodes.new("ShaderNodeMapping")
    s.inputs["Scale"].default_value = (14, 14, 0.9)
    t.links.new(geo(t), s.inputs[0])
    m = noise(t, 2.5, 9, 0.65, s.outputs[0])
    t.links.new(
        mix(t, rng(t, m, 0.3, 0.7, 0, 1), (0.33, 0.19, 0.095), (0.17, 0.088, 0.04)),
        b.inputs["Base Color"],
    )


def foliage(dark, bright, scale=9):
    def build(t, b):
        m = noise(t, scale, 3)
        t.links.new(mix(t, rng(t, m, 0.3, 0.7, 0, 1), dark, bright), b.inputs["Base Color"])

    return build


leaf = foliage((0.10, 0.145, 0.050), (0.36, 0.44, 0.155))


def fin(t, b):
    """Dark coated metal, a little lighter towards the lit ground, never a flat black."""
    s = t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(geo(t), s.inputs[0])
    low = rng(t, s.outputs["Z"], 0, 7, 1, 0)
    t.links.new(mix(t, low, (0.042, 0.042, 0.046), (0.085, 0.072, 0.060)), b.inputs["Base Color"])
    fall = t.nodes.new("ShaderNodeMath")
    fall.operation = "POWER"
    t.links.new(low, fall.inputs[0])
    fall.inputs[1].default_value = 1.8
    warm = mix(t, fall.outputs[0], (0.016, 0.015, 0.017), (0.085, 0.050, 0.024))
    t.links.new(warm, b.inputs["Emission Color"])  # bounce from the uplit planting
    b.inputs["Emission Strength"].default_value = 1


def recess(t, b):
    """The wall behind the fins: dark panels, washed from the planting at their foot."""
    br = brick(
        t,
        0.68,
        2.12,
        0.012,
        (0.050, 0.047, 0.045),
        (0.043, 0.041, 0.040),
        (0.012,) * 3,
        swz(t, (0, 2)),
    )
    t.links.new(br.outputs["Color"], b.inputs["Base Color"])
    s = t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(geo(t), s.inputs[0])
    low = rng(t, s.outputs["Z"], 0.2, 7.5, 1, 0)
    fall = t.nodes.new("ShaderNodeMath")
    fall.operation = "POWER"
    t.links.new(low, fall.inputs[0])
    fall.inputs[1].default_value = 2.6
    t.links.new(
        mix(t, fall.outputs[0], (0.020, 0.019, 0.020), (0.36, 0.19, 0.065)),
        b.inputs["Emission Color"],
    )
    b.inputs["Emission Strength"].default_value = 1


M = dict(
    asphalt=mat("asphalt", (0.06,) * 3, spec=0.6, build=asphalt),
    pave=mat("pave", (0.3,) * 3, build=pave),
    beige=mat("beige", (0.5, 0.42, 0.36), 0.75, build=beige),
    blue=mat("blue", (0.03, 0.1, 0.3), 0.38, spec=0.3, build=blue),
    stone=mat("stone", (0.5,) * 3, build=stone),
    oak=mat("oak", (0.3, 0.18, 0.09), 0.45, build=oak),
    leaf=mat("leaf", (0.05, 0.12, 0.03), 0.55, build=leaf),
    black=mat("black", (0.0035, 0.004, 0.005), 0.36, 0, spec=0.4),
    fin=mat("fin", (0.03, 0.03, 0.03), 0.42, 0, spec=0.5, build=fin),
    recess=mat("recess", (0.05,) * 3, 0.5, build=recess),
    sunlit=mat("sunlit", (0.66, 0.54, 0.41), 0.75),
    hall=mat("hall", (0.007, 0.0065, 0.007), 0.5, 0, spec=0.25),
    finedge=mat("finedge", (0.72, 0.60, 0.43), 0.5, 0.1),
    snake=mat(
        "snake",
        (0.05, 0.1, 0.03),
        0.4,
        build=foliage((0.030, 0.060, 0.028), (0.13, 0.19, 0.075), 16),
    ),
    bronze=mat("bronze", (0.37, 0.335, 0.305), 0.45, 0.25),
    soffit=mat("soffit", (0.40, 0.36, 0.32), 0.7),
    ceil=mat("ceil", (0.78, 0.75, 0.70), 0.9),
    kw=mat("kw", (0.80, 0.77, 0.73), 0.5),
    kb=mat("kb", (0.020, 0.019, 0.019), 0.45),
    grass=mat("grass", (0.055, 0.10, 0.016), 0.9, build=leaf),
    dark=mat("dark", (0.020, 0.036, 0.031), 0.5),
    darkslat=mat("darkslat", (0.030, 0.052, 0.044), 0.42),
    panel=mat("panel", (0.006, 0.006, 0.007), 0.12),
    steel=mat("steel", (0.62, 0.60, 0.57), 0.22, 1),
    lamp=mat("lamp", (1, 1, 1), emit=(1, 0.72, 0.42), es=26),
    lampw=mat("lampw", (1, 1, 1), emit=(1, 0.86, 0.68), es=11),
    cove=mat("cove", (1, 1, 1), emit=(1, 0.78, 0.52), es=7),
    shade=mat("shade", (0.060, 0.058, 0.060), 0.5, 0.1),
    screen=mat("screen", (0, 0, 0), 0.3, emit=(0.86, 0.95, 0.90), es=0.3),
    pot=mat("pot", (0.05, 0.05, 0.05), 0.5),
    top=mat("top", (0.72, 0.69, 0.64), 0.25),
    soil=mat("soil", (0.03, 0.02, 0.012), 0.9),
)
# Floors are rendered matte: the live scene adds their reflections, which must follow the camera.
for name in ("asphalt", "pave", "stone"):
    shader = M[name].node_tree.nodes["Principled BSDF"]
    for link in list(shader.inputs["Roughness"].links):
        M[name].node_tree.links.remove(link)
    shader.inputs["Roughness"].default_value = 1
    shader.inputs["Specular IOR Level"].default_value = 0
ENTRANCE_CROP = (472, 600, 800, 824)  # photograph pixels: x0, y0, x1, y1
PROXY = []  # (object) exported as projection geometry


def mesh(name, V, F, m, proxy=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(V, [], F)
    me.update()
    o = bpy.data.objects.new(name, me)
    COL.objects.link(o)
    me.materials.append(M[m])
    if proxy:
        PROXY.append(o)
    return o


def box(x0, x1, y0, y1, z0, z1, m, proxy=True, bev=0):
    V = [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    F = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = mesh(m, V, F, m, proxy)
    if bev:
        b = o.modifiers.new("b", "BEVEL")
        b.width = bev
        b.segments = 2
    return o


def quad(a, b, c, d, m, proxy=True):
    return mesh(m, [a, b, c, d], [(0, 1, 2, 3)], m, proxy)


def light(x, y, z, w, size=0.05, col=(1, 0.72, 0.45), spot=None, rot=(0, 0, 0)):
    l = bpy.data.lights.new("l", "SPOT" if spot else "POINT")
    l.energy = w
    l.color = col
    l.shadow_soft_size = size
    if spot:
        l.spot_size = math.radians(spot)
        l.spot_blend = 0.8
    o = bpy.data.objects.new("l", l)
    o.location = (x, y, z)
    o.rotation_euler = rot
    COL.objects.link(o)
    return o


def area(x, y, z, sx, sy, w, col=(1, 0.85, 0.68), rot=(0, 0, 0)):
    l = bpy.data.lights.new("a", "AREA")
    l.shape = "RECTANGLE"
    l.size = sx
    l.size_y = sy
    l.energy = w
    l.color = col
    o = bpy.data.objects.new("a", l)
    o.location = (x, y, z)
    o.rotation_euler = rot
    COL.objects.link(o)
    o.visible_camera = False
    o.visible_glossy = False


# ---------- ground ----------
KY0, KY1 = -2.05, -1.75
quad((-60, -60, -0.0), (60, -60, -0.0), (60, KY0, -0.0), (-60, KY0, -0.0), "asphalt")
quad((-60, KY1, 0), (60, KY1, 0), (60, D + 1.2, 0), (-60, D + 1.2, 0), "pave")
x = -20
i = 0
while x < 24:
    box(x + 0.004, x + 0.546, KY0, KY1, -0.1, 0.11, "kb" if i % 2 else "kw", bev=0.012)
    x += 0.55
    i += 1


def hedge(x0, x1, y0, y1, h):
    box(x0, x1, y0, y1, 0, h - 0.05, "soil")
    V = []
    F = []
    n = int((x1 - x0) * 1500)
    for _ in range(n):
        s = random.random()
        px = random.uniform(x0, x1)
        if s < 0.45:
            p = Vector((px, random.uniform(y0, y1), h + random.gauss(0, 0.03)))
        else:
            p = Vector((px, y0 + random.gauss(0, 0.03), random.uniform(0.02, h)))
        leafq(V, F, p, random.uniform(0.03, 0.06))
    mesh("leaf", V, F, "leaf", False)


def leafq(V, F, p, s, up=0.4):
    n = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(up, 1))).normalized()
    a = n.orthogonal().normalized()
    a = Matrix.Rotation(random.uniform(0, 6.3), 3, n) @ a
    b = n.cross(a)
    k = len(V)
    V += [tuple(p - a * s), tuple(p + b * s * 0.42), tuple(p + a * s), tuple(p - b * s * 0.42)]
    F.append((k, k + 1, k + 2, k + 3))


def grass(x0, x1, y0, y1):
    quad((x0, y0, 0.02), (x1, y0, 0.02), (x1, y1, 0.02), (x0, y1, 0.02), "grass")
    V = []
    F = []
    for _ in range(int((x1 - x0) * (y1 - y0) * 900)):
        px, py = random.uniform(x0, x1), random.uniform(y0, y1)
        a = random.uniform(0, 6.3)
        h = random.uniform(0.03, 0.07)
        dx, dy = 0.008 * math.cos(a), 0.008 * math.sin(a)
        k = len(V)
        V += [
            (px - dx, py - dy, 0.02),
            (px + dx, py + dy, 0.02),
            (px + random.gauss(0, 0.02), py + random.gauss(0, 0.02), 0.02 + h),
        ]
        F.append((k, k + 1, k + 2))
    mesh("leaf", V, F, "leaf", False)


grass(4.3, 12, -0.9, 3.0)
hedge(5.0, 12, 1.3, 2.0, 0.5)
grass(-13, -3.4, 2.7, 5.5)
hedge(-13, -3.6, 4.6, 5.2, 0.45)
# The planting right of the first walk views, which the photograph shows running on.
grass(12, 24, -0.9, 3.0)
hedge(12, 24, 1.3, 2.0, 0.5)
# ---------- facade ----------
HH = 15.3


def wall(x0, x1, z0, z1, y, m):
    quad((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), m)


wall(-15.2, -12.8, 0, HH, D, "sunlit")
wall(-12.8, -2.8, 0, HH, D + 0.55, "recess")
for k in range(15):
    x = -12.55 + k * 0.68
    box(x, x + 0.10, D - 0.02, D + 0.55, 0, 9.7, "fin")
    box(x, x + 0.10, D - 0.055, D - 0.021, 0, 9.7, "finedge")
    box(x, x + 0.10, D - 0.12, D + 0.55, 9.72, HH, "fin")
    box(x, x + 0.10, D - 0.155, D - 0.121, 9.72, HH, "finedge")
wall(-2.8, 2.6, HF, HH, D, "blue")
box(-2.86, -2.8, D - 0.05, D + 0.6, HF, HH, "fin")
wall(-2.8, -W2, 0, HF, D, "fin")
wall(W2, 2.6, 0, HF, D, "beige")
wall(2.6, 5.27, 0, 6.46, D, "beige")
box(1.21, 5.27, D - 0.95, D + 0.2, 6.46, HH, "beige")
for x in (3.35, 4.15, 4.95):
    box(x, x + 0.13, D - 0.13, D, 0, 6.46, "beige")
HALL = D - 0.63  # the columns stand in this plane
quad(
    (5.27, D - 0.95, 6.46), (5.27, HALL, 6.46), (5.27, HALL, 9.25), (5.27, D - 0.95, 9.25), "beige"
)
quad((5.27, HALL, 0), (5.27, D, 0), (5.27, D, 6.46), (5.27, HALL, 6.46), "hall")
wall(5.27, 20, 0, 9.3, HALL, "hall")
wall(5.27, 20, 9.25, HH, D - 0.95, "beige")
quad((5.27, D - 0.95, 9.25), (20, D - 0.95, 9.25), (20, HALL, 9.3), (5.27, HALL, 9.3), "hall")
for x in (3.0, 3.8, 4.6, 5.15):
    light(x, D - 0.17, 0.10, 200, 0.09, (1, 0.46, 0.05), spot=66, rot=(math.radians(173), 0, 0))
for x in (-14.6, -13.9, -13.2):
    light(x, D - 0.3, 0.12, 200, 0.09, (1, 0.46, 0.05), spot=66, rot=(math.radians(173), 0, 0))
# Uplights in the planting pick the edges and sides of the fins out of the dark.
for k in range(5):
    light(
        -11.9 + k * 2.04,
        D - 0.55,
        0.25,
        260,
        0.12,
        (1, 0.50, 0.17),
        spot=95,
        rot=(math.radians(171), 0, 0),
    )
# ---------- entrance vestibule ----------
box(-W2 - 0.03, W2 + 0.03, -0.04, D, HF + 0.03, HT, "bronze", bev=0.012)
side = W2 + 0.032  # the canopy return is in shade in the photograph
quad(
    (side, -0.035, HF + 0.035),
    (side, D, HF + 0.035),
    (side, D, HT - 0.005),
    (side, -0.035, HT - 0.005),
    "shade",
)
quad((-W2, 0, HF), (-W2, D, HF), (W2, D, HF), (W2, 0, HF), "soffit")
quad((-W2, 0.0, 0.004), (W2, 0.0, 0.004), (W2, D, 0.004), (-W2, D, 0.004), "stone")
f = 0.035
GL = []
for x in (-W2, DL, DR, W2):
    box(x - f, x + f, -0.05, 0.07, 0, HF, "black", bev=0.004)


def rails(x0, x1, z, t=0.03):
    box(x0 + f, x1 - f, -0.045, 0.065, z - t, z + t, "black")


for a, b in ((-W2, DL), (DL, DR), (DR, W2)):
    rails(a, b, TR)
    rails(a, b, HF - 0.03)
for a, b in ((-W2, DL), (DR, W2)):
    rails(a, b, 0.07, 0.07)
    GL.append(("x", a + f, b - f, 0.01, 0.14, TR - 0.03))
for a, b in ((-W2, DL), (DL, DM), (DM, DR), (DR, W2)):
    GL.append(("x", a + f * (a != DM), b - f * (b != DM), 0.01, TR + 0.03, HF - 0.06))
SY = (0, 1.08, 2.22, 3.72, D)
for sx in (-1, 1):
    X = sx * W2
    for y in SY[1:]:
        box(X - 0.06, X + 0.06, y - f, y + f, 0, HF, "black", bev=0.004)
    for a, b in zip(SY, SY[1:]):
        for z, t in ((TR, 0.03), (HF - 0.03, 0.03), (0.07, 0.07)):
            box(X - 0.055, X + 0.055, a + f, b - f, z - t, z + t, "black")
        GL.append(("y", a + f, b - f, X, 0.14, TR - 0.03))
        GL.append(("y", a + f, b - f, X, TR + 0.03, HF - 0.06))
    box(X - 0.025, X + 0.025, 2.95, 2.99, 0.14, TR - 0.03, "black")
    for y in (2.86, 3.08):
        box(X + sx * 0.07, X + sx * 0.10, y - 0.015, y + 0.015, 0.9, 2.3, "steel")
for x in (-1.35, 0, 1.35):
    for y in (0.9, 2.3, 3.7):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=20, radius=0.085, depth=0.012, location=(x, y, HF - 0.004)
        )
        o = bpy.context.object
        o.data.materials.append(M["lamp"])
        PROXY.append(o)
        light(x, y, HF - 0.08, 85, 0.07, spot=125)
# ---------- display wall, just inside the doors ----------
LX = W2 - 0.07
LY = 4.95
box(-LX, LX, LY, D - 0.05, 0, HF, "dark")
SW = 2.08
SZ0, SZ1 = 0.555, 2.865  # display housing half-width and heights
x = -LX + 0.02
while x < LX - 0.06:
    if -SW - 0.12 < x < SW + 0.05:
        box(x, x + 0.06, LY - 0.05, LY, 0, SZ0 - 0.16, "darkslat")
    else:
        box(x, x + 0.06, LY - 0.05, LY, 0, HF, "darkslat")
    x += 0.12
box(-SW - 0.05, SW + 0.05, LY - 0.10, LY, SZ0 - 0.05, SZ1 + 0.05, "panel", bev=0.01)
DY = LY - 0.105
quad((-2.0, DY, 0.585), (2.0, DY, 0.585), (2.0, DY, 2.835), (-2.0, DY, 2.835), "screen")
box(-SW - 0.05, SW + 0.05, LY - 0.08, LY - 0.03, SZ1 + 0.08, SZ1 + 0.105, "cove")
box(-SW - 0.05, SW + 0.05, LY - 0.08, LY - 0.03, SZ0 - 0.105, SZ0 - 0.08, "cove")
# The company sign above the display is drawn by the live scene, and most of the display's light
# too, because the page on it can be light or dark.
area(0, LY - 0.45, HF - 0.05, 4.2, 0.1, 40)
area(0, DY - 0.06, 1.7, 4.0, 2.2, 8, (0.86, 0.96, 0.91), rot=(math.radians(-90), 0, 0))
box(1.3, 5.2, D - 0.9, D - 0.86, 6.44, 6.455, "cove")
# ---------- lobby furniture, clear of the walk and of the view to the display ----------
box(1.80, 2.18, 2.56, 4.04, 0, 0.09, "black")
box(1.74, 2.20, 2.50, 4.10, 0.09, 0.98, "oak", bev=0.006)
box(1.70, 2.22, 2.46, 4.14, 0.98, 1.02, "top", bev=0.006)
PX, PY = -1.88, 2.9
ring = [(math.cos(k * math.pi / 12), math.sin(k * math.pi / 12)) for k in range(24)]
V = [
    (PX + c * q, PY + d * q, z)
    for q, z in ((0.15, 0), (0.205, 0.46), (0.18, 0.43))
    for c, d in ring
]
F = [
    (j * 24 + k, j * 24 + (k + 1) % 24, j * 24 + 24 + (k + 1) % 24, j * 24 + 24 + k)
    for j in (0, 1)
    for k in range(24)
]
mesh("pot", V, F + [tuple(range(48, 72))], "pot")
plant = random.Random(11)
V, F = [], []
for k in range(17):
    turn = k * 2.4
    out = 0.03 + 0.10 * (k / 17) ** 0.5
    lean = 0.05 + 0.22 * k / 17
    tall = 1.08 - 0.42 * k / 17 + plant.uniform(-0.08, 0.08)
    face = turn + plant.uniform(-0.7, 0.7)
    for j in range(6):
        u = j / 5
        width = 0.040 * (0.75 + u) * (1 - u**5) + 0.002
        cx = PX + math.cos(turn) * (out + lean * u * u * tall)
        cy = PY + math.sin(turn) * (out + lean * u * u * tall)
        dx, dy = -math.sin(face + 0.5 * u) * width, math.cos(face + 0.5 * u) * width
        V += [(cx - dx, cy - dy, 0.42 + tall * u), (cx + dx, cy + dy, 0.42 + tall * u)]
        if j:
            n = len(V)
            F.append((n - 4, n - 3, n - 1, n - 2))
mesh("snake", V, F, "snake")
sl = bpy.data.lights.new("sun", "SUN")
sl.energy = 2.6
sl.color = (1, 0.73, 0.50)
sl.angle = math.radians(35)
so = bpy.data.objects.new("sun", sl)
COL.objects.link(so)
dv = Vector(
    (math.sin(math.radians(-138)), math.cos(math.radians(-138)), math.tan(math.radians(13)))
)
so.rotation_euler = dv.to_track_quat("Z", "Y").to_euler()
so.visible_glossy = False
# ---------- world ----------
w = bpy.data.worlds.new("w")
S.world = w
w.use_nodes = True
t = w.node_tree
e = t.nodes.new("ShaderNodeTexEnvironment")
e.image = bpy.data.images.load(OUT + "/env.hdr")
bg = t.nodes["Background"]
t.links.new(e.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = 2.3
# ---------- export ----------
if "export" in argv:
    dg = bpy.context.evaluated_depsgraph_get()
    tri = []
    for o in PROXY:
        me = o.data
        mw = o.matrix_world
        vs = [mw @ v.co for v in me.vertices]
        for p in me.polygons:
            for k in range(1, len(p.vertices) - 1):
                for i in (0, k, k + 1):
                    v = vs[p.vertices[i]]
                    tri.append((v.x, v.z, -v.y))
    a = np.array(tri, np.float32)
    np.save(OUT + "/solid.npy", a)
    json.dump(GL, open(OUT + "/glass.json", "w"))
    print("TRIS", len(a) // 3)
    sys.exit()
# ---------- render ----------
ST = {v["id"]: v for v in json.load(open(FEATURE / "views.json"))["views"]}
names = argv[0].split(",")
scale = float(argv[1])
spp = int(argv[2])
S.render.engine = "CYCLES"
c = S.cycles
c.device = "CPU"
c.samples = spp
c.use_adaptive_sampling = True
c.adaptive_threshold = 0.03
c.use_denoising = True
c.denoiser = "OPENIMAGEDENOISE"
c.max_bounces = 7
c.diffuse_bounces = 4
c.glossy_bounces = 4
c.sample_clamp_indirect = 6
c.blur_glossy = 0.6
c.caustics_reflective = False
c.caustics_refractive = False
S.render.threads_mode = "FIXED"
S.render.threads = 3
S.view_settings.view_transform = "AgX"
S.view_settings.look = "AgX - Punchy"
S.view_settings.exposure = float(argv[3]) if len(argv) > 3 else 0.35
cd = bpy.data.cameras.new("c")
co = bpy.data.objects.new("c", cd)
COL.objects.link(co)
S.camera = co
cd.clip_start = 0.05
cd.clip_end = 400
for nme in names:
    s = ST[nme]
    r = S.render
    r.resolution_x, r.resolution_y = s["w"], s["h"]
    r.resolution_percentage = int(scale * 100)
    whole = "whole" in argv  # the photograph's full frame, to compare materials with it
    r.use_border = r.use_crop_to_border = nme == "photo" and not whole
    if (
        nme == "photo" and not whole
    ):  # only the entrance is needed, at three times the photograph's size
        r.resolution_percentage = int(scale * 300)
        x0, y0, x1, y1 = ENTRANCE_CROP
        r.border_min_x, r.border_max_x = x0 / s["w"], x1 / s["w"]
        r.border_min_y, r.border_max_y = 1 - y1 / s["h"], 1 - y0 / s["h"]
    cd.sensor_fit = "HORIZONTAL"
    cd.sensor_width = 36
    cd.lens = 36 * s["f"] / s["w"]
    cd.shift_x = (s["w"] / 2 - s["px"]) / s["w"]
    cd.shift_y = (s["py"] - s["h"] / 2) / s["w"]
    co.location = (s["x"], s["y"], 1.7)
    co.rotation_euler = (math.radians(90), 0, -s["yaw"])
    r.image_settings.file_format = "PNG"
    r.filepath = OUT + f"/{nme}{'-whole' if whole else ''}{'-draft' if scale < 1 else ''}.png"
    bpy.ops.render.render(write_still=True)
