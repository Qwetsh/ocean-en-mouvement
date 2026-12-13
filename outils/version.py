"""Met un numéro de version sur tous les fichiers chargés par le site (?v=...), pour que les
navigateurs prennent bien la dernière version après une mise à jour (GitHub Pages garde les
fichiers 10 minutes en cache).

Usage : python -I outils/version.py   (à lancer avant chaque publication)
"""
import os
import re
import time

racine = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
v = time.strftime("%Y%m%d%H%M")
motif = re.compile(r"""((?:js|css|contenu|donnees|images)/[\w./-]+\.(?:js|css|txt|json|bin|jpg)|\./[\w-]+\.js|SOURCES\.md)(\?v=\w+)?(['"])""")
fichiers = ["index.html", "sources.html", "vitesse.html"] + [os.path.join("js", f) for f in os.listdir(os.path.join(racine, "js")) if f.endswith(".js")]
for f in fichiers:
    p = os.path.join(racine, f)
    s = open(p, encoding="utf8").read()
    n = motif.sub(lambda m: m.group(1) + "?v=" + v + m.group(3), s)
    # importScripts du fil de calcul : laissé tel quel (il est retiré au chargement)
    n = n.replace("importScripts('bac-moteur.js?v=" + v + "')", "importScripts('bac-moteur.js')")
    if n != s:
        open(p, "w", encoding="utf8", newline="").write(n)
        print("version", v, "->", f)
