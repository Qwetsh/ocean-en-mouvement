"""Extrait la trajectoire de l'ouragan Florence (AL062018) de HURDAT2 (NHC, NOAA).

Usage : python -I outils/convertir_florence.py <chemin de hurdat2-1851-2025-092326.txt>
Source : https://www.nhc.noaa.gov/data/hurdat/hurdat2-1851-2025-092326.txt
Sortie : donnees/florence.json (dates en UTC, vent maximal soutenu sur 1 min en noeuds et en km/h).
Un point est marque "terre" a partir du point d'arrivee sur la cote (identifiant L de HURDAT2,
le 14/09/2018 a 11 h 15 UTC) : Florence est ensuite reste dans les terres.
"""
import json
import os
import sys

lines = open(sys.argv[1], encoding="utf8").read().splitlines()
i = next(n for n, l in enumerate(lines) if l.startswith("AL062018,"))
count = int(lines[i].split(",")[2])
pts = []
on_land = False
for l in lines[i + 1:i + 1 + count]:
    f = [x.strip() for x in l.split(",")]
    date, hm, ident, status = f[0], f[1], f[2], f[3]
    lat = float(f[4][:-1]) * (1 if f[4].endswith("N") else -1)
    lon = float(f[5][:-1]) * (-1 if f[5].endswith("W") else 1)
    kt = int(f[6])
    if ident == "L":
        on_land = True
    pts.append({
        "d": f"{date[6:8]}/{date[4:6]}", "h": f"{hm[:2]} h {hm[2:]}" if hm[2:] != "00" else f"{hm[:2]} h",
        "statut": status, "lat": lat, "lon": lon, "kt": kt, "kmh": round(kt * 1.852),
        "hPa": int(f[7]), "terre": on_land, "cote": ident == "L",
    })
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "donnees", "florence.json")
json.dump({
    "source": "HURDAT2, National Hurricane Center (NOAA), fichier hurdat2-1851-2025-092326.txt",
    "heures": "UTC",
    "points": pts,
}, open(out, "w", encoding="utf8"), ensure_ascii=False, indent=0)
print(out, len(pts), "points ; max", max(p["kmh"] for p in pts), "km/h")
for p in pts:
    if p["cote"] or p["d"] in ("11/09", "16/09"):
        print(p)
