// Scène du bac virtuel : verser un gobelet, retirer une cloison, faire souffler le vent.
import { canvasScene, curseur, bascule, caseACocher, nombreFR, plusOptions } from './ui.js?v=202612140041';

const LW = 1000, LH = 560;
const BX0 = 70, BX1 = 930, BY0 = 170, BY1 = 514;   // eau dans le repère de la scène
const COULEURS = {
  rouge: [214, 40, 40], bleu: [29, 95, 209], vert: [42, 157, 75], jaune: [233, 178, 0],
};
const NOMS = Object.keys(COULEURS);          // ordre = numéro du champ de colorant dans le moteur
const EAU = [228, 241, 250];
const MAX_GOBELETS = 5;
const GRILLES = {
  fine: { nx: 200, nz: 80, dt: 0.025 },
  moyenne: { nx: 150, nz: 60, dt: 0.03 },
  grosse: { nx: 100, nz: 40, dt: 0.04 },
  vent: { nx: 120, nz: 48, dt: 0.05, nu: 1e-4, grains: 220 },
};

// Palette « caméra thermique » du bac (°C)
const PAL = [[0, [20, 40, 150]], [8, [40, 110, 220]], [16, [150, 205, 240]], [20, [240, 240, 235]],
  [26, [250, 200, 120]], [34, [240, 120, 50]], [45, [200, 30, 30]], [60, [110, 0, 30]]];
function couleurT(t) {
  if (t <= PAL[0][0]) return PAL[0][1];
  for (let i = 1; i < PAL.length; i++) if (t <= PAL[i][0]) {
    const [t0, c0] = PAL[i - 1], [t1, c1] = PAL[i], a = (t - t0) / (t1 - t0);
    return [c0[0] + a * (c1[0] - c0[0]), c0[1] + a * (c1[1] - c0[1]), c0[2] + a * (c1[2] - c0[2])];
  }
  return PAL[PAL.length - 1][1];
}
const LUT_T = new Uint8Array(241 * 3);   // 0..60 °C par quart de degré
for (let n = 0; n <= 240; n++) { const c = couleurT(n / 4); LUT_T[3 * n] = c[0]; LUT_T[3 * n + 1] = c[1]; LUT_T[3 * n + 2] = c[2]; }

// choix de la grille selon la vitesse de l'ordinateur (mesurée une fois par session)
function grilleChoisie() {
  const g = sessionStorage.getItem('ocean-grille');
  return g && GRILLES[g] ? g : null;
}

