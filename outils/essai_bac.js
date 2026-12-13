// Essai du moteur du bac dans Node : vitesse de calcul, vitesse du front comparée à la théorie,
// image PNG du résultat. Usage : node outils/essai_bac.js <scenario> [nx nz] [secondes]
// scénarios : cloison40, cloison5, verser60, verser5, vite60, sel, vent
'use strict';
const fs = require('fs'), zlib = require('zlib'), path = require('path');
const { creerBac } = require('../js/bac-moteur.js');
const sc = process.argv[2] || 'cloison40';
const nxa = +(process.argv[3] || 200), nza = +(process.argv[4] || 80);
const duree = +(process.argv[5] || 10);
const b = creerBac({ nx: nxa, nz: nza });
const H = b.H, L = b.L;
b.remplir(20);
if (sc === 'cloison40') { b.cloison(40, 20); b.retirerCloison(); }
if (sc === 'cloison5') { b.cloison(5, 20); b.retirerCloison(); }
if (sc === 'verser60') b.verser({ T: 60, vite: false, volume: 400 });
if (sc === 'verser5') b.verser({ T: 5, vite: false, volume: 400 });
if (sc === 'vite60') b.verser({ T: 60, vite: true, volume: 400 });
if (sc === 'sel') b.verser({ T: 10, S: 35, vite: false, volume: 400 });
if (sc === 'vent') { b.etat.vent = 3; b.etat.glace = true; b.etat.lampe = true; }
const n = Math.round(duree / b.dt);
const front = [];
const t0 = Date.now();
for (let s = 0; s < n; s++) {
  b.pas();
  if (sc.startsWith('cloison')) {
    const chaud = sc === 'cloison40';
    const z = chaud ? H - 3 * b.dz : 3 * b.dz;
    let xf = 0;
    for (let i = 0; i < b.nx; i++) {
      const Tv = b.temperature(i * b.dx, z);
      if (chaud ? Tv > 30 : Tv < 12.5) xf = i * b.dx;
    }
    front.push(xf);
  }
}
const ms = Date.now() - t0;
console.log(`${sc} ${b.NX}x${b.NZ} : ${n} pas en ${ms} ms, ${(ms / n).toFixed(2)} ms/pas ; temps simulé ${b.etat.temps.toFixed(1)} s`);
if (front.length) {
  const i1 = Math.round(1 / b.dt), i2 = Math.round(3 / b.dt);
  const vf = (front[i2] - front[i1]) / 2;
  const Ta = sc === 'cloison40' ? 40 : 5;
  const drho = Math.abs(b.densite(Ta) - b.densite(20));
  const gp = 9.81 * drho / b.densite(20);
  console.log(`front : ${(vf * 100).toFixed(2)} cm/s ; théorie 0,5 racine(g'H) = ${(50 * Math.sqrt(gp * H)).toFixed(2)} cm/s`);
}
if (b.etat.verse) console.log('versé', (b.etat.verse.fait * b.LARGEUR * 1e6).toFixed(0), 'mL');
// vitesses de surface et de fond au milieu
{
  const im = Math.round(b.nx / 2);
  console.log('u surface (cm/s)', (b.u[im + (b.nz - 2) * b.nx] * 100).toFixed(2), ' u fond', (b.u[im + b.nx] * 100).toFixed(2));
  const prof = []; for (let k = 0; k < b.nz; k += Math.round(b.nz / 8)) prof.push(b.temperature(0.15, k * b.dz).toFixed(1));
  console.log('T au milieu (fond -> haut)', prof.join(' '));
  const prof2 = []; for (let k = 0; k < b.nz; k += Math.round(b.nz / 8)) prof2.push(b.temperature(0.05, k * b.dz).toFixed(1));
  console.log('T à 5 cm (fond -> haut)', prof2.join(' '));
}
// image
function png(file, W, Hh, rgb) {
  const crcT = []; for (let k = 0; k < 256; k++) { let c = k; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[k] = c >>> 0; }
  const crc = buf => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(Hh, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((W * 3 + 1) * Hh);
  for (let y = 0; y < Hh; y++) { raw[y * (W * 3 + 1)] = 0; rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3); }
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
{
  const W = b.fnx, F = b.fnz, Hh = F * 2 + 4; const rgb = Buffer.alloc(W * Hh * 3, 255);
  for (let y = 0; y < F; y++) for (let x = 0; x < W; x++) {
    const d = Math.max(0, Math.min(1, b.dye[x + (F - 1 - y) * W]));
    const o = (y * W + x) * 3; rgb[o] = 255 - 40 * d; rgb[o + 1] = 255 - 200 * d; rgb[o + 2] = 255 - 220 * d;
    const Tv = b.temperature(x / b.DF * b.dx, (F - 1 - y) / b.DF * b.dz); const c = Math.max(0, Math.min(1, (Tv - 0) / 40));
    const o2 = ((y + F + 4) * W + x) * 3; rgb[o2] = 255 * c; rgb[o2 + 1] = 60; rgb[o2 + 2] = 255 * (1 - c);
  }
  for (let n2 = 0; n2 < b.NG; n2++) {
    const x = Math.round(b.gx[n2] / b.dx * b.DF), y = F - 1 - Math.round(b.gz[n2] / b.dz * b.DF);
    const o = (y * W + x) * 3; rgb[o] = rgb[o + 1] = rgb[o + 2] = 0;
  }
  const dir = process.env.SORTIE || path.join(__dirname, 'essais');
  fs.mkdirSync(dir, { recursive: true });
  png(path.join(dir, `essai_${sc}.png`), W, Hh, rgb);
}
