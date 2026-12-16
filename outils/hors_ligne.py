"""Fabrique la version de secours hors ligne : un seul fichier HTML (scripts, styles, textes,
données et photo inclus) qui marche ouvert par double-clic, sans internet ni serveur.

Usage : python -I outils/hors_ligne.py
Résultat : hors-ligne/ocean-en-mouvement-hors-ligne.html (à copier sur une clé USB).

Comment : les modules de js/ sont mis bout à bout, chacun dans sa propre fonction (les
« import » et « export » deviennent des variables) ; les fichiers que l'application va chercher
(textes, données, moteur du bac) sont rangés dans le fichier et servis par un « fetch » maison.
"""
import base64
import json
import os
import re

RACINE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
SORTIE = os.path.join(RACINE, "hors-ligne", "ocean-en-mouvement-hors-ligne.html")
EN_LIGNE = "https://qwetsh.github.io/ocean-en-mouvement/"

# ordre : chaque module après ceux qu'il importe
MODULES = ["ui", "textes", "carte", "scene-bac", "scene-brest", "scene-oceans", "scene-cyclone", "scene-florence", "mot-latitude", "app"]
FICHIERS = ["contenu/textes.txt", "donnees/valeurs.json", "donnees/terres.json", "donnees/florence.json",
            "donnees/sst_m01.bin", "donnees/sst_m02.bin", "donnees/sst_m08.bin", "donnees/sst_m09.bin",
            "js/bac-moteur.js", "js/bac-worker.js"]


def lire(chemin, binaire=False):
    with open(os.path.join(RACINE, chemin), "rb" if binaire else "r", **({} if binaire else {"encoding": "utf-8"})) as f:
        return f.read()


def module(nom):
    code = lire("js/" + nom + ".js")
    noms = []

    def imp(m):
        liste = ", ".join(x.strip().replace(" as ", ": ") for x in m.group(1).split(","))
        return "const { " + liste + " } = __M['" + m.group(2) + "'];"
    code = re.sub(r"import\s*\{([^}]*)\}\s*from\s*'\./([\w-]+)\.js[^']*';", imp, code)
    if re.search(r"^\s*import\s", code, re.M):
        raise SystemExit("import non pris en charge dans " + nom)

    def exp(m):
        noms.append(m.group(2))
        return m.group(1) + " " + m.group(2)
    code = re.sub(r"\bexport\s+(function|const|let|class)\s+([\w$]+)", exp, code)
    if re.search(r"\bexport\b", code):
        raise SystemExit("export non pris en charge dans " + nom)
    return "__M['" + nom + "'] = (function () {\n" + code + "\nreturn { " + ", ".join(noms) + " };\n})();\n"


def main():
    fichiers = {}
    for f in FICHIERS:
        if f.endswith(".bin"):
            fichiers[f] = {"b64": base64.b64encode(lire(f, True)).decode("ascii")}
        else:
            fichiers[f] = {"t": lire(f)}
    photo = "data:image/jpeg;base64," + base64.b64encode(lire("images/florence-iss.jpg", True)).decode("ascii")
    icone = "data:image/svg+xml;base64," + base64.b64encode(lire("images/icone.svg", True)).decode("ascii")

    js = "'use strict';\nconst __M = {};\n"
    js += """// fichiers rangés dans la page, servis à la place du réseau
(function () {
  const F = """ + json.dumps(fichiers, ensure_ascii=False) + """;
  const vrai = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (u) {
    const k = String(u).split('?')[0];
    const f = F[k];
    if (f) {
      let corps = f.t;
      if (f.b64) { const s = atob(f.b64); corps = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) corps[i] = s.charCodeAt(i); }
      return Promise.resolve(new Response(corps));
    }
    return vrai ? vrai(u) : Promise.reject(new Error(k));
  };
})();
"""
    for m in MODULES:
        js += module(m)
    # photo de Florence et liens vers les pages du site
    js, n = re.subn(r"'images/florence-iss\.jpg(\?v=\w+)?'", "'" + photo + "'", js)
    if n != 1:
        raise SystemExit("photo de Florence introuvable dans app.js")
    js = js.replace("href: 'sources.html'", "href: '" + EN_LIGNE + "sources.html'")
    js = js.replace("href: 'vitesse.html'", "href: '" + EN_LIGNE + "vitesse.html'")
    js = js.replace("</script", "<\\/script")

    css = lire("css/style.css")
    page = lire("index.html")
    page = re.sub(r'<link rel="icon"[^>]*>', '<link rel="icon" href="' + icone + '" type="image/svg+xml">', page)
    page = re.sub(r'<link rel="stylesheet"[^>]*>', lambda m: "<style>\n" + css + "\n</style>", page)
    page = re.sub(r'<script type="module"[^>]*></script>', lambda m: "<script>\n" + js + "\n</script>", page)
    page = page.replace("<title>Océan en mouvement</title>", "<title>Océan en mouvement (hors ligne)</title>")
    os.makedirs(os.path.dirname(SORTIE), exist_ok=True)
    with open(SORTIE, "w", encoding="utf-8", newline="\n") as f:
        f.write(page)
    print(SORTIE, round(os.path.getsize(SORTIE) / 1024), "Ko")


main()
