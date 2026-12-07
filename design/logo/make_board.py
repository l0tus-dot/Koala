"""Planche de présentation en français : génère la planche avec le script du
skill logo-design, traduit les libellés restés en anglais, puis exporte une
image par diapositive. Lancer depuis design/logo : python make_board.py
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

SKILL = Path(os.environ.get(
    "LOGO_SKILL_SCRIPTS",
    Path.home() / ".claude/plugins/cache/logo-design-skill/logo-design/1.4.5/skills/logo-design/scripts"))
KIT = Path(__file__).parent / "kit"

FR = {
    ">What we heard<": ">Ce que nous avons compris<",
    ">The brief<": ">Le brief<",
    ">Next steps<": ">Prochaines étapes<",
    ">Website<": ">Site<",
    ">App icon<": ">Icône d'application<",
    ">Browser tab<": ">Onglet du navigateur<",
    ">Laptop sticker<": ">Autocollant<",
    ">Event badge<": ">Badge<",
    ">Koala — Home<": ">Koala — Nouveau projet<",
    ">Speaker<": ">Enseignant·e<",
    ">Alex Morgan<": ">Section réseau<",
    "https://koala.com": "koala/index.html",
    " · in use<": " · en situation<",
    "In use": "En situation",
    "Final design": "Logo final",
    "lang='en'": "lang='fr'",
}


def main():
    html_path = KIT / "presentation.html"
    subprocess.run([sys.executable, str(SKILL / "presentation_board.py"),
                    str(KIT / "board-spec.json"), "-o", str(html_path)], check=True, cwd=KIT)
    doc = html_path.read_text(encoding="utf-8")
    for en, fr in FR.items():
        doc = doc.replace(en, fr)
    html_path.write_text(doc, encoding="utf-8")

    sys.path.insert(0, str(SKILL))
    import render_png  # noqa: E402  (script du skill)

    css = re.search(r"<style>(.*?)</style>", doc, re.S).group(1)
    solo = css + "body{background:#fff}.slide{margin:0;box-shadow:none;min-height:800px}"
    out_dir = KIT / "slides"
    out_dir.mkdir(exist_ok=True)
    for old in out_dir.glob("slide-*.png"):
        old.unlink()
    for i, sl in enumerate(re.findall(r'<section class="slide">.*?</section>', doc, re.S), 1):
        with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8") as fh:
            fh.write(f"<!doctype html><html lang='fr'><head><meta charset='utf-8'><style>{solo}</style>"
                     f"</head><body>{sl}</body></html>")
            tmp = fh.name
        try:
            render_png.screenshot_html(tmp, str(out_dir / f"slide-{i:02d}.png"), 1280, 800)
        finally:
            os.unlink(tmp)
    print("planche et diapositives écrites dans", KIT)


if __name__ == "__main__":
    main()
