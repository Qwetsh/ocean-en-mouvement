"""Convertit la climatologie NOAA OI SST v2 (1991-2020, grille de 1 degre) en petits fichiers
binaires embarques dans le site.

Usage : python outils/convertir_oisst.py <dossier contenant sst.ltm.1991-2020.nc et lsmask.nc>
(netCDF4 ne lit pas un chemin avec accents : copier les fichiers dans un dossier sans accent.)

Sortie : donnees/sst_mMM.bin pour les mois 1, 2, 8, 9.
Format : 180 lignes (de 89,5 N a 89,5 S) x 360 colonnes (de 179,5 W a 179,5 E), un octet par case.
  255 = terre (masque NOAA) ; sinon temperature = octet / 7 - 2 (en degres C, pas de 0,14 degre).
"""
import os
import sys

import netCDF4 as nc
import numpy as np

src = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "donnees")

d = nc.Dataset(os.path.join(src, "sst.ltm.1991-2020.nc"))
m = nc.Dataset(os.path.join(src, "lsmask.nc"))
lat = np.array(d.variables["lat"][:])
assert lat[0] > lat[-1], "latitudes du nord au sud attendues"
mask = np.array(m.variables["mask"][0])  # 1 = ocean
sst = d.variables["sst"]


def reorder(a):
    # longitudes 0.5..359.5 -> -179.5..179.5
    return np.concatenate([a[:, 180:], a[:, :180]], axis=1)


mask_r = reorder(mask)
for month in (1, 2, 8, 9):
    t = np.ma.filled(sst[month - 1], np.nan).astype(float)
    t = reorder(t)
    b = np.full(t.shape, 255, dtype=np.uint8)
    ok = (mask_r == 1) & np.isfinite(t)
    b[ok] = np.clip(np.round((t[ok] + 2) * 7), 0, 252).astype(np.uint8)
    path = os.path.join(out, f"sst_m{month:02d}.bin")
    b.tofile(path)
    print(path, b.shape, "ocean", int(ok.sum()))


def val(month, la, lo):
    t = reorder(np.ma.filled(sst[month - 1], np.nan).astype(float))
    i = int(round(89.5 - la))
    j = int(round(lo + 179.5))
    return float(lat[i]), -179.5 + j, t[i, j], int(mask_r[i, j])


for name, mo, la, lo in [
    ("Mer d'Iroise, au large de Brest (48.5 N, 5.5 W)", 1, 48.5, -5.5),
    ("Au large de Brest (48.5 N, 6.5 W)", 1, 48.5, -6.5),
    ("Golfe du Saint-Laurent (47.5 N, 62.5 W)", 1, 47.5, -62.5),
    ("Golfe du Saint-Laurent (48.5 N, 63.5 W)", 1, 48.5, -63.5),
    ("Estuaire (48.5 N, 68.5 W)", 1, 48.5, -68.5),
    ("Antilles (15.5 N, 55.5 W) sept", 9, 15.5, -55.5),
    ("Equateur (0.5 N, 30.5 W) sept", 9, 0.5, -30.5),
    ("Large Bretagne (47.5 N, 8.5 W) aout", 8, 47.5, -8.5),
]:
    print(name, val(mo, la, lo))
