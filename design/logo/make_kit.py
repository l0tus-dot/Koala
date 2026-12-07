"""Construit les masters du logo Koala (piste A, « Koala endormi »).

Tout est en formes pleines : pas de texte vivant, pas de traits, de vrais trous
(règle nonzero, trous tracés dans le sens inverse). Lancer : python make_kit.py
"""
import math
from pathlib import Path

ROOT = Path(__file__).parent
OUT = ROOT / "kit" / "masters"
OUT.mkdir(parents=True, exist_ok=True)

EUCALYPTUS = "#2F5D50"  # couleur principale
TITLE = "Koala"


def f(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


class Pen:
    """Écrit des chemins SVG avec une mise à l'échelle et un décalage uniformes."""

    def __init__(self, s=1.0, dx=0.0, dy=0.0):
        self.s, self.dx, self.dy = s, dx, dy

    def P(self, x, y):
        return f"{f(x * self.s + self.dx)} {f(y * self.s + self.dy)}"

    def R(self, r):
        return f(r * self.s)

    def ellipse(self, cx, cy, rx, ry, hole=False):
        sw = 0 if hole else 1
        return (f"M{self.P(cx - rx, cy)}A{self.R(rx)} {self.R(ry)} 0 1 {sw} {self.P(cx + rx, cy)}"
                f"A{self.R(rx)} {self.R(ry)} 0 1 {sw} {self.P(cx - rx, cy)}Z")

    def circle(self, cx, cy, r, hole=False):
        return self.ellipse(cx, cy, r, r, hole)

    def poly(self, pts, hole=False):
        pts = list(reversed(pts)) if hole else pts
        return "M" + "L".join(self.P(x, y) for x, y in pts) + "Z"

    def rrect(self, x, y, w, h, rt, rb=None):
        """Rectangle arrondi (rayon haut rt, rayon bas rb), sens horaire."""
        rb = rt if rb is None else rb
        return (f"M{self.P(x + rt, y)}L{self.P(x + w - rt, y)}"
             f"A{self.R(rt)} {self.R(rt)} 0 0 1 {self.P(x + w, y + rt)}"
             f"L{self.P(x + w, y + h - rb)}A{self.R(rb)} {self.R(rb)} 0 0 1 {self.P(x + w - rb, y + h)}"
             f"L{self.P(x + rb, y + h)}A{self.R(rb)} {self.R(rb)} 0 0 1 {self.P(x, y + h - rb)}"
             f"L{self.P(x, y + rt)}A{self.R(rt)} {self.R(rt)} 0 0 1 {self.P(x + rt, y)}Z")

    def arc_band(self, cx, cy, r, w, a0, a1):
        """Arc épais à bouts ronds (paupière fermée)."""
        def pt(rad, deg):
            a = math.radians(deg)
            return cx + rad * math.cos(a), cy + rad * math.sin(a)
        ro, ri, c = r + w / 2, r - w / 2, w / 2
        large = 1 if (a1 - a0) % 360 > 180 else 0
        p0o, p1o, p1i, p0i = pt(ro, a0), pt(ro, a1), pt(ri, a1), pt(ri, a0)
        return (f"M{self.P(*p0o)}A{self.R(ro)} {self.R(ro)} 0 {large} 1 {self.P(*p1o)}"
                f"A{self.R(c)} {self.R(c)} 0 0 1 {self.P(*p1i)}"
                f"A{self.R(ri)} {self.R(ri)} 0 {large} 0 {self.P(*p0i)}"
                f"A{self.R(c)} {self.R(c)} 0 0 1 {self.P(*p0o)}Z")


# ---------------------------------------------------------------- géométrie
# Unités « dessin » ; tout est ensuite ajusté au canevas 256.
HEAD = (128, 140, 82, 78)          # ellipse de la tête (cx, cy, rx, ry)
FACE = (128, 146, 63, 58)          # visage clair (trou) : anneau ~19 sur les côtés
FACE_SMALL = (128, 148, 58, 54)    # anneau plus épais pour 16-32 px
EAR_R = 38
EARS = [(36, 96), (220, 96)]       # oreilles basses et latérales (pas « souris »)
EAR_HOLE_R = 19
EAR_HOLE_OFF = (-8, -4)            # trou d'oreille décalé vers l'extérieur
EYES = [(98, 121), (158, 121)]
EYE_R, EYE_W = 11, 10
NOSE = (104, 138, 48, 54, 14, 24)  # x, y, w, h, rayon haut, rayon bas


def ellipse_gap(cx, cy, r, ell):
    """Distance minimale (échantillonnée) entre un cercle et le bord d'une ellipse."""
    ex, ey, rx, ry = ell
    best = 1e9
    for i in range(3600):
        t = 2 * math.pi * i / 3600
        x, y = ex + rx * math.cos(t), ey + ry * math.sin(t)
        best = min(best, math.hypot(x - cx, y - cy) - r)
    return best


def eye_spec(small):
    """(cx, cy, rayon, épaisseur, angle début, angle fin) de chaque paupière."""
    if small:
        return [(ex - 4 if ex < 128 else ex + 4, ey - 2, 10, 14, 20, 160) for ex, ey in EYES]
    return [(ex, ey, EYE_R, EYE_W, 25, 155) for ex, ey in EYES]


def nose_spec(small):
    x, y, w, h, rt, rb = NOSE
    return (x - 4, y - 2, w + 8, h + 6, rt + 2, rb + 4) if small else NOSE


def eye_nose_gap(small):
    """Écart minimal entre les paupières et le nez (haut du nez, rayon rt)."""
    x, y, w, h, rt, _ = nose_spec(small)
    best = 1e9
    for cx, cy, r, w_eye, a0, a1 in eye_spec(small):
        for i in range(201):
            a = math.radians(a0 + (a1 - a0) * i / 200)
            px, py = cx + r * math.cos(a), cy + r * math.sin(a)
            # distance au rectangle arrondi (rayon rt partout : seul le haut compte ici)
            qx = max(abs(px - (x + w / 2)) - (w / 2 - rt), 0)
            qy = max(abs(py - (y + h / 2)) - (h / 2 - rt), 0)
            best = min(best, math.hypot(qx, qy) - rt - w_eye / 2)
    return best


def outside(x, y, ell):
    ex, ey, rx, ry = ell
    return ((x - ex) / rx) ** 2 + ((y - ey) / ry) ** 2 > 1


def check_geometry(small=False):
    face = FACE_SMALL if small else FACE
    for (x, y) in EARS:
        # L'oreille ne doit pas entrer dans le visage clair (sinon le trou se remplit).
        assert outside(x, y, face) and ellipse_gap(x, y, EAR_R, face) > 3, "oreille trop près du visage"
        hx, hy = x + (EAR_HOLE_OFF[0] if x < 128 else -EAR_HOLE_OFF[0]), y + EAR_HOLE_OFF[1]
        # Le trou d'oreille doit rester hors de la tête (sinon il se remplit).
        assert outside(hx, hy, HEAD) and ellipse_gap(hx, hy, EAR_HOLE_R, HEAD) > 2, "trou d'oreille dans la tête"
    # Les paupières ne doivent pas frôler le nez (sinon elles se collent en petite taille).
    assert eye_nose_gap(small) > 5, f"yeux trop près du nez ({eye_nose_gap(small):.1f})"


def symbol_paths(pen, small=False):
    face = FACE_SMALL if small else FACE
    d = pen.ellipse(*HEAD)
    for (x, y) in EARS:
        d += pen.circle(x, y, EAR_R)
        sx = EAR_HOLE_OFF[0] if x < 128 else -EAR_HOLE_OFF[0]
        d += pen.circle(x + sx, y + EAR_HOLE_OFF[1], EAR_HOLE_R, hole=True)
    d += pen.ellipse(*face, hole=True)
    # Traits du visage, posés dans le trou (formes séparées : check_geometry vérifie l'écart)
    d += pen.rrect(*nose_spec(small))
    for eye in eye_spec(small):
        d += pen.arc_band(*eye)
    return d


SYMBOL_BBOX = (-2, 58, 258, 218)  # x0, y0, x1, y1 en unités dessin (oreilles -2..258 en x, haut 58, menton 218)


def fit_symbol(size=256, margin=10, optical=-4):
    x0, y0, x1, y1 = SYMBOL_BBOX
    s = (size - 2 * margin) / max(x1 - x0, y1 - y0)
    dx = margin - x0 * s + ((size - 2 * margin) - (x1 - x0) * s) / 2
    dy = margin - y0 * s + ((size - 2 * margin) - (y1 - y0) * s) / 2 + optical
    return s, dx, dy


# ------------------------------------------------------------ mot « koala »
# Lettres construites : chasse 26, hauteur d'x 100 (y 100..200), ascendante 60.
W = 26
SB = 14  # approche entre lettres


def word_shapes(pen):
    d = ""
    # k
    d += pen.poly([(0, 60), (W, 60), (W, 200), (0, 200)])
    d += pen.poly([(66, 100), (66 + W * math.sqrt(2), 100), (W, 100 + 66 + W * math.sqrt(2) - W), (W, 140)])
    d += pen.poly([(34, 150), (52.4, 131.6), (120.8, 200), (84, 200)])
    x = 120.8 + SB - 10  # le k est ouvert en haut : on le rapproche

    def bowl(x0):
        r, cy = 51, 150
        cx = x0 + r
        return pen.circle(cx, cy, r) + pen.circle(cx, cy, r - W, hole=True), cx

    # o
    o, cx = bowl(x)
    d += o
    x = cx + 51 + SB
    def letter_a(x0):
        b, cx = bowl(x0)
        # fût droit, aligné sur le dépassement du bol (99..201) : pas d'encoche
        stem = pen.poly([(cx + 51 - W, 99), (cx + 51, 99), (cx + 51, 201), (cx + 51 - W, 201)])
        return b + stem, cx + 51

    # a
    a1, right = letter_a(x)
    d += a1
    x = right + SB + 4
    # l
    d += pen.poly([(x, 60), (x + W, 60), (x + W, 200), (x, 200)])
    x += W + SB + 4
    # a
    a2, right = letter_a(x)
    d += a2
    return d, right  # largeur utile


def svg(d, vb, fill=EUCALYPTUS, title=TITLE):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img">'
            f'<title>{title}</title><path fill="{fill}" d="{d}"/></svg>\n')


