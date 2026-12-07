"""Génère les trois concepts de logo Koala (noir sur blanc, viewBox 256)."""
import math
from pathlib import Path

OUT = Path(__file__).parent / "concepts"
OUT.mkdir(exist_ok=True)


def f(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def pt(cx, cy, r, deg):
    a = math.radians(deg)
    return cx + r * math.cos(a), cy + r * math.sin(a)


def circle(cx, cy, r, sweep=1):
    """Cercle en deux arcs ; sweep inverse le sens (pour les trous)."""
    return (f"M{f(cx - r)} {f(cy)}A{f(r)} {f(r)} 0 1 {sweep} {f(cx + r)} {f(cy)}"
            f"A{f(r)} {f(r)} 0 1 {sweep} {f(cx - r)} {f(cy)}Z")


def arc_band(cx, cy, r, w, a0, a1):
    """Arc épais à bouts ronds (contour plein), de a0 à a1 degrés (sens horaire écran)."""
    ro, ri, c = r + w / 2, r - w / 2, w / 2
    p0o, p1o = pt(cx, cy, ro, a0), pt(cx, cy, ro, a1)
    p1i, p0i = pt(cx, cy, ri, a1), pt(cx, cy, ri, a0)
    large = 1 if (a1 - a0) % 360 > 180 else 0
    return (f"M{f(p0o[0])} {f(p0o[1])}A{f(ro)} {f(ro)} 0 {large} 1 {f(p1o[0])} {f(p1o[1])}"
            f"A{f(c)} {f(c)} 0 0 1 {f(p1i[0])} {f(p1i[1])}"
            f"A{f(ri)} {f(ri)} 0 {large} 0 {f(p0i[0])} {f(p0i[1])}"
            f"A{f(c)} {f(c)} 0 0 1 {f(p0o[0])} {f(p0o[1])}Z")


def rrect(x, y, w, h, r):
    return (f"M{f(x + r)} {f(y)}H{f(x + w - r)}A{f(r)} {f(r)} 0 0 1 {f(x + w)} {f(y + r)}"
            f"V{f(y + h - r)}A{f(r)} {f(r)} 0 0 1 {f(x + w - r)} {f(y + h)}"
            f"H{f(x + r)}A{f(r)} {f(r)} 0 0 1 {f(x)} {f(y + h - r)}"
            f"V{f(y + r)}A{f(r)} {f(r)} 0 0 1 {f(x + r)} {f(y)}Z")


def svg(paths, vb="0 0 256 256", rule="evenodd"):
    body = "".join(f'<path fill="#000" fill-rule="{rule}" d="{d}"/>' for d in paths)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}">{body}</svg>\n'


def wordmark_lockup(symbol_svg, name):
    """Lockup d'exploration : symbole + nom (texte vivant, à vectoriser au kit)."""
    inner = symbol_svg.split(">", 1)[1].rsplit("</svg>", 1)[0]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 256">{inner}'
            f'<text x="292" y="172" font-family="Nunito, Segoe UI, sans-serif" font-size="128" '
            f'font-weight="800" letter-spacing="-2" fill="#000">{name}</text></svg>\n')


# ---- A : Koala endormi (oreilles latérales, yeux fermés, gros nez = prise) --
def ellipse(cx, cy, rx, ry, sweep=1):
    return (f"M{f(cx - rx)} {f(cy)}A{f(rx)} {f(ry)} 0 1 {sweep} {f(cx + rx)} {f(cy)}"
            f"A{f(rx)} {f(ry)} 0 1 {sweep} {f(cx - rx)} {f(cy)}Z")

sil = circle(50, 96, 42) + circle(206, 96, 42) + ellipse(128, 150, 80, 78)
holes = circle(46, 92, 21, sweep=0) + circle(210, 92, 21, sweep=0)
holes += ellipse(128, 152, 61, 58, sweep=0)          # visage clair : le koala en trait
eyes = arc_band(96, 124, 12, 10, 25, 155) + arc_band(160, 124, 12, 10, 25, 155)
nx, ny, nw, nh = 104, 142, 48, 56
nose = rrect(nx, ny, nw, nh, 20) + eyes
notch = rrect(121, ny + nh - 10, 14, 14, 3)  # languette de la prise RJ45
a_symbol = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><g transform="translate(0 -14)">'
            f'<path fill="#000" d="{sil}"/><path fill="#fff" d="{holes}"/>'
            f'<path fill="#000" d="{nose}"/></g></svg>\n')

# ---- B : Le prompt qui dort (chevron + z qui s'envolent) ----------------
def stroke_svg(polys, extra=""):
    body = "".join(
        f'<polyline fill="none" stroke="#000" stroke-width="{w}" stroke-linecap="round" '
        f'stroke-linejoin="round" points="{" ".join(f"{f(x)},{f(y)}" for x, y in pts)}"/>'
        for pts, w in polys)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">{body}{extra}</svg>\n'

b_symbol = stroke_svg([
    ([(30, 100), (80, 140), (30, 180)], 26),                     # >
    ([(122, 152), (172, 152), (122, 202), (172, 202)], 22),     # z
    ([(196, 70), (228, 70), (196, 102), (228, 102)], 15),         # petit z
])

# ---- C : K aux oreilles de koala (polygones, plus de traits) -------------
c_symbol = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><g transform="translate(-12 0)">'
    f'<path fill="#000" d="M61 96H103V226H61Z'
    f'M162.7 75.7L186.7 110.1L102 169L78 135Z'
    f'M130 136L220 226H160.6L103 168.4Z'
    f'{circle(82, 70, 36)}{circle(196, 78, 36)}'
    f'{circle(76, 64, 14, sweep=0)}{circle(202, 72, 14, sweep=0)}"/>'
    '</g></svg>\n')

for key, s in (("a", a_symbol), ("b", b_symbol), ("c", c_symbol)):
    (OUT / f"concept-{key}-symbol.svg").write_text(s, encoding="utf-8")
    (OUT / f"concept-{key}-lockup.svg").write_text(wordmark_lockup(s, "koala"), encoding="utf-8")
print("ok")
