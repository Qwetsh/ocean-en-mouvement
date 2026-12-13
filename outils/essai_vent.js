// Essai de l'étape « vent » avec différents réglages : node outils/essai_vent.js nu secondes
const { creerBac } = require('../js/bac-moteur.js');
const nu = +process.argv[2], sec = +process.argv[3];
const b = creerBac({ nx: 120, nz: 48, dt: 0.05, nu });
b.remplir(20); b.etat.vent = 3; b.etat.glace = true; b.etat.lampe = true;
const n = sec / b.dt;
for (let s = 0; s < n; s++) b.pas();
let rows = [];
for (let k = b.nz - 1; k >= 0; k -= 4) { let r = ''; for (let i = 0; i < b.nx; i += 3) { const t = b.T[i + k * b.nx]; r += t < 6 ? '#' : t < 12 ? '+' : t < 18 ? '.' : t < 22 ? ' ' : '^'; } rows.push(r); }
console.log('nu', nu, 't', sec, 'u surf', (b.u[60 + (b.nz - 2) * b.nx] * 100).toFixed(2), 'u fond', (b.u[60 + b.nx] * 100).toFixed(2));
console.log(rows.join('\n'));
