// Fil de calcul du bac (Web Worker) : fait avancer le calcul en temps réel et envoie les images.
'use strict';
importScripts('bac-moteur.js');

let bac = null;
let vitesse = 1;          // 1 = temps réel, 0.5 = ralenti
let pause = true;
let dernier = 0, reserve = 0;
let msParPas = 0, nbPas = 0, tMesure = 0, simMesure = 0, ratio = 1;
let minuteur = null;

function envoyer() {
  if (!bac) return;
  const FN = bac.fnx * bac.fnz;
  const dye = new Uint8Array(FN);
  for (let q = 0; q < FN; q++) {
    const d = bac.dye[q];
    dye[q] = d <= 0 ? 0 : d >= 1 ? 255 : (d * 255 + 0.5) | 0;
  }
  const T = new Float32Array(bac.T);
  const gr = new Float32Array(2 * bac.NG);
  for (let n = 0; n < bac.NG; n++) { gr[2 * n] = bac.gx[n]; gr[2 * n + 1] = bac.gz[n]; }
  const vs = bac.etat.verse;
  postMessage({
    type: 'image', temps: bac.etat.temps, dye, T, grains: gr,
    verse: vs ? Math.min(1, vs.fait / vs.cible) : 0, versementFini: !vs || !!vs.fini || vs.fait >= vs.cible,
    cloison: bac.etat.cloison, msParPas, ratio, pause,
  }, [dye.buffer, T.buffer, gr.buffer]);
}

function boucle() {
  const maintenant = performance.now();
  const ecoule = Math.min(0.25, (maintenant - dernier) / 1000);
  dernier = maintenant;
  if (!pause && bac && !bac.etat.cloison) {
    reserve += ecoule * vitesse;
    let n = Math.floor(reserve / bac.dt);
    const MAXI = 10;
    if (n > MAXI) { n = MAXI; reserve = 0; } else reserve -= n * bac.dt;
    const t0 = performance.now();
    for (let s = 0; s < n; s++) bac.pas();
    if (n > 0) {
      const ms = (performance.now() - t0) / n;
      msParPas = msParPas ? 0.9 * msParPas + 0.1 * ms : ms;
      nbPas += n;
    }
    tMesure += ecoule; simMesure += n * bac.dt;
    if (tMesure > 2) { ratio = simMesure / (tMesure * vitesse); tMesure = 0; simMesure = 0; }
  }
  envoyer();
}

onmessage = (e) => {
  const m = e.data;
  switch (m.type) {
    case 'init':
      bac = creerBac({ nx: m.nx, nz: m.nz, dt: m.dt, grains: m.grains, nu: m.nu });
      bac.remplir(m.T0 != null ? m.T0 : 20);
      pause = true; reserve = 0; dernier = performance.now();
      if (!minuteur) minuteur = setInterval(boucle, 33);
      postMessage({ type: 'pret', nx: bac.nx, nz: bac.nz, fnx: bac.fnx, fnz: bac.fnz, L: bac.L, H: bac.H, NG: bac.NG, dt: bac.dt });
      break;
    case 'remplir':
      bac.remplir(m.T0); bac.etat.vent = 0; bac.etat.glace = false; bac.etat.lampe = false; reserve = 0;
      break;
    case 'cloison':
      bac.cloison(m.TG, m.TD, m.SG || 0, m.SD || 0); reserve = 0;
      break;
    case 'retirer': bac.retirerCloison(); pause = false; break;
    case 'verser': bac.verser(m); pause = false; break;
    case 'vent': bac.etat.vent = m.force; break;
    case 'glace': bac.etat.glace = m.on; break;
    case 'lampe': bac.etat.lampe = m.on; break;
    case 'vitesse': vitesse = m.v; break;
    case 'pause': pause = m.on; dernier = performance.now(); break;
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