def build():
    check_geometry()
    check_geometry(small=True)

    s, dx, dy = fit_symbol()
    (OUT / "koala-symbol.svg").write_text(svg(symbol_paths(Pen(s, dx, dy)), "0 0 256 256"), "utf-8")
    (OUT / "koala-symbol-small.svg").write_text(
        svg(symbol_paths(Pen(s, dx, dy), small=True), "0 0 256 256"), "utf-8")

    # Mot seul : ascendante 60, bols 99..201 → 142 unités
    _, wword = word_shapes(Pen())
    (OUT / "koala-wordmark.svg").write_text(
        svg(word_shapes(Pen(1, 0, -59))[0], f"0 0 {f(wword)} 142"), "utf-8")

    # Horizontal : symbole 256 + espace (= largeur d'une oreille) + mot.
    # Hauteur d'ascendante du mot = 52 % du symbole, mot centré optiquement sur la tête.
    ws = 0.95
    gap = 40
    sym = symbol_paths(Pen(s, dx, dy))
    word_x = 256 + gap
    word_top = 128 - (140 * ws) / 2 + 8  # léger abaissement : la ligne de base suit le menton
    word, _ = word_shapes(Pen(ws, word_x, word_top - 60 * ws))
    width = word_x + wword * ws + 10
    (OUT / "koala-horizontal.svg").write_text(svg(sym + word, f"0 0 {f(width)} 256"), "utf-8")

    # Empilé : symbole au-dessus, mot centré dessous, recadré sur le dessin
    # avec la même marge en haut et en bas.
    ws2 = 0.5
    margin = 12
    wpx = wword * ws2
    total_w = max(256, wpx + 20)
    sx = (total_w - 256) / 2
    sym_top = SYMBOL_BBOX[1] * s + dy
    sym_bottom = SYMBOL_BBOX[3] * s + dy
    word_top = sym_bottom + 22
    sym2 = symbol_paths(Pen(s, dx + sx, dy - sym_top + margin))
    word2, _ = word_shapes(Pen(ws2, (total_w - wpx) / 2, word_top - sym_top + margin - 60 * ws2))
    height = (word_top - sym_top) + 141 * ws2 + 2 * margin
    (OUT / "koala-stacked.svg").write_text(
        svg(sym2 + word2, f"0 0 {f(total_w)} {f(height)}"), "utf-8")
    print("masters écrits dans", OUT)


if __name__ == "__main__":
    build()
