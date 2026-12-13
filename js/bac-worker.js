// Fil de calcul du bac (Web Worker) : fait avancer le calcul en temps réel et envoie les images.
'use strict';
importScripts('bac-moteur.js');

let bac = null;
let vitesse = 1;          // 1 = temps réel, 0.5 = ralenti
let pause = true;
let dernier = 0, reserve = 0;
let msParPas = 0, nbPas = 0, tMesure = 0, simMesure = 0, ratio = 1, ratioN = 0;
// la mesure du temps réel repart de zéro à chaque changement (versement, pause, vitesse…)
function razMesure() { tMesure = 0; simMesure = 0; ratio = 1; }
let minuteur = null;
let freinMs = 0;   // essai seulement (adresse avec ?lent=8) : imite un ordinateur lent
function pasDuBac() { bac.pas(); if (freinMs) { const f = performance.now() + freinMs; while (performance.now() < f); } }

function envoyer() {
  if (!bac) return;
  const FN = bac.fnx * bac.fnz;
  // une image de colorant par couleur présente (null sinon)
  const dyes = [], transferts = [];
  for (let c = 0; c < bac.dyes.length; c++) {
    if (!bac.actif[c]) { dyes.push(null); continue; }
    const f = bac.dyes[c], o = new Uint8Array(FN);
    for (let q = 0; q < FN; q++) { const d = f[q]; o[q] = d <= 0 ? 0 : d >= 1 ? 255 : (d * 255 + 0.5) | 0; }
    dyes.push(o); transferts.push(o.buffer);
  }
  const T = new Float32Array(bac.T);
  const gr = new Float32Array(2 * bac.NG);
  for (let n = 0; n < bac.NG; n++) { gr[2 * n] = bac.gx[n]; gr[2 * n + 1] = bac.gz[n]; }
  const vs = bac.etat.verse;
  // vitesse de l'eau de surface (m/s, + vers la droite) : moyenne du centimètre du haut, au milieu du bac
  let su = 0, sn = 0;
  for (let k = 0; k < bac.nz; k++) {
    if (k * bac.dz < bac.H - 0.01) continue;
    for (let i = 0; i < bac.nx; i++) { const x = i * bac.dx; if (x < 0.12 || x > 0.18) continue; su += bac.u[i + k * bac.nx]; sn++; }
  }
  postMessage({
    type: 'image', temps: bac.etat.temps, dyes, T, grains: gr, surface: sn ? su / sn : 0,
    verse: vs ? Math.min(1, vs.ecoule / vs.duree) : 0, versementFini: !vs || !!vs.fini || vs.ecoule >= vs.duree,
    cloison: bac.etat.cloison, nVerse: bac.etat.nVerse, msParPas, ratio, ratioN, pause,
  }, [...transferts, T.buffer, gr.buffer]);
}

function boucle() {
  const maintenant = performance.now();
  const brut = (maintenant - dernier) / 1000;   // temps vraiment écoulé (pour la mesure)
  const ecoule = Math.min(0.25, brut);
  dernier = maintenant;
  if (!pause && bac && !bac.etat.cloison) {
    reserve += ecoule * vitesse;
    let n = Math.floor(reserve / bac.dt);
    const MAXI = 10;
    if (n > MAXI) { n = MAXI; reserve = 0; } else reserve -= n * bac.dt;
    const t0 = performance.now();
    for (let s = 0; s < n; s++) pasDuBac();
    if (n > 0) {
      const ms = (performance.now() - t0) / n;
      msParPas = msParPas ? 0.9 * msParPas + 0.1 * ms : ms;
      nbPas += n;
    }
    tMesure += brut; simMesure += n * bac.dt;
    if (tMesure > 2) { ratio = simMesure / (tMesure * vitesse); ratioN++; tMesure = 0; simMesure = 0; }
  }
  envoyer();
}

onmessage = (e) => {
  const m = e.data;
  switch (m.type) {
    case 'init':
      freinMs = +m.frein || 0;
      bac = creerBac({ nx: m.nx, nz: m.nz, dt: m.dt, grains: m.grains, nu: m.nu });
      bac.remplir(m.T0 != null ? m.T0 : 20);
      pause = true; reserve = 0; dernier = performance.now();
      if (!minuteur) minuteur = setInterval(boucle, 33);
      postMessage({ type: 'pret', nx: bac.nx, nz: bac.nz, fnx: bac.fnx, fnz: bac.fnz, L: bac.L, H: bac.H, NG: bac.NG, dt: bac.dt });
      break;
    case 'remplir':
      bac.remplir(m.T0); bac.etat.vent = 0; bac.etat.glace = false; bac.etat.lampe = false; reserve = 0; razMesure();
      break;
    case 'cloison':
      bac.cloison(m.TG, m.TD, m.SG || 0, m.SD || 0); reserve = 0; razMesure();
      break;
    case 'retirer': bac.retirerCloison(); pause = false; razMesure(); break;
    case 'verser': bac.verser(m); pause = false; razMesure(); break;
    case 'vent': bac.etat.vent = m.force; break;
    case 'glace': bac.etat.glace = m.on; break;
    case 'lampe': bac.etat.lampe = m.on; break;
    case 'vitesse': vitesse = m.v; razMesure(); break;
    case 'pause': pause = m.on; dernier = performance.now(); razMesure(); break;
    case 'mesure': {
      // test de vitesse : n pas d'affilée
      const t0 = performance.now();
      for (let s = 0; s < m.n; s++) bac.pas();
      postMessage({ type: 'mesure', ms: (performance.now() - t0) / m.n });
      break;
    }
    case 'arret': if (minuteur) clearInterval(minuteur); minuteur = null; close(); break;
  }
};
