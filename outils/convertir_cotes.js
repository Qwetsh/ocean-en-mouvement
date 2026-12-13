// Convertit les terres de Natural Earth (paquet world-atlas, land-50m.json, domaine public)
// en un petit fichier de polygones pour les cartes du site.
// Usage : node outils/convertir_cotes.js <chemin de land-50m.json> <chemin de topojson-client.js>
// Sortie : donnees/terres.json = [[lon, lat, lon, lat, ...], ...] (anneaux, 0,05 degre pres).
'use strict';
const fs = require('fs');
const path = require('path');
const topo = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const topojson = require(process.argv[3]);
const land = topojson.feature(topo, topo.objects.land);
const rings = [];
const MIN = 0.07; // distance mini entre deux points gardes (degres)
for (const f of land.features) {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys) {
    for (const ring of poly) {
      const out = [];
      let px = 1e9, py = 1e9;
      for (const [x, y] of ring) {
        if (Math.hypot(x - px, y - py) < MIN) continue;
        out.push(Math.round(x * 20) / 20, Math.round(y * 20) / 20);
        px = x; py = y;
      }
      if (out.length >= 8) rings.push(out);
    }
  }
}
const file = path.join(__dirname, '..', 'donnees', 'terres.json');
fs.writeFileSync(file, JSON.stringify(rings));
console.log(file, rings.length, 'anneaux', fs.statSync(file).size, 'octets');