export function sceneBac({ zone, outils, extra, T, D, el, mode }) {
  let worker = null, info = null, image = null;
  let enPause = false, fige = false, ralenti = false, acc = 1;
  let vue = mode === 'vent' ? 'temperature' : 'colorant';
  let grainsVisibles = mode === 'vent';
  let couleur = 'rouge', couleurG = 'rouge', couleurD = 'bleu';
  let Tgob = 40, vite = false, sale = false, TG = 40, TD = 10;
  let cloisonY = 0, cloisonPartie = false, anim = 0;
  let thermo = { x: mode === 'cloison' ? 0.22 : 0.20, z: 0.105 };   // bulbe (m)
  let glisse = false, departVerse = null, versementEnCours = false;
  // plusieurs gobelets : endroit choisi (m, null = à gauche), nombre versé, réglages du gobelet en cours
  let xVerse = null, nbGob = 0, gobEnCours = null, placer = false;
  let obstaclesGob = [];     // étiquette et corps du gobelet (pour que les étiquettes du thermomètre s'en écartent)
  let traces = null;
  const fond = document.createElement('canvas');
  const fctx = fond.getContext('2d');
  let imgData = null;

  // ---------- commandes ----------
  const chrono = el('span', { class: 'chrono', title: 'Chronomètre' }, '0,0 s');
  const btnRecommencer = el('button', { class: 'btn' }, T('bouton.recommencer'));
  const btnFiger = el('button', { class: 'btn' }, T('bouton.figer'));
  const bandeau = el('div', { class: 'bandeau' }); bandeau.style.display = 'none';
  zone.append(bandeau);
  const vueBascule = bascule(el, [['colorant', 'Colorant'], ['temperature', 'Température']], vue, v => { vue = v; });
  const caseGrains = caseACocher(el, 'Grains', grainsVisibles, v => { grainsVisibles = v; });
  const pastilles = (actif, onchange) => {
    const p = el('div', { class: 'pastilles' });
    const bts = Object.entries(COULEURS).map(([nom, c]) => {
      const b = el('button', { class: 'pastille', type: 'button', title: nom, 'aria-label': 'couleur ' + nom });
      b.style.background = `rgb(${c})`;
      b.addEventListener('click', () => { bts.forEach(x => x.classList.toggle('actif', x === b)); onchange(nom); });
      if (nom === actif) b.classList.add('actif');
      p.append(b);
      return b;
    });
    // montrer une couleur choisie automatiquement, sans la compter comme un choix de l'élève
    p.montrer = (nom) => bts.forEach((x, i) => x.classList.toggle('actif', Object.keys(COULEURS)[i] === nom));
    return p;
  };
  // couleur du colorant : par défaut elle suit la température (rouge = plus chaud, bleu = plus froid,
  // vert = même température) ; un choix de l'élève dans « Plus d'options » est gardé jusqu'à « Recommencer »
  const couleurPour = (t, ref) => t > ref ? 'rouge' : t < ref ? 'bleu' : 'vert';
  let choixGob = null, choixG = null, choixD = null, pastGob = null, pastG = null, pastD = null;
  function couleursAuto() {
    if (mode === 'verser') {
      couleur = choixGob || couleurPour(Tgob, 20);
      if (pastGob) pastGob.montrer(couleur);
    } else if (mode === 'cloison') {
      couleurG = choixG || couleurPour(TG, TD);
      couleurD = choixD || couleurPour(TD, TG);
      if (pastG) pastG.montrer(couleurG);
      if (pastD) pastD.montrer(couleurD);
    }
  }

  let btnVerser, curseurGob, basculeVite, caseSel, btnRetirer, curG, curD, btnRalenti;
  // en vue : seulement ce dont les questions obligatoires ont besoin ; le reste sous « Plus d'options »
  const opt = plusOptions(el, T);
  if (mode === 'verser') {
    curseurGob = curseur(el, { etiquette: 'Gobelet', min: 5, max: 60, pas: 1, valeur: Tgob, format: v => v + ' °C', onchange: v => { Tgob = v; couleursAuto(); } });
    basculeVite = bascule(el, [[false, 'Doucement'], [true, 'Vite']], false, v => { vite = v; });
    caseSel = caseACocher(el, 'Eau salée', false, v => { sale = v; });
    btnVerser = el('button', { class: 'btn principal' }, T('bouton.verser'));
    btnVerser.addEventListener('click', verser);
    outils.append(curseurGob, btnVerser);
    pastGob = pastilles(couleur, c => { choixGob = c; couleur = c; });
    opt.boite.append(pastGob, basculeVite, caseSel);
  } else if (mode === 'cloison') {
    curG = curseur(el, { etiquette: 'Gauche', min: 5, max: 60, pas: 1, valeur: TG, format: v => v + ' °C', onchange: v => { TG = v; couleursAuto(); preparerCloison(); } });
    curD = curseur(el, { etiquette: 'Droite', min: 5, max: 60, pas: 1, valeur: TD, format: v => v + ' °C', onchange: v => { TD = v; couleursAuto(); preparerCloison(); } });
    btnRetirer = el('button', { class: 'btn principal' }, T('bouton.retirer'));
    btnRetirer.addEventListener('click', retirer);
    outils.append(curG, curD, btnRetirer);
    pastG = pastilles(couleurG, c => { choixG = c; couleurG = c; });
    pastD = pastilles(couleurD, c => { choixD = c; couleurD = c; });
    opt.boite.append(el('span', { class: 'etiquette' }, 'Couleur à gauche'), pastG, el('span', { class: 'etiquette' }, 'à droite'), pastD);
  } else {
    var curVent = curseur(el, { etiquette: 'Vent', min: 0, max: 3, pas: 1, valeur: 0, format: v => v === 0 ? 'arrêté' : (v > 0 ? 'vers la droite ' : 'vers la gauche ') + Math.abs(v), onchange: v => envoyer({ type: 'vent', force: v }) });
    var caseGlace = caseACocher(el, 'Glace (pôle)', true, v => envoyer({ type: 'glace', on: v }));
    var caseLampe = caseACocher(el, 'Lampe (tropiques)', true, v => envoyer({ type: 'lampe', on: v }));
    outils.append(curVent);
    opt.boite.append(caseGlace, caseLampe);
  }
  outils.append(el('span', { class: 'sep' }));
  if (mode === 'vent') {
    opt.boite.append(el('span', { class: 'etiquette' }, 'Vitesse'), bascule(el, [[1, 'x 1'], [4, 'x 4 (accéléré)']], 1, v => { acc = v; envoyer({ type: 'vitesse', v }); }));
  } else {
    btnRalenti = el('button', { class: 'btn' }, T('bouton.ralenti'));
    btnRalenti.addEventListener('click', () => { ralenti = !ralenti; btnRalenti.classList.toggle('actif', ralenti); envoyer({ type: 'vitesse', v: ralenti ? 0.5 : 1 }); });
    opt.boite.append(btnRalenti);
  }
  // « Figer l'image » reste en vue à l'étape du vent et au bonus de la cloison (pour faire un schéma) ; à l'étape 1 il va dans les options
  if (mode === 'verser') opt.boite.append(btnFiger); else outils.append(btnFiger);
  outils.append(btnRecommencer, chrono);
  if (mode !== 'vent') opt.boite.append(vueBascule);
  opt.boite.append(caseGrains);
  outils.append(opt.bouton, opt.boite);

  btnFiger.addEventListener('click', () => {
    fige = !fige;
    btnFiger.textContent = fige ? T('bouton.reprendre') : T('bouton.figer');
    btnFiger.classList.toggle('actif', fige);
    bandeau.textContent = T('fige');
    bandeau.style.display = fige ? '' : 'none';
    envoyer({ type: 'pause', on: fige || enPause });
  });
  btnRecommencer.addEventListener('click', recommencerOuReduire);

  // ---------- calcul ----------
  function envoyer(m) { if (worker) worker.postMessage(m); }
  // grille qui se réduit d'elle-même : si le calcul ne suit pas le temps réel deux mesures de suite
  // (environ 4 s), la grille plus grosse est retenue pour le prochain essai. L'essai en cours continue :
  // il est seulement plus lent, et le chronomètre (temps simulé) reste juste.
  const ORDRE = ['fine', 'moyenne', 'grosse'];
  let grilleActuelle = null, lent = 0, dernierN = 0;
  // étape du vent : vitesse de l'eau de surface, lissée sur environ 2,5 s de temps du bac
  const mesureSurface = el('p', { class: 'mesure-surface' });
  let surfLisse = null, surfTemps = 0, surfAffiche = 0;
  if (mode === 'vent') extra.append(mesureSurface);
  function suivreSurface(m) {
    if (mode !== 'vent' || m.surface == null) return;
    const d = m.temps - surfTemps;
    if (surfLisse == null || d < 0) surfLisse = m.surface;
    else surfLisse += (m.surface - surfLisse) * Math.min(1, d / 2.5);
    surfTemps = m.temps;
    const maintenant = performance.now();
    if (maintenant - surfAffiche < 300) return;
    surfAffiche = maintenant;
    const txt = nombreFR(Math.abs(surfLisse) * 100);
    const sens = txt === '0,0' ? '' : surfLisse > 0 ? T('bac.surface.droite') : T('bac.surface.gauche');
    mesureSurface.textContent = T('bac.surface').replace('{v}', txt).replace('{sens}', sens).trim();
  }
  const notePlein = el('p', { class: 'note-lent' }, T('bac.plein'));
  notePlein.style.display = 'none';
  if (mode === 'verser') extra.append(notePlein);
  const noteLent = el('p', { class: 'note-lent' }, T('bac.lent'));
  noteLent.style.display = 'none';
  extra.append(noteLent);
  function surveiller(m) {
    if (m.pause || m.ratioN === dernierN) return;
    dernierN = m.ratioN;
    if (mode === 'vent' || document.visibilityState !== 'visible') return;
    lent = m.ratio < 0.8 ? lent + 1 : 0;
    const i = ORDRE.indexOf(grilleActuelle);
    if (lent >= 2 && i >= 0 && i < ORDRE.length - 1 && sessionStorage.getItem('ocean-grille') === grilleActuelle) {
      sessionStorage.setItem('ocean-grille', ORDRE[i + 1]);
      noteLent.style.display = '';
      lent = 0;
    }
  }
  function recommencerOuReduire() {
    const g = grilleChoisie();
    if (mode !== 'vent' && g && g !== grilleActuelle) { noteLent.style.display = 'none'; image = null; demarrer(g); }
    else recommencer();
  }
  function demarrer(nomGrille) {
    if (worker) worker.terminate();
    grilleActuelle = nomGrille; lent = 0; dernierN = 0;
    const g = GRILLES[nomGrille];
    worker = new Worker(D.workerURL);
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'pret') { info = m; traces = null; recommencer(); }
      else if (m.type === 'image') { image = m; surveiller(m); suivreSurface(m); }
    };
    const frein = +(new URLSearchParams(location.search).get('lent') || 0);
    worker.postMessage({ type: 'init', nx: g.nx, nz: g.nz, dt: g.dt, nu: g.nu, T0: 20, grains: g.grains || 400, frein });
  }
  function recommencer() {
    choixGob = choixG = choixD = null; couleursAuto();
    fige = false; btnFiger.textContent = T('bouton.figer'); btnFiger.classList.remove('actif'); bandeau.style.display = 'none';
    image = null; traces = null; departVerse = null; versementEnCours = false;
    surfLisse = null; surfTemps = 0; surfAffiche = 0; mesureSurface.textContent = '';
    if (mode === 'verser') {
      envoyer({ type: 'remplir', T0: 20 }); envoyer({ type: 'pause', on: true }); enPause = true;
      nbGob = 0; gobEnCours = null; notePlein.style.display = 'none';
      btnVerser.disabled = false; curseurGob.input.disabled = false;
    } else if (mode === 'cloison') {
      cloisonPartie = false; cloisonY = 0;
      curG.input.disabled = false; curD.input.disabled = false; btnRetirer.disabled = false;
      preparerCloison();
    } else {
      envoyer({ type: 'remplir', T0: 20 });
      envoyer({ type: 'vent', force: +curVent.input.value });
      envoyer({ type: 'glace', on: caseGlace.input.checked });
      envoyer({ type: 'lampe', on: caseLampe.input.checked });
      envoyer({ type: 'vitesse', v: acc });
      envoyer({ type: 'pause', on: false }); enPause = false;
    }
    if (mode !== 'vent') envoyer({ type: 'vitesse', v: ralenti ? 0.5 : 1 });
  }
  function preparerCloison() {
    if (cloisonPartie) return;
    envoyer({ type: 'cloison', TG, TD }); envoyer({ type: 'pause', on: true }); enPause = true;
  }
  function retirer() {
    cloisonPartie = true; anim = performance.now();
    curG.input.disabled = true; curD.input.disabled = true; btnRetirer.disabled = true;
    envoyer({ type: 'retirer' }); envoyer({ type: 'pause', on: fige }); enPause = false;
  }
  function verser() {
    if (versementEnCours || nbGob >= MAX_GOBELETS) return;
    btnVerser.disabled = true; curseurGob.input.disabled = true;
    nbGob++;
    gobEnCours = { couleur, T: Tgob, sale, vite, x: xEffectif(vite) };
    versementEnCours = true; departVerse = performance.now();
    envoyer({ type: 'verser', T: Tgob, S: sale ? 35 : 0, vite, volume: 400, x: gobEnCours.x, c: NOMS.indexOf(couleur) });
    envoyer({ type: 'pause', on: fige }); enPause = false;
  }

  // choix de la grille : mesure rapide au premier passage
  const choix = mode === 'vent' ? 'vent' : grilleChoisie();
  if (choix) demarrer(choix);
  else {
    const essai = new Worker(D.workerURL);
    essai.onmessage = (e) => {
      if (e.data.type === 'pret') essai.postMessage({ type: 'mesure', n: 30 });
      if (e.data.type === 'mesure') {
        const ms = e.data.ms;
        const g = ms <= 12 ? 'fine' : ms <= 24 ? 'moyenne' : 'grosse';
        sessionStorage.setItem('ocean-grille', g);
        essai.postMessage({ type: 'arret' });
        demarrer(g);
      }
    };
    essai.postMessage({ type: 'init', nx: 200, nz: 80, dt: 0.025, T0: 20, grains: 10 });
  }

  // ---------- dessin ----------
  const sc = canvasScene(zone, LW, LH, null);
  const ctx = sc.ctx;
  const px = (xm) => BX0 + xm / 0.30 * (BX1 - BX0);
  const pz = (zm) => BY1 - zm / 0.12 * (BY1 - BY0);

  function couleurDye(nom) { return COULEURS[nom]; }

  function rendreChamp() {
    if (!image || !info) return false;
    const fnx = info.fnx, fnz = info.fnz;
    if (fond.width !== fnx || fond.height !== fnz) { fond.width = fnx; fond.height = fnz; imgData = fctx.createImageData(fnx, fnz); }
    const d = imgData.data;
    if (vue === 'colorant') {
      if (mode === 'cloison') {
        const c1 = couleurDye(couleurG), c0 = couleurDye(couleurD);
        const lut = new Uint8Array(256 * 3);
        for (let n = 0; n < 256; n++) {
          const a = n / 255;
          for (let j = 0; j < 3; j++) lut[3 * n + j] = c0[j] + (c1[j] - c0[j]) * a;
        }
        const dye = image.dyes[0] || new Uint8Array(fnx * fnz);
        for (let k = 0; k < fnz; k++) {
          const row = (fnz - 1 - k) * fnx;
          for (let i = 0; i < fnx; i++) {
            const v = dye[i + k * fnx], o = 4 * (row + i);
            d[o] = lut[3 * v]; d[o + 1] = lut[3 * v + 1]; d[o + 2] = lut[3 * v + 2]; d[o + 3] = 255;
          }
        }
      } else {
        // chaque gobelet garde sa couleur ; là où les eaux se mêlent, les couleurs se mélangent
        const L = [];
        image.dyes.forEach((f, c) => { if (f) L.push([f, COULEURS[NOMS[c]]]); });
        for (let k = 0; k < fnz; k++) {
          const row = (fnz - 1 - k) * fnx;
          for (let i = 0; i < fnx; i++) {
            const q = i + k * fnx, o = 4 * (row + i);
            let s = 0, r = 0, g = 0, b = 0;
            for (const [f, c] of L) { const a = f[q] / 255; if (a > 0) { s += a; r += a * c[0]; g += a * c[1]; b += a * c[2]; } }
            if (s > 1) { r /= s; g /= s; b /= s; s = 1; }
            const e = 1 - s;
            d[o] = r + e * EAU[0]; d[o + 1] = g + e * EAU[1]; d[o + 2] = b + e * EAU[2]; d[o + 3] = 255;
          }
        }
      }
    } else {
      const Tt = image.T, nx = info.nx, nz = info.nz, DF = 2;
      for (let k = 0; k < fnz; k++) {
        const row = (fnz - 1 - k) * fnx, z = k / DF;
        let kk = z | 0; if (kk > nz - 2) kk = nz - 2; const az = z - kk;
        for (let i = 0; i < fnx; i++) {
          const x = i / DF; let ii = x | 0; if (ii > nx - 2) ii = nx - 2; const ax = x - ii, p = ii + kk * nx;
          const t = (Tt[p] * (1 - ax) + Tt[p + 1] * ax) * (1 - az) + (Tt[p + nx] * (1 - ax) + Tt[p + nx + 1] * ax) * az;
          let n = Math.round(t * 4); if (n < 0) n = 0; else if (n > 240) n = 240;
          const o = 4 * (row + i);
          d[o] = LUT_T[3 * n]; d[o + 1] = LUT_T[3 * n + 1]; d[o + 2] = LUT_T[3 * n + 2]; d[o + 3] = 255;
        }
      }
    }
    fctx.putImageData(imgData, 0, 0);
    return true;
  }

  function temperatureEn(xm, zm) {
    if (!image || !info) return null;
    const nx = info.nx, nz = info.nz;
    let x = xm / info.L * (nx - 1), z = zm / info.H * (nz - 1);
    x = Math.max(0, Math.min(nx - 1.001, x)); z = Math.max(0, Math.min(nz - 1.001, z));
    const i = x | 0, k = z | 0, ax = x - i, az = z - k, p = i + k * nx, Tt = image.T;
    return (Tt[p] * (1 - ax) + Tt[p + 1] * ax) * (1 - az) + (Tt[p + nx] * (1 - ax) + Tt[p + nx + 1] * ax) * az;
  }

  function dessinerGrains() {
    if (!image || !grainsVisibles) return;
    const g = image.grains, NG = g.length / 2, LT = 10;
    if (!traces || traces.n !== NG) traces = { n: NG, x: new Float32Array(NG * LT), z: new Float32Array(NG * LT), pos: 0, plein: 0 };
    if (!fige) {
      const p = traces.pos;
      for (let n = 0; n < NG; n++) { traces.x[n * LT + p] = g[2 * n]; traces.z[n * LT + p] = g[2 * n + 1]; }
      traces.pos = (p + 1) % LT; traces.plein = Math.min(LT, traces.plein + 1);
    }
    ctx.strokeStyle = 'rgba(20,20,20,.35)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let n = 0; n < NG; n++) {
      for (let j = 0; j < traces.plein - 1; j++) {
        const a = (traces.pos - 1 - j + 2 * LT) % LT, b = (a - 1 + LT) % LT;
        const xa = traces.x[n * LT + a], xb = traces.x[n * LT + b];
        if (Math.abs(xa - xb) > 0.02) continue;
        ctx.moveTo(px(xa), pz(traces.z[n * LT + a])); ctx.lineTo(px(xb), pz(traces.z[n * LT + b]));
      }
    }
    ctx.stroke();
    ctx.fillStyle = '#111';
    for (let n = 0; n < NG; n++) ctx.fillRect(px(g[2 * n]) - 1.6, pz(g[2 * n + 1]) - 1.6, 3.2, 3.2);
  }

  // endroit où tombe l'eau (m), comme le moteur le calcule
  function xEffectif(v) {
    const demi = v ? 0.026 : 0.0185;
    const x = xVerse == null ? 0.008 + demi : xVerse;
    return Math.max(0.008 + demi, Math.min(0.30 - 0.008 - demi, x));
  }
  function dessinerGobelet(t) {
    if (mode !== 'verser') return;
    const enCours = versementEnCours && !!image && image.nVerse === nbGob && !image.versementFini;
    if (versementEnCours && image && image.nVerse === nbGob && image.versementFini) {
      versementEnCours = false;
      if (nbGob < MAX_GOBELETS) { btnVerser.disabled = false; curseurGob.input.disabled = false; }
      else notePlein.style.display = '';
    }
    const attente = versementEnCours && !enCours;            // message envoyé, pas encore commencé
    const verse = enCours && image ? image.verse : 0;
    const g = (enCours || attente) && gobEnCours ? gobEnCours : { couleur, T: Tgob, sale, vite, x: xEffectif(vite) };
    // le filet d'eau tombe en X : gobelet droit au repos (centre X + 7), penché pendant qu'on verse (X + 47)
    const X = px(g.x);
    if (!enCours) {
      // repère de l'endroit choisi, à la surface
      ctx.fillStyle = 'rgba(11,57,84,.75)';
      ctx.beginPath(); ctx.moveTo(X - 9, BY0 - 14); ctx.lineTo(X + 9, BY0 - 14); ctx.lineTo(X, BY0 - 3); ctx.closePath(); ctx.fill();
    }
    const ang = enCours ? -1.9 : 0;
    const cx = enCours ? X + 47 : X + 7, cy = enCours ? 96 : 92;
    const w = 70, h = 90;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const plein = nbGob >= MAX_GOBELETS && !versementEnCours;
    const reste = plein ? 0 : 1 - verse;
    if (reste > 0.01) {
      const c = COULEURS[g.couleur];
      ctx.fillStyle = `rgb(${c})`;
      const hy = h * 0.85 * reste;
      ctx.beginPath(); ctx.moveTo(-w / 2 + 8 * (1 - hy / h), h / 2 - hy); ctx.lineTo(-w / 2 + 8, h / 2); ctx.lineTo(w / 2 - 8, h / 2); ctx.lineTo(w / 2 - 8 * (1 - hy / h), h / 2 - hy); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.strokeStyle = '#4a5a66'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(-w / 2 + 8, h / 2); ctx.lineTo(w / 2 - 8, h / 2); ctx.lineTo(w / 2, -h / 2); ctx.stroke();
    ctx.restore();
    // bec du gobelet (coin haut gauche, après rotation)
    const bx = cx + (-w / 2) * Math.cos(ang) - (-h / 2) * Math.sin(ang);
    const by = cy + (-w / 2) * Math.sin(ang) + (-h / 2) * Math.cos(ang);
    if (enCours) {
      const c = COULEURS[g.couleur];
      ctx.strokeStyle = `rgba(${c},.9)`; ctx.lineWidth = g.vite ? 14 : 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx - 14, by + 10, bx - 16 + Math.sin(t / 80) * 1.5, BY0 + 2); ctx.stroke();
    }
    // étiquette du gobelet : elle le suit, à sa droite, ou à sa gauche s'il n'y a pas la place ;
    // les étiquettes du thermomètre s'écartent ensuite d'elle (voir dessinerThermometre)
    const l1 = 'Gobelet : 400 mL', l2 = g.T + ' °C' + (g.sale ? ', eau salée' : ''), l3 = 'Gobelets versés : ' + nbGob + ' sur ' + MAX_GOBELETS;
    ctx.font = '600 17px Segoe UI, sans-serif';
    let lw = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width);
    ctx.font = '14px Segoe UI, sans-serif';
    lw = Math.max(lw, ctx.measureText(l3).width);
    // à droite du gobelet (cx : droit ou penché), sinon à gauche ; et de préférence pas à travers le tube du thermomètre
    const tbx = px(thermo.x), tbz = pz(thermo.z);
    const tube = x => x < tbx + 10 && x + lw > tbx - 10 && tbz - 150 < 110 && tbz > 44;
    const tient = x => x >= 6 && x + lw <= LW - 6;
    const dxG = enCours ? 55 : 36;
    const surGob = x => x < cx + dxG + 6 && x + lw > cx - dxG - 6;
    const xd = cx + 60, xg = cx - 60 - lw;
    // si le tube gêne des deux côtés : juste au-delà du tube, du côté du gobelet
    const xa = tbx < cx ? tbx + 16 : tbx - 16 - lw;
    // (sans « ?? », pour les navigateurs anciens)
    const premier = (...v) => v.find(e => e !== undefined);
    const ex = premier([xd, xg].find(x => tient(x) && !tube(x)),
      [xa].find(x => tient(x) && !tube(x) && !surGob(x)),
      [xd, xg].find(tient), Math.max(6, Math.min(LW - 6 - lw, xd)));
    // ce que les étiquettes du thermomètre doivent éviter : l'étiquette et le gobelet lui-même (droit ou penché)
    const dy = enCours ? 48 : 46;
    obstaclesGob = [{ x0: ex, x1: ex + lw, y0: 44, y1: 110 }, { x0: cx - dxG, x1: cx + dxG, y0: cy - dy, y1: cy + dy }];
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1b2a35'; ctx.font = '600 17px Segoe UI, sans-serif';
    ctx.fillText(l1, ex, 62);
    ctx.fillText(l2, ex, 84);
    ctx.font = '14px Segoe UI, sans-serif'; ctx.fillStyle = '#5b6b78';
    ctx.fillText(l3, ex, 104);
  }

  function dessinerVent(t) {
    if (mode !== 'vent' || !image) return;
    const f = +curVent.input.value;
    // lampe
    if (caseLampe.input.checked) {
      ctx.fillStyle = '#f7d046'; ctx.strokeStyle = '#a0801a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(150, 60, 22, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(247,208,70,.8)'; ctx.lineWidth = 3;
      for (let a = 0; a < 8; a++) { const an = a * Math.PI / 4; ctx.beginPath(); ctx.moveTo(150 + 28 * Math.cos(an), 60 + 28 * Math.sin(an)); ctx.lineTo(150 + 38 * Math.cos(an), 60 + 38 * Math.sin(an)); ctx.stroke(); }
      ctx.fillStyle = '#1b2a35'; ctx.font = '600 16px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Lampe (tropiques)', 150, 118);
    }
    // glace
    if (caseGlace.input.checked) {
      ctx.fillStyle = 'rgba(230,248,255,.95)'; ctx.strokeStyle = '#7fb6d6'; ctx.lineWidth = 2;
      for (let n = 0; n < 4; n++) { const x = 790 + n * 34, y = BY0 - 14 + (n % 2) * 4; ctx.fillRect(x, y, 28, 24); ctx.strokeRect(x, y, 28, 24); }
      ctx.fillStyle = '#1b2a35'; ctx.font = '600 16px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Glace (pôle)', 856, 140);
    }
    // ventilateur et souffle
    if (f !== 0) {
      const xf = f > 0 ? 330 : 670, yf = 70, s = Math.sign(f);
      ctx.save(); ctx.translate(xf, yf);
      ctx.fillStyle = '#5b6b78'; ctx.fillRect(-6, 0, 12, 60);
      ctx.rotate(t / 1000 * 6 * Math.abs(f));
      ctx.fillStyle = '#9fb3c2';
      for (let a = 0; a < 3; a++) { ctx.rotate(2 * Math.PI / 3); ctx.beginPath(); ctx.ellipse(0, -16, 8, 16, 0, 0, 7); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = '#334'; ctx.beginPath(); ctx.arc(xf, yf, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#1b2a35'; ctx.font = '600 16px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Ventilateur (vent)', xf, 24);
      // flèches d'air
      ctx.strokeStyle = 'rgba(80,110,140,.7)'; ctx.lineWidth = 2.5;
      const L0 = 40, per = 120, dec = (t / 1000 * 60 * Math.abs(f)) % per;
      for (let y of [BY0 - 22, BY0 - 40]) {
        for (let x = 0; x < 900; x += per) {
          let xa = s > 0 ? 360 + x + dec : 640 - x - dec;
          if (xa < BX0 + 10 || xa > BX1 - 10) continue;
          ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xa + s * L0, y);
          ctx.lineTo(xa + s * (L0 - 8), y - 6); ctx.moveTo(xa + s * L0, y); ctx.lineTo(xa + s * (L0 - 8), y + 6); ctx.stroke();
        }
      }
    }
  }

  function dessinerCloison(t) {
    if (mode !== 'cloison') return;
    if (cloisonPartie) {
      const a = Math.min(1, (t - anim) / 700);
      cloisonY = a * 420;
      if (a >= 1) return;
    }
    const x = (BX0 + BX1) / 2;
    ctx.fillStyle = '#7d8b96'; ctx.fillRect(x - 5, BY0 - 50 - cloisonY, 10, BY1 - BY0 + 54);
    ctx.fillStyle = '#5b6b78'; ctx.fillRect(x - 14, BY0 - 58 - cloisonY, 28, 12);
  }

  function dessinerThermometre() {
    const bx = px(thermo.x), bz = pz(thermo.z);
    const haut = 150;
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(bx - 6, bz - haut, 12, haut, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(bx, bz, 9, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillRect(bx - 2.5, bz - haut + 20, 5, haut - 22);
    // étiquette au-dessus du thermomètre
    const t = thermo.z <= 0.12 ? temperatureEn(thermo.x, thermo.z) : null;
    const txt = t == null ? '--' : nombreFR(t) + ' °C';
    // les étiquettes du thermomètre prennent la première place libre : pas sur l'étiquette du gobelet
    // à éviter : le gobelet et son étiquette, l'échelle « 5 cm », la légende des températures
    const cm5 = 5 / 30 * (BX1 - BX0);
    const G = [...(mode === 'verser' ? obstaclesGob : []), { x0: BX1 - cm5 - 18, x1: BX1 + 4, y0: 4, y1: 38 }];
    if (vue === 'temperature') G.push({ x0: 495, x1: 765, y0: 4, y1: 40 });
    if (mode === 'vent') {                                   // lampe, glace et ventilateur de l'étape du vent
      if (caseLampe.input.checked) G.push({ x0: 75, x1: 225, y0: 18, y1: 124 });
      if (caseGlace.input.checked) G.push({ x0: 788, x1: 924, y0: 124, y1: 186 });
      const f = +curVent.input.value;
      if (f !== 0) { const xf = f > 0 ? 330 : 670; G.push({ x0: xf - 75, x1: xf + 75, y0: 6, y1: 132 }); }
    }
    const touche1 = (r, o) => r.x0 < o.x1 + 6 && r.x1 > o.x0 - 6 && r.y0 < o.y1 + 4 && r.y1 > o.y0 - 4;
    const touche = (r, os) => os.some(o => touche1(r, o));
    // les étiquettes restent entre les parois du bac : jamais sur une paroi ni au bord du dessin
    const XMIN = BX0 + 6, XMAX = BX1 - 6;
    const dedans = r => r.x0 >= XMIN && r.x1 <= XMAX && r.y0 >= 4;
    const dansCadre = (x, w) => Math.max(XMIN, Math.min(XMAX - w, x));
    ctx.font = '700 20px Segoe UI, sans-serif';
    const lw = ctx.measureText(txt).width + 18;
    const yHaut = Math.max(4, bz - haut - 34), yCote = Math.max(4, bz - haut + 6);
    const autour = (w, y) => G.flatMap(o => [[o.x0 - 10 - w, y], [o.x1 + 10, y]]);   // de part et d'autre du gobelet
    const placesR = [[bx - lw / 2, yHaut], [bx + 12, yHaut], [bx - 12 - lw, yHaut], [bx + 12, yCote], [bx - 12 - lw, yCote], [bx + 12, bz - 70], [bx - 12 - lw, bz - 70], ...autour(lw, yHaut), ...autour(lw, yCote)]
      .map(([x, y]) => ({ x0: x, x1: x + lw, y0: y, y1: y + 30 }));
    const R = placesR.find(r => dedans(r) && !touche(r, G))
      || placesR.map(r => ({ ...r, x0: dansCadre(r.x0, lw), x1: dansCadre(r.x0, lw) + lw })).find(r => !touche(r, G))
      || { ...placesR[0], x0: dansCadre(placesR[0].x0, lw), x1: dansCadre(placesR[0].x0, lw) + lw };
    ctx.fillStyle = '#0b3954'; ctx.beginPath(); ctx.roundRect(R.x0, R.y0, lw, 30, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(txt, R.x0 + 9, R.y0 + 22);
    const mention = 'thermomètre (déplace-le)';
    ctx.font = '13px Segoe UI, sans-serif';
    const mw = ctx.measureText(mention).width;
    const yM = Math.max(16, bz - haut + 14);
    const placesM = [[bx + 12, yM], [bx - 12 - mw, yM], [bx + 12, R.y1 + 16], [bx - 12 - mw, R.y1 + 16], [bx + 12, yM + 40], [bx - 12 - mw, yM + 40], [R.x0, R.y1 + 16], [R.x1 - mw, R.y1 + 16], ...autour(mw, yM), ...autour(mw, R.y1 + 16)]
      .map(([x, y]) => ({ x0: x, x1: x + mw, y0: y - 12, y1: y + 3 }));
    const libreM = m => !touche(m, G) && !touche1(m, R);
    const M = placesM.find(m => dedans(m) && libreM(m))
      || placesM.map(m => ({ ...m, x0: dansCadre(m.x0, mw), x1: dansCadre(m.x0, mw) + mw })).find(libreM)
      || { ...placesM[0], x0: dansCadre(placesM[0].x0, mw), x1: dansCadre(placesM[0].x0, mw) + mw };
    // fond clair : la mention reste lisible quand elle passe sur l'eau colorée
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.roundRect(M.x0 - 3, M.y0 - 2, mw + 6, 19, 4); ctx.fill();
    ctx.fillStyle = '#5b6b78';
    ctx.fillText(mention, M.x0, M.y0 + 12);
  }

  function dessinerLegende() {
    ctx.textAlign = 'left'; ctx.font = '14px Segoe UI, sans-serif'; ctx.fillStyle = '#1b2a35';
    // échelle
    const cm5 = 5 / 30 * (BX1 - BX0);
    ctx.strokeStyle = '#1b2a35'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(BX1 - cm5, 12); ctx.lineTo(BX1, 12); ctx.moveTo(BX1 - cm5, 6); ctx.lineTo(BX1 - cm5, 18); ctx.moveTo(BX1, 6); ctx.lineTo(BX1, 18); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillText('5 cm', BX1 - cm5 / 2, 34);
    if (vue === 'temperature') {
      const x0 = 520, w = 220;   // « 60 °C » finit vers 757, l'échelle commence vers 787 : écart net
      for (let i = 0; i < w; i++) { const c = couleurT(i / w * 60); ctx.fillStyle = `rgb(${c})`; ctx.fillRect(x0 + i, 6, 1.5, 14); }
      ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1; ctx.strokeRect(x0, 6, w, 14);
      ctx.fillStyle = '#1b2a35';
      for (const v of [0, 20, 40, 60]) ctx.fillText(v + ' °C', x0 + v / 60 * w, 36);
    }
  }

  function dessiner(t) {
    sc.debut();
    // bac
    ctx.fillStyle = '#f9fbfd'; ctx.fillRect(BX0 - 14, BY0 - 50, BX1 - BX0 + 28, BY1 - BY0 + 64);
    if (rendreChamp()) {
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(fond, BX0, BY0, BX1 - BX0, BY1 - BY0);
    } else {
      ctx.fillStyle = `rgb(${EAU})`; ctx.fillRect(BX0, BY0, BX1 - BX0, BY1 - BY0);
      ctx.fillStyle = '#5b6b78'; ctx.font = '18px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Préparation du bac…', (BX0 + BX1) / 2, (BY0 + BY1) / 2);
    }
    dessinerGrains();
    // parois de verre
    ctx.strokeStyle = '#6b7d8a'; ctx.lineWidth = 6; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(BX0 - 3, BY0 - 50); ctx.lineTo(BX0 - 3, BY1 + 3); ctx.lineTo(BX1 + 3, BY1 + 3); ctx.lineTo(BX1 + 3, BY0 - 50); ctx.stroke();
    ctx.strokeStyle = 'rgba(11,57,84,.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(BX0, BY0); ctx.lineTo(BX1, BY0); ctx.stroke();
    dessinerCloison(t);
    dessinerGobelet(t);
    dessinerVent(t);
    dessinerLegende();
    dessinerThermometre();
    // chronomètre : temps calculé depuis le début de l'expérience
    if (image) chrono.textContent = nombreFR(image.temps) + ' s';
  }

  let raf = 0;
  function boucle(t) { dessiner(t); raf = requestAnimationFrame(boucle); }
  raf = requestAnimationFrame(boucle);

  // ---------- thermomètre : glisser à la souris ou au doigt ----------
  function surThermo(x, y) {
    const bx = px(thermo.x), bz = pz(thermo.z);
    return x > bx - 22 && x < bx + 22 && y > bz - 190 && y < bz + 16;
  }
  // ---------- étape 1 : choisir où verser, en touchant le bac ou en faisant glisser le gobelet ----------
  function zoneVerser(x, y) { return mode === 'verser' && x > BX0 - 10 && x < BX1 + 10 && y > 30 && y < BY1; }
  function choisirEndroit(x) { xVerse = Math.max(0, Math.min(0.30, (x - BX0) / (BX1 - BX0) * 0.30)); }
  sc.cv.addEventListener('pointerdown', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    if (surThermo(x, y)) { glisse = { dx: px(thermo.x) - x, dy: pz(thermo.z) - y }; sc.cv.setPointerCapture(e.pointerId); e.preventDefault(); }
    else if (zoneVerser(x, y) && !versementEnCours) {
      placer = true; choisirEndroit(x);
      try { sc.cv.setPointerCapture(e.pointerId); } catch (err) { /* rien */ }
      e.preventDefault();
    }
  });
  sc.cv.addEventListener('pointermove', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    if (glisse) {
      const X = x + glisse.dx, Y = y + glisse.dy;
      thermo.x = Math.max(0.003, Math.min(0.297, (X - BX0) / (BX1 - BX0) * 0.30));
      thermo.z = Math.max(0.002, Math.min(0.118, (BY1 - Y) / (BY1 - BY0) * 0.12));
    } else if (placer) {
      if (!versementEnCours) choisirEndroit(x);
    } else sc.cv.style.cursor = surThermo(x, y) ? 'grab' : (zoneVerser(x, y) && !versementEnCours ? 'pointer' : 'default');
  });
  const lacher = () => { glisse = false; placer = false; };
  sc.cv.addEventListener('pointerup', lacher);
  sc.cv.addEventListener('pointercancel', lacher);

  return {
    // étape du vent : le bac repart de zéro à l'arrivée sur la question 3, puis sur la question 4, vent arrêté
    question(n) {
      if (mode !== 'vent' || (n !== 3 && n !== 4)) return;
      curVent.fixer(0);
      recommencer();
    },
    detruire() {
      cancelAnimationFrame(raf);
      if (worker) { worker.postMessage({ type: 'arret' }); worker.terminate(); }
      sc.arreter();
    },
  };
}
