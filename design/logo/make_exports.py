"""Exporte les variantes du logo Koala depuis kit/masters (à lancer après make_kit.py).

Utilise export_variants.py du skill logo-design, puis corrige le jeu d'icônes web :
chemins relatifs (Koala s'ouvre aussi en fichier local ou dans un sous-dossier),
sizes="any" pour le favicon.ico qui contient 16, 32 et 48 px, et un koala clair
sur les onglets sombres. Copie enfin les icônes de l'application dans public/.
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

SKILL = Path(os.environ.get(
    "LOGO_SKILL_SCRIPTS",
    Path.home() / ".claude/plugins/cache/logo-design-skill/logo-design/1.4.5/skills/logo-design/scripts"))
KIT = Path(__file__).parent / "kit"
APP_PUBLIC = Path(__file__).resolve().parents[2] / "public"  # icônes servies par l'application
DARK_TAB = "<style>@media (prefers-color-scheme: dark){path{fill:#E3EFE7}}</style>"
GREEN, LEAF = "#2F5D50", "#E3EFE7"
TILE = ["--icon-bg", LEAF, "--icon-fg", GREEN, "--icon-scale", "0.78",
        "--favicon-source", str(KIT / "masters/koala-symbol-small.svg")]


def export(master, out_dir, *args):
    subprocess.run([sys.executable, str(SKILL / "export_variants.py"), str(KIT / "masters" / master),
                    "--out-dir", str(KIT / out_dir), "--title", "Koala", *args],
                   check=True, stdout=subprocess.DEVNULL)


def main():
    for folder in ("symbole", "web", "horizontal", "stacked", "wordmark"):
        shutil.rmtree(KIT / folder, ignore_errors=True)
    export("koala-symbol.svg", "symbole", "--mono", GREEN, *TILE, "--png", "64", "256", "1024")
    export("koala-symbol.svg", "web", *TILE, "--web-icons")
    for extra in (KIT / "web").glob("koala-symbol-*.svg"):  # doublons de symbole/
        extra.unlink()
    for name in ("horizontal", "stacked", "wordmark"):
        export(f"koala-{name}.svg", name, "--only", "black", "white", "mono", "--mono", GREEN, "--png", "1200")

    snippet = KIT / "web/head-snippet.html"
    text = snippet.read_text(encoding="utf-8")
    text = text.replace('href="/', 'href="./').replace('sizes="48x48"', 'sizes="any"')
    snippet.write_text(text, encoding="utf-8")
    manifest_path = KIT / "web/site.webmanifest"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for icon in manifest["icons"]:
        icon["src"] = "./" + icon["src"].lstrip("/")
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    # Sur un onglet sombre, l'Eucalyptus ne ressort pas : le koala passe en Feuille.
    favicon = KIT / "web/favicon.svg"
    text = favicon.read_text(encoding="utf-8")
    if DARK_TAB not in text:
        text = text.replace("</title>", "</title>" + DARK_TAB, 1)
    favicon.write_text(text, encoding="utf-8")

    for name in ("favicon.svg", "icon-192.png", "icon-512.png", "maskable-512.png"):
        shutil.copyfile(KIT / "web" / name, APP_PUBLIC / name)
    print("variantes écrites dans", KIT, "; icônes copiées dans", APP_PUBLIC)


if __name__ == "__main__":
    main()
