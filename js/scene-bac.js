// Scène du bac virtuel : verser un gobelet, retirer une cloison, faire souffler le vent.
import { canvasScene, curseur, bascule, caseACocher, nombreFR, plusOptions } from './ui.js?v=202612160753';

const LW = 1000, LH = 560;
const BX0 = 70, BX1 = 930, BY0 = 170, BY1 = 514;   // eau dans le repère de la scène
const COULEURS = {
  rouge: [214, 40, 40], bleu: [29, 95, 209], vert: [42, 157, 75], jaune: [233, 178, 0],
};
const NOMS = Object.keys(COULEURS);          // ordre = numéro du champ de colorant dans le moteur
const EAU = [212, 232, 246];
const MAX_GOBELETS = 5;
// rendu « encre dans l'eau » : opacité selon la concentration (le voile léger reste visible)
// et cœur jusqu'à 18 % plus foncé ; le colorant reste là où le calcul le place
const ENCRE_K = new Float32Array(256), ENCRE_F = new Float32Array(256);
for (let n = 0; n < 256; n++) { const s = n / 255; ENCRE_K[n] = Math.min(1, Math.pow(s, 0.88) * 1.03); ENCRE_F[n] = s > 0.4 ? 1 - (s - 0.4) * 0.3 : 1; }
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
  let versees = [];         // couleur de chaque gobelet versé (pastilles du cartouche)
  let onde = null;          // là où tombe le filet d'eau : la surface s'y ride { x, vite, actif, fin }
  let tAnim = 0, tAff = null;   // horloge du dessin (arrêtée quand l'image est figée), température affichée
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
      nbGob = 0; versees = []; onde = null; gobEnCours = null; notePlein.style.display = 'none';
      btnVerser.disabled = false; curseurGob.input.disabled = false;
    } else if (mode === 'cloison') {
      cloisonPartie = false; cloisonY = 0; clearTimeout(minuteurCloison);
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
  let minuteurCloison = 0;
  function retirer() {
    cloisonPartie = true; anim = performance.now();
    curG.input.disabled = true; curD.input.disabled = true; btnRetirer.disabled = true;
    // le calcul part quand le bas de la plaque quitte l'eau : l'eau ne traverse jamais la cloison
    clearTimeout(minuteurCloison);
    minuteurCloison = setTimeout(() => { envoyer({ type: 'retirer' }); envoyer({ type: 'pause', on: fige }); enPause = false; }, aSortie * DUREE_CLOISON);
  }
  function verser() {
    if (versementEnCours || nbGob >= MAX_GOBELETS) return;
    btnVerser.disabled = true; curseurGob.input.disabled = true;
    nbGob++; versees.push(couleur);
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
        // eau colorée : 14 % d'eau claire dans la teinte, mélange relevé pour passer par un violet net
        // (pas par un brun terne), et un fondu de 6 % du haut vers le bas, comme de l'eau vue à travers le verre
        const lut = new Float32Array(256 * 3);
        for (let n = 0; n < 256; n++) {
          const a = n / 255, rel = 1 + 0.25 * 4 * a * (1 - a);
          for (let j = 0; j < 3; j++) lut[3 * n + j] = Math.min(255, (c0[j] + (c1[j] - c0[j]) * a) * rel) * 0.86 + EAU[j] * 0.14;
        }
        const dye = image.dyes[0] || new Uint8Array(fnx * fnz);
        for (let k = 0; k < fnz; k++) {
          const row = (fnz - 1 - k) * fnx, fz = 0.94 + 0.12 * k / Math.max(1, fnz - 1);   // k = 0 au fond
          for (let i = 0; i < fnx; i++) {
            const v = dye[i + k * fnx], o = 4 * (row + i);
            d[o] = Math.min(255, lut[3 * v] * fz); d[o + 1] = Math.min(255, lut[3 * v + 1] * fz); d[o + 2] = Math.min(255, lut[3 * v + 2] * fz); d[o + 3] = 255;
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
            if (s <= 0) { d[o] = EAU[0]; d[o + 1] = EAU[1]; d[o + 2] = EAU[2]; d[o + 3] = 255; continue; }
            r /= s; g /= s; b /= s;                     // couleur du mélange
            const n = s >= 1 ? 255 : (s * 255) | 0, op = ENCRE_K[n], f = ENCRE_F[n], e = 1 - op;
            d[o] = r * f * op + e * EAU[0]; d[o + 1] = g * f * op + e * EAU[1]; d[o + 2] = b * f * op + e * EAU[2]; d[o + 3] = 255;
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

  // ---------- décor : mur carrelé, paillasse, ombre du bac (dessiné une seule fois) ----------
  const VERRE = 10;              // épaisseur des parois du bac (px), environ 3,5 mm
  const HAUT_BAC = BY0 - 50;     // haut des parois
  function dessinerDecor(c) {
    const m = c.getTransform();
    const x0 = -m.e / m.a - 2, x1 = (c.canvas.width - m.e) / m.a + 2;
    const y0 = -m.f / m.d - 2, y1 = (c.canvas.height - m.f) / m.d + 2;
    const yP = BY1 + VERRE + 1;                  // dessus de la paillasse
    let g = c.createLinearGradient(0, y0, 0, yP);
    g.addColorStop(0, '#f7f9fb'); g.addColorStop(1, '#e6ecf0');
    c.fillStyle = g; c.fillRect(x0, y0, x1 - x0, yP - y0);
    c.strokeStyle = 'rgba(30,60,90,.05)'; c.lineWidth = 1;
    c.beginPath();
    for (let x = Math.floor(x0 / 70) * 70; x < x1; x += 70) { c.moveTo(x, y0); c.lineTo(x, yP); }
    for (let y = yP - 70; y > y0; y -= 70) { c.moveTo(x0, y); c.lineTo(x1, y); }
    c.stroke();
    g = c.createLinearGradient(0, yP, 0, yP + 14);
    g.addColorStop(0, '#d3dbe1'); g.addColorStop(1, '#b7c2cb');
    c.fillStyle = g; c.fillRect(x0, yP, x1 - x0, 14);
    g = c.createLinearGradient(0, yP + 14, 0, yP + 30);
    g.addColorStop(0, '#52606c'); g.addColorStop(1, '#3a4650');
    c.fillStyle = g; c.fillRect(x0, yP + 14, x1 - x0, 16);
    c.fillStyle = '#dde3e8'; c.fillRect(x0, yP + 30, x1 - x0, Math.max(0, y1 - yP - 30));
    // ombre du bac sur la paillasse
    c.save(); c.translate((BX0 + BX1) / 2, yP + 3); c.scale(1, 0.05);
    const R = (BX1 - BX0) / 2 + 40;
    g = c.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, 'rgba(20,35,50,.4)'); g.addColorStop(1, 'rgba(20,35,50,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill(); c.restore();
    // vitre du fond, au-dessus de l'eau, et son bord
    c.fillStyle = 'rgba(255,255,255,.4)'; c.fillRect(BX0, HAUT_BAC, BX1 - BX0, BY0 - HAUT_BAC);
    c.strokeStyle = 'rgba(90,120,140,.3)'; c.beginPath(); c.moveTo(BX0, HAUT_BAC + 6); c.lineTo(BX1, HAUT_BAC + 6); c.stroke();
  }

  // ---------- parois de verre, devant l'eau ----------
  function dessinerVerre() {
    const e = VERRE, xa = BX0 - e, xb = BX1 + e, yb = BY1 + e, yh = HAUT_BAC;
    const contour = () => { ctx.moveTo(xa, yh); ctx.lineTo(xa, yb - 9); ctx.quadraticCurveTo(xa, yb, xa + 9, yb); ctx.lineTo(xb - 9, yb); ctx.quadraticCurveTo(xb, yb, xb, yb - 9); ctx.lineTo(xb, yh); };
    ctx.save();
    ctx.fillStyle = 'rgba(188,218,232,.62)';
    ctx.beginPath(); contour(); ctx.lineTo(BX1, yh); ctx.lineTo(BX1, BY1); ctx.lineTo(BX0, BY1); ctx.lineTo(BX0, yh); ctx.closePath(); ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(55,85,105,.9)'; ctx.lineWidth = 1.6; ctx.beginPath(); contour(); ctx.stroke();
    ctx.strokeStyle = 'rgba(55,85,105,.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(BX0, yh); ctx.lineTo(BX0, BY1); ctx.lineTo(BX1, BY1); ctx.lineTo(BX1, yh); ctx.stroke();
    // tranche du verre en haut des parois
    ctx.fillStyle = 'rgba(236,247,252,.98)'; ctx.strokeStyle = 'rgba(55,85,105,.8)';
    for (const x of [xa, BX1]) { ctx.beginPath(); ctx.roundRect(x - 0.5, yh - 3, e + 1, 5, 2); ctx.fill(); ctx.stroke(); }
    // reflets
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(xa + 3.5, yh + 8); ctx.lineTo(xa + 3.5, yb - 12); ctx.moveTo(BX1 + 3.5, yh + 8); ctx.lineTo(BX1 + 3.5, yb - 12); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(xa + 14, yb - 3.5); ctx.lineTo(xb - 14, yb - 3.5); ctx.stroke();
    ctx.restore();
  }

  // ---------- surface de l'eau : ligne brillante, ménisque contre le verre, rides ----------
  function dessinerSurface() {
    const t = tAnim;
    let A = 0, xi = 0, A2 = 0, sens = 1;
    if (onde) {
      const A0 = onde.vite ? 3.4 : 2;
      A = onde.actif ? A0 : A0 * Math.exp(-(t - onde.fin) / 700);
      if (!onde.actif && A < 0.05) { onde = null; A = 0; } else xi = onde.x;
    }
    if (mode === 'vent' && image) { const f = +curVent.input.value; A2 = Math.abs(f) * 0.55; sens = Math.sign(f) || 1; }
    ctx.beginPath();
    for (let x = BX0; x <= BX1; x += 3) {
      let y = BY0;
      if (A) { const dd = Math.abs(x - xi); y += A * Math.exp(-dd / 110) * Math.sin(dd / 8 - t / 70); }
      if (A2) y += A2 * Math.sin(x / 16 - sens * t / 180);
      y -= 3 * (Math.exp(-(x - BX0) / 4) + Math.exp(-(BX1 - x) / 4));   // l'eau remonte un peu contre le verre
      if (x === BX0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.save(); ctx.translate(0, 1.9); ctx.strokeStyle = 'rgba(25,75,115,.5)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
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
    // traînées : foncées près du grain, de plus en plus pâles vers l'arrière (le sens du courant se lit d'un coup d'œil)
    ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    for (let j = 0; j < traces.plein - 1; j++) {
      ctx.strokeStyle = `rgba(20,33,61,${(0.55 * (1 - j / (LT - 1))).toFixed(3)})`;
      ctx.beginPath();
      for (let n = 0; n < NG; n++) {
        const a = (traces.pos - 1 - j + 2 * LT) % LT, b = (a - 1 + LT) % LT;
        const xa = traces.x[n * LT + a], xb = traces.x[n * LT + b];
        if (Math.abs(xa - xb) > 0.02) continue;
        ctx.moveTo(px(xa), pz(traces.z[n * LT + a])); ctx.lineTo(px(xb), pz(traces.z[n * LT + b]));
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#14213d';
    ctx.beginPath();
    for (let n = 0; n < NG; n++) { const x = px(g[2 * n]), y = pz(g[2 * n + 1]); ctx.moveTo(x + 1.9, y); ctx.arc(x, y, 1.9, 0, 6.3); }
    ctx.fill();
  }

  // endroit où tombe l'eau (m), comme le moteur le calcule
  function xEffectif(v) {
    const demi = v ? 0.026 : 0.0185;
    const x = xVerse == null ? 0.008 + demi : xVerse;
    return Math.max(0.008 + demi, Math.min(0.30 - 0.008 - demi, x));
  }
  // bécher, dans son propre repère (centre au milieu, y vers le bas)
  const GW = 64, GH = 88, EP = 3;
  const BEC = [-GW / 2 - 7, -GH / 2 - 4];                 // bec verseur, en haut à gauche
  const INT = [[-GW / 2 + EP, -GH / 2 + 2], [GW / 2 - EP, -GH / 2 + 2], [GW / 2 - EP, GH / 2 - EP], [-GW / 2 + EP, GH / 2 - EP]];
  const H_INT = GH - EP - 2, AIRE_PLEIN = (GW - 2 * EP) * 0.85 * H_INT;   // 400 mL : 85 % de la hauteur
  const tourner = (p, a) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
  function sousLigne(poly, yL) {       // partie du polygone sous y = yL
    const r = [];
    for (let i = 0; i < poly.length; i++) {
      const A = poly[i], B = poly[(i + 1) % poly.length], ia = A[1] >= yL, ib = B[1] >= yL;
      if (ia) r.push(A);
      if (ia !== ib) { const u = (yL - A[1]) / (B[1] - A[1]); r.push([A[0] + u * (B[0] - A[0]), yL]); }
    }
    return r;
  }
  function aire(p) { let a = 0; for (let i = 0; i < p.length; i++) { const A = p[i], B = p[(i + 1) % p.length]; a += A[0] * B[1] - B[0] * A[1]; } return Math.abs(a) / 2; }
  // eau du bécher : surface horizontale, même quand il penche. Penché pour verser, le bec est le point le
  // plus bas : on ne montre que l'eau qui coule vers lui, en nappe d'autant plus épaisse qu'il en reste.
  function liquide(ang, reste, verseEnCours) {
    const P = INT.map(p => tourner(p, ang));
    let lo = Math.min(...P.map(p => p[1])), hi = Math.max(...P.map(p => p[1]));
    const cible = reste * AIRE_PLEIN * (verseEnCours ? 0.2 : 1);
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (aire(sousLigne(P, m)) > cible) lo = m; else hi = m; }
    const yL = (lo + hi) / 2;
    return { poly: sousLigne(P, yL), yL };
  }
  function cheminBecher() {
    const w = GW / 2, h = GH / 2;
    ctx.moveTo(BEC[0], BEC[1]); ctx.quadraticCurveTo(-w - 1, -h - 1, -w, -h + 4);
    ctx.lineTo(-w, h - 6); ctx.quadraticCurveTo(-w, h, -w + 6, h); ctx.lineTo(w - 6, h); ctx.quadraticCurveTo(w, h, w, h - 6);
    ctx.lineTo(w, -h + 2); ctx.lineTo(w + 3, -h - 1);
  }
  function filetEau(S, E, w0, c, tt) {
    const C = [S[0] - 12, S[1] + 10], N = 14, G = [], D = [], M = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, v = 1 - u;
      const x = v * v * S[0] + 2 * v * u * C[0] + u * u * E[0], y = v * v * S[1] + 2 * v * u * C[1] + u * u * E[1];
      const dx = 2 * v * (C[0] - S[0]) + 2 * u * (E[0] - C[0]), dy = 2 * v * (C[1] - S[1]) + 2 * u * (E[1] - C[1]);
      const n = Math.hypot(dx, dy) || 1, w = w0 / 2 * (1 - 0.45 * u) * (1 + 0.06 * Math.sin(tt / 45 + i * 1.3));
      G.push([x - dy / n * w, y + dx / n * w]); D.push([x + dy / n * w, y - dx / n * w]); M.push([x - dy / n * w * 0.35, y + dx / n * w * 0.35]);
    }
    ctx.fillStyle = `rgba(${c},.92)`;
    ctx.beginPath(); ctx.moveTo(G[0][0], G[0][1]); for (const p of G) ctx.lineTo(p[0], p[1]); for (const p of D.reverse()) ctx.lineTo(p[0], p[1]); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = Math.max(1, w0 * 0.15); ctx.lineCap = 'round';
    ctx.beginPath(); M.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
    // gouttes qui rejaillissent à l'arrivée
    const dirs = [-1, -0.45, 0.4, 0.95, -0.75];
    dirs.forEach((dd, i) => {
      const p = (tt / 420 + i / dirs.length) % 1;
      const gx = E[0] + dd * p * (w0 > 8 ? 26 : 16), gy = BY0 - Math.sin(p * Math.PI) * (w0 > 8 ? 15 : 9);
      ctx.fillStyle = `rgba(${c},${(0.85 * (1 - p)).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(gx, gy, 2.4 * (1 - p) + 0.8, 0, 7); ctx.fill();
    });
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
    const X = px(g.x), c = COULEURS[g.couleur];
    if (!enCours) {
      // repère de l'endroit choisi, à la surface
      ctx.fillStyle = 'rgba(11,57,84,.75)';
      ctx.beginPath(); ctx.moveTo(X - 9, BY0 - 14); ctx.lineTo(X + 9, BY0 - 14); ctx.lineTo(X, BY0 - 3); ctx.closePath(); ctx.fill();
    }
    // position : droit au repos ; pendant qu'on verse, il se penche (de plus en plus en se vidant),
    // bec au-dessus du bord, et le filet tombe en X
    const repos = [X + 8, 88];
    let ang = 0, cx = repos[0], cy = repos[1], r = 0;
    if (enCours) {
      r = Math.min(1, Math.max(0, (t - departVerse) / 350));
      const a = -(2.0 + 0.4 * verse), b = tourner(BEC, a);
      ang = a * r; cx = repos[0] + (X + 16 - b[0] - repos[0]) * r; cy = repos[1] + (118 - b[1] - repos[1]) * r;
    }
    const plein = nbGob >= MAX_GOBELETS && !versementEnCours;
    const reste = plein ? 0 : 1 - verse;
    // le fond du verre, derrière l'eau
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
    ctx.fillStyle = 'rgba(225,240,248,.45)'; ctx.beginPath(); cheminBecher(); ctx.closePath(); ctx.fill();
    ctx.restore();
    // eau du bécher
    if (reste > 0.005) {
      const L = liquide(ang, reste, enCours);
      if (L.poly.length > 2) {
        ctx.save(); ctx.translate(cx, cy);
        ctx.fillStyle = `rgba(${c},.93)`;
        ctx.beginPath(); L.poly.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill();
        const surf = L.poly.filter(p => Math.abs(p[1] - L.yL) < 0.01).map(p => p[0]);
        if (surf.length >= 2) {
          ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(Math.min(...surf) + 1, L.yL + 1); ctx.lineTo(Math.max(...surf) - 1, L.yL + 1); ctx.stroke();
        }
        ctx.restore();
      }
    }
    // le verre du bécher et ses graduations
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
    ctx.strokeStyle = '#46576a'; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); cheminBecher(); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,55,65,.75)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let k = 1; k <= 8; k++) {
      const y = GH / 2 - EP - 0.85 * H_INT * k / 8;
      ctx.moveTo(GW / 2 - (k % 2 ? 11 : 18), y); ctx.lineTo(GW / 2 - 4, y);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(40,55,65,.85)'; ctx.font = '600 9px Segoe UI, sans-serif'; ctx.textAlign = 'right';
    for (const k of [4, 8]) ctx.fillText(String(k * 50), GW / 2 - 21, GH / 2 - EP - 0.85 * H_INT * k / 8 + 3);
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-GW / 2 + 6, -GH / 2 + 9); ctx.lineTo(-GW / 2 + 6, GH / 2 - 11); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(GW / 2 - 5, -GH / 2 + 9); ctx.lineTo(GW / 2 - 5, GH / 2 - 30); ctx.stroke();
    ctx.restore();
    // filet d'eau et rides à la surface
    if (enCours && r >= 1) {
      const b = tourner(BEC, ang);
      filetEau([cx + b[0], cy + b[1]], [X + Math.sin(tAnim / 80) * 1.5, BY0 + 2], g.vite ? 14 : 6, c, tAnim);
      onde = { x: X, vite: g.vite, actif: true, fin: tAnim };
    } else if (onde && onde.actif) { onde.actif = false; onde.fin = tAnim; }
    // encombrement du bécher (droit ou penché)
    const coins = [[-GW / 2 - 8, -GH / 2 - 5], [GW / 2 + 4, -GH / 2 - 5], [GW / 2 + 4, GH / 2], [-GW / 2 - 8, GH / 2]].map(p => tourner(p, ang));
    const gx0 = cx + Math.min(...coins.map(p => p[0])), gx1 = cx + Math.max(...coins.map(p => p[0]));
    const gy0 = cy + Math.min(...coins.map(p => p[1])), gy1 = cy + Math.max(...coins.map(p => p[1]));
    // cartouche du gobelet : il le suit, à sa droite, ou à sa gauche s'il n'y a pas la place ;
    // les étiquettes du thermomètre s'écartent ensuite de lui (voir dessinerThermometre)
    const l1 = 'Gobelet : 400 mL', l2 = g.T + ' °C' + (g.sale ? ', eau salée' : ''), l3 = 'Versés :';
    ctx.font = '600 17px Segoe UI, sans-serif';
    const w12 = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width);
    ctx.font = '14px Segoe UI, sans-serif';
    const w3 = ctx.measureText(l3).width;
    const lw = Math.max(w12, w3 + 8 + MAX_GOBELETS * 18) + 20;
    const Y0 = 40, HC = 76;
    // à droite du gobelet, sinon à gauche ; et de préférence pas à travers le tube du thermomètre
    const tbx = px(thermo.x), tbz = pz(thermo.z);
    const tube = x => x < tbx + 10 && x + lw > tbx - 10 && tbz - 150 < Y0 + HC && tbz > Y0;
    const tient = x => x >= 6 && x + lw <= LW - 6;
    const surGob = x => x < gx1 + 6 && x + lw > gx0 - 6;
    const xd = gx1 + 14, xg = gx0 - 14 - lw;
    // si le tube gêne des deux côtés : juste à côté du tube, du côté libre
    const xa = tbx < cx ? [tbx + 16, tbx - 16 - lw] : [tbx - 16 - lw, tbx + 16];
    // (sans « ?? », pour les navigateurs anciens)
    const premier = (...v) => v.find(e => e !== undefined);
    const ex = premier([xd, xg].find(x => tient(x) && !tube(x)),
      xa.find(x => tient(x) && !tube(x) && !surGob(x)),
      [xd, xg].find(tient), Math.max(6, Math.min(LW - 6 - lw, xd)));
    obstaclesGob = [{ x0: ex, x1: ex + lw, y0: Y0, y1: Y0 + HC }, { x0: gx0, x1: gx1, y0: gy0, y1: gy1 }];
    ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.strokeStyle = '#c3d0da'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(ex, Y0, lw, HC, 8); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1b2a35'; ctx.font = '600 17px Segoe UI, sans-serif';
    ctx.fillText(l1, ex + 10, Y0 + 22);
    ctx.fillText(l2, ex + 10, Y0 + 44);
    ctx.font = '14px Segoe UI, sans-serif'; ctx.fillStyle = '#5b6b78';
    ctx.fillText(l3, ex + 10, Y0 + 66);
    const xp = ex + 10 + w3 + 8 + 7;
    for (let i = 0; i < MAX_GOBELETS; i++) {
      const v = versees[i];
      ctx.beginPath(); ctx.arc(xp + i * 18, Y0 + 61, 6.5, 0, 7);
      ctx.fillStyle = v ? `rgb(${COULEURS[v]})` : '#fff'; ctx.fill();
      ctx.strokeStyle = v ? 'rgba(0,0,0,.3)' : '#9fb0bd'; ctx.lineWidth = 1.3; ctx.stroke();
    }
  }

  // ---------- étape du vent : lampe, glace, ventilateur, filets d'air ----------
  // la lampe chauffe la surface sur les 8 premiers cm, la glace refroidit les 5 derniers (voir bac-moteur.js)
  const LAMPE_X1 = px(0.08), GLACE_X0 = px(0.25);
  const xVentilo = f => f > 0 ? 370 : 600;      // le ventilateur se met du côté d'où vient le vent
  function cartoucheTexte(x, y, txt, centre) {
    ctx.font = '600 15px Segoe UI, sans-serif';
    const w = ctx.measureText(txt).width + 18, x0 = centre ? x - w / 2 : x;
    ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.strokeStyle = '#c3d0da'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(x0, y, w, 26, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1b2a35'; ctx.textAlign = 'left'; ctx.fillText(txt, x0 + 9, y + 18);
  }
  function dessinerLampe() {
    const cl = 184;
    // la lumière : un cône qui s'arrête à la surface (la couleur de l'eau donne sa température)
    const g = ctx.createLinearGradient(0, 84, 0, BY0);
    g.addColorStop(0, 'rgba(255,226,120,.5)'); g.addColorStop(1, 'rgba(255,236,160,.14)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(cl - 30, 84); ctx.lineTo(cl + 30, 84); ctx.lineTo(LAMPE_X1, BY0 - 2); ctx.lineTo(BX0, BY0 - 2); ctx.closePath(); ctx.fill();
    // pince sur le bord du bac, bras articulé
    ctx.strokeStyle = '#3d4b56'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(BX0 - 5, HAUT_BAC - 6); ctx.lineTo(92, 58); ctx.lineTo(cl - 6, 42); ctx.stroke();
    ctx.fillStyle = '#56656f';
    for (const [x, y] of [[92, 58], [cl - 6, 42]]) { ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#3d4b56'; ctx.beginPath(); ctx.roundRect(BX0 - 15, HAUT_BAC - 12, 22, 22, 4); ctx.fill();
    ctx.fillStyle = '#9fb0bd'; ctx.beginPath(); ctx.arc(BX0 - 4, HAUT_BAC - 1, 3, 0, 7); ctx.fill();
    // abat-jour et ampoule allumée
    const ga = ctx.createLinearGradient(cl - 34, 0, cl + 34, 0);
    ga.addColorStop(0, '#2f5d73'); ga.addColorStop(0.4, '#5b97b3'); ga.addColorStop(1, '#264b5d');
    ctx.fillStyle = ga; ctx.strokeStyle = '#1d3a48'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cl - 14, 42); ctx.quadraticCurveTo(cl, 33, cl + 14, 42); ctx.lineTo(cl + 33, 84); ctx.lineTo(cl - 33, 84); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,248,210,.98)'; ctx.beginPath(); ctx.ellipse(cl, 84, 30, 5, 0, 0, 7); ctx.fill();
  }
  function dessinerGlace() {
    const n = 4, l = (BX1 - GLACE_X0 - 4) / n, c = l - 7;
    for (let i = 0; i < n; i++) {
      const xc = GLACE_X0 + 2 + (i + 0.5) * l;
      const yc = BY0 + c * 0.2 + Math.sin(tAnim / 900 + i * 1.7) * 1.2 + (i % 2) * 2;   // flotte, en partie sous l'eau
      const surface = BY0 - yc;                                                        // niveau de l'eau, dans le repère du glaçon
      ctx.save(); ctx.translate(xc, yc); ctx.rotate(i % 2 ? -0.06 : 0.05);
      // sous l'eau : transparent, on voit l'eau froide qui se forme dessous
      ctx.fillStyle = 'rgba(240,250,255,.38)'; ctx.strokeStyle = 'rgba(105,155,188,.9)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.roundRect(-c / 2, -c / 2, c, c, 5); ctx.fill();
      // hors de l'eau : plus blanc
      ctx.save(); ctx.beginPath(); ctx.rect(-c, -c, 2 * c, surface + c); ctx.clip();
      ctx.fillStyle = 'rgba(248,253,255,.88)'; ctx.beginPath(); ctx.roundRect(-c / 2, -c / 2, c, c, 5); ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.roundRect(-c / 2, -c / 2, c, c, 5); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-c / 2 + 5, -c / 2 + 9); ctx.lineTo(-c / 2 + 5, c / 2 - 8); ctx.moveTo(-c / 2 + 9, -c / 2 + 5); ctx.lineTo(c / 2 - 10, -c / 2 + 5); ctx.stroke();
      ctx.restore();
    }
  }
  function dessinerVentilateur(f, t) {
    const xf = xVentilo(f), yf = 78, R = 30;
    ctx.strokeStyle = '#5b6b78'; ctx.lineWidth = 6; ctx.lineCap = 'butt';           // pied, qui passe derrière le bac
    ctx.beginPath(); ctx.moveTo(xf, yf + R); ctx.lineTo(xf, BY0 - 1); ctx.stroke();
    ctx.save(); ctx.translate(xf, yf);
    ctx.fillStyle = 'rgba(232,239,245,.92)'; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
    ctx.save(); ctx.rotate(t / 1000 * 7 * f);                                         // plus de vent, pales plus rapides
    ctx.fillStyle = '#7f98ab';
    for (let a = 0; a < 3; a++) { ctx.rotate(2 * Math.PI / 3); ctx.beginPath(); ctx.ellipse(0, -14, 8, 14, 0.35, 0, 7); ctx.fill(); }
    ctx.restore();
    ctx.strokeStyle = '#46576a'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(70,87,106,.55)'; ctx.lineWidth = 1;                        // cage
    ctx.beginPath(); ctx.arc(0, 0, R * 0.66, 0, 7); ctx.moveTo(R * 0.33, 0); ctx.arc(0, 0, R * 0.33, 0, 7);
    for (let a = 0; a < 8; a++) { const an = a * Math.PI / 4; ctx.moveTo(Math.cos(an) * 6, Math.sin(an) * 6); ctx.lineTo(Math.cos(an) * R, Math.sin(an) * R); }
    ctx.stroke();
    ctx.fillStyle = '#334'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill();
    ctx.restore();
  }
  // filets d'air : de la sortie du ventilateur au bout du bac, d'autant plus rapides que le vent est fort
  function dessinerFilets(f, t) {
    const s = Math.sign(f), F = Math.abs(f), xf = xVentilo(f);
    const xa = s > 0 ? xf + 36 : BX0 + 10, xb = s > 0 ? BX1 - 10 : xf - 36;
    const span = xb - xa, v = 70 * F, L = 46 + 14 * F, N = 8, seg = 8;
    ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    for (let n = 0; n < N; n++) {
      const y = 132 + (n % 4) * 9 + (n >= 4 ? 4 : 0);
      const p = (t / 1000 * v + n * (span + L) / N * 1.37) % (span + L);
      const tete = s > 0 ? xa + p : xb - p;
      const yy = x => y + Math.sin((x - s * t / 1000 * v) / 22 + n) * 1.6;
      for (let j = 0; j < seg; j++) {
        const x0 = tete - s * L * (1 - j / seg), x1 = tete - s * L * (1 - (j + 1) / seg);
        if (Math.min(x0, x1) < xa || Math.max(x0, x1) > xb) continue;
        ctx.strokeStyle = `rgba(45,85,118,${(0.9 * (j + 1) / seg).toFixed(3)})`;
        ctx.beginPath(); ctx.moveTo(x0, yy(x0)); ctx.lineTo(x1, yy(x1)); ctx.stroke();
      }
      if (tete >= xa + 8 && tete <= xb) {                                               // pointe de flèche
        ctx.strokeStyle = 'rgba(45,85,118,.9)';
        ctx.beginPath(); ctx.moveTo(tete - s * 7, yy(tete) - 5); ctx.lineTo(tete, yy(tete)); ctx.lineTo(tete - s * 7, yy(tete) + 5); ctx.stroke();
      }
    }
  }
  function dessinerVent() {
    if (mode !== 'vent' || !image) return;
    const f = +curVent.input.value, t = tAnim;
    if (caseLampe.input.checked) dessinerLampe();
    if (caseGlace.input.checked) dessinerGlace();
    if (f !== 0) { dessinerVentilateur(f, t); dessinerFilets(f, t); }
    if (caseLampe.input.checked) cartoucheTexte(60, 6, 'Lampe (tropiques)');
    if (caseGlace.input.checked) cartoucheTexte((GLACE_X0 + BX1) / 2, 88, 'Glace (pôle)', true);
    if (f !== 0) cartoucheTexte(xVentilo(f), 10, 'Ventilateur (vent)', true);
  }

  const DUREE_CLOISON = 1100, MONTEE = 420;
  const lisse = a => a * a * (3 - 2 * a);
  const montee = t => cloisonPartie ? MONTEE * lisse(Math.min(1, (t - anim) / DUREE_CLOISON)) : 0;
  // moment où le bas de la plaque quitte l'eau (calculé une fois)
  const aSortie = (() => { let lo = 0, hi = 1; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (MONTEE * lisse(m) < BY1 + 4 - BY0) lo = m; else hi = m; } return hi; })();
  function dessinerCloison(t) {
    if (mode !== 'cloison') return;
    const x = (BX0 + BX1) / 2, tc = cloisonPartie ? t - anim : 0;
    cloisonY = montee(t);
    const a = cloisonPartie ? Math.min(1, tc / DUREE_CLOISON) : 0;
    if (a < 1) {
      ctx.save();
      ctx.globalAlpha = a > 0.7 ? 1 - (a - 0.7) / 0.3 : 1;              // s'efface au-dessus du bac
      const y0 = BY0 - 50 - cloisonY, h = BY1 - BY0 + 54;
      const g = ctx.createLinearGradient(x - 7, 0, x + 7, 0);
      g.addColorStop(0, 'rgba(112,126,138,.95)'); g.addColorStop(0.4, 'rgba(214,222,228,.95)'); g.addColorStop(1, 'rgba(100,114,126,.95)');
      ctx.fillStyle = g; ctx.strokeStyle = '#4a5866'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(x - 7, y0, 14, h, 3); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x - 2, y0 + 6); ctx.lineTo(x - 2, y0 + h - 6); ctx.stroke();
      // poignée
      ctx.fillStyle = '#4f5d69';
      ctx.fillRect(x - 3, y0 - 12, 6, 13);
      ctx.beginPath(); ctx.roundRect(x - 20, y0 - 24, 40, 14, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.roundRect(x - 16, y0 - 22, 32, 4, 2); ctx.fill();
      ctx.restore();
    }
    // gouttes : elles se détachent du bas de la plaque quand il sort de l'eau, et retombent dans le bac
    if (cloisonPartie) {
      const ts = aSortie * DUREE_CLOISON;
      ctx.fillStyle = 'rgba(190,215,235,.95)'; ctx.strokeStyle = 'rgba(70,100,130,.6)'; ctx.lineWidth = 1;
      for (let k = 0; k < 5; k++) {
        const td = ts + 60 + k * 130, dt = (tc - td) / 1000;
        if (dt < 0) continue;
        const yb = BY1 + 4 - MONTEE * lisse(Math.min(1, td / DUREE_CLOISON));
        const y = yb + 4 + 0.5 * 2600 * dt * dt;
        if (y > BY0) continue;
        const xg = x + [-3, 2, -1, 4, 0][k];
        ctx.beginPath(); ctx.moveTo(xg, y - 6); ctx.quadraticCurveTo(xg + 3.6, y, xg, y + 3.2); ctx.quadraticCurveTo(xg - 3.6, y, xg, y - 6); ctx.fill(); ctx.stroke();
      }
    }
  }

  // étiquettes de départ (avant le retrait), légende des couleurs (après), repères « surface » et « fond »
  let zonesCloison = [];
  function pastilleTexte(x, y, couleurNom, txt) {
    ctx.fillStyle = `rgb(${COULEURS[couleurNom]})`; ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x + 7, y, 7, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1b2a35'; ctx.textAlign = 'left'; ctx.fillText(txt, x + 19, y + 5);
    return 19 + ctx.measureText(txt).width;
  }
  function dessinerReperesCloison(t) {
    zonesCloison = [];
    if (mode !== 'cloison') return;
    ctx.save();
    const tc = cloisonPartie ? t - anim : 0;
    // avant le retrait (et pendant la montée) : « Eau à 40 °C » de chaque côté, près des parois
    const fin = cloisonPartie ? 1 - Math.min(1, tc / 900) : 1;
    if (fin > 0) {
      ctx.globalAlpha = fin; ctx.font = '600 16px Segoe UI, sans-serif';
      for (const [nom, T0, gauche] of [[couleurG, TG, true], [couleurD, TD, false]]) {
        const txt = 'Eau à ' + T0 + ' °C', w = ctx.measureText(txt).width + 19 + 20, h = 30;
        const x0 = gauche ? BX0 + 16 : BX1 - 16 - w, y0 = BY0 - 42;
        ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = '#c3d0da'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 7); ctx.fill(); ctx.stroke();
        pastilleTexte(x0 + 10, y0 + h / 2, nom, txt);
        zonesCloison.push({ x0, x1: x0 + w, y0, y1: y0 + h });
      }
      ctx.globalAlpha = 1;
    }
    // après le retrait : la couleur dit d'où vient l'eau, pas sa température (c'est le thermomètre qui la donne)
    if (cloisonPartie && vue === 'colorant') {
      ctx.globalAlpha = Math.min(1, Math.max(0, (tc - 500) / 700));
      ctx.font = '600 15px Segoe UI, sans-serif';
      const debut = 'Couleur = eau de départ :', t1 = TG + ' °C', t2 = TD + ' °C';
      const w = ctx.measureText(debut).width + ctx.measureText(t1).width + ctx.measureText(t2).width + 2 * 19 + 52, h = 32;
      const x0 = BX0, y0 = 8;
      ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = '#c3d0da'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1b2a35'; ctx.textAlign = 'left'; ctx.fillText(debut, x0 + 12, y0 + 21);
      let x = x0 + 12 + ctx.measureText(debut).width + 12;
      x += pastilleTexte(x, y0 + h / 2, couleurG, t1) + 14;
      pastilleTexte(x, y0 + h / 2, couleurD, t2);
      zonesCloison.push({ x0, x1: x0 + w, y0, y1: y0 + h });
      ctx.globalAlpha = 1;
    }
    // repères de profondeur, contre la paroi gauche, dans l'eau : texte blanc cerné, lisible sur toutes les couleurs
    ctx.font = '700 14px Segoe UI, sans-serif'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
    for (const [txt, y] of [['surface', BY0 + 16], ['fond', BY1 - 12]]) {
      ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(BX0 + 2, y - 4); ctx.lineTo(BX0 + 12, y - 4); ctx.stroke();
      ctx.strokeStyle = 'rgba(15,25,40,.6)'; ctx.lineWidth = 3.5; ctx.strokeText(txt, BX0 + 16, y);
      ctx.fillStyle = '#fff'; ctx.fillText(txt, BX0 + 16, y);
    }
    ctx.restore();
  }

  function dessinerThermometre() {
    const bx = px(thermo.x), bz = pz(thermo.z);
    const haut = 150;
    const t = thermo.z <= 0.12 ? temperatureEn(thermo.x, thermo.z) : null;
    // la colonne monte et descend avec la température (0 à 60 °C, 2 px par degré), en douceur
    const cible = t == null ? 20 : t;
    tAff = tAff == null || fige ? cible : tAff + (cible - tAff) * 0.18;
    ctx.fillStyle = 'rgba(240,247,251,.96)'; ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.roundRect(bx - 7, bz - haut, 14, haut, 7); ctx.fill(); ctx.stroke();
    const y0 = bz - 18, yc = y0 - Math.max(0, Math.min(62, tAff)) * 2;
    ctx.fillStyle = '#c0392b'; ctx.fillRect(bx - 2.5, yc, 5, bz - yc);
    ctx.strokeStyle = 'rgba(40,55,65,.75)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let v = 0; v <= 60; v += 5) { const y = y0 - v * 2, L = v % 20 === 0 ? 3.8 : v % 10 === 0 ? 2.6 : 1.5; ctx.moveTo(bx + 6.5 - L, y); ctx.lineTo(bx + 6.5, y); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx - 4.6, bz - haut + 8); ctx.lineTo(bx - 4.6, bz - 16); ctx.stroke();
    const gb = ctx.createRadialGradient(bx - 3, bz - 3, 1, bx, bz, 10);
    gb.addColorStop(0, '#f08a7a'); gb.addColorStop(0.5, '#c0392b'); gb.addColorStop(1, '#8e2318');
    ctx.fillStyle = gb; ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(bx, bz, 10, 0, 7); ctx.fill(); ctx.stroke();
    // étiquette au-dessus du thermomètre
    const txt = t == null ? '--' : nombreFR(t) + ' °C';
    // les étiquettes du thermomètre prennent la première place libre : pas sur l'étiquette du gobelet
    // à éviter : le gobelet et son cartouche, la légende des températures
    const G = [...(mode === 'verser' ? obstaclesGob : []), ...zonesCloison];
    if (vue === 'temperature') G.push({ x0: 765, x1: 985, y0: 0, y1: 50 });
    if (mode === 'vent') {                                   // lampe, glace et ventilateur de l'étape du vent
      if (caseLampe.input.checked) G.push({ x0: 50, x1: 300, y0: 0, y1: 120 });
      if (caseGlace.input.checked) G.push({ x0: GLACE_X0, x1: BX1, y0: 84, y1: 196 });
      const f = +curVent.input.value;
      if (f !== 0) { const xf = xVentilo(f); G.push({ x0: xf - 80, x1: xf + 80, y0: 8, y1: 40 }, { x0: xf - 36, x1: xf + 36, y0: 40, y1: 112 }); }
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
    // échelle, sur le chant de la paillasse : jamais cachée par le gobelet ni par une étiquette
    const cm5 = 5 / 30 * (BX1 - BX0), ye = BY1 + VERRE + 23;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(BX1 - cm5, ye); ctx.lineTo(BX1, ye); ctx.moveTo(BX1 - cm5, ye - 5); ctx.lineTo(BX1 - cm5, ye + 5); ctx.moveTo(BX1, ye - 5); ctx.lineTo(BX1, ye + 5); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '600 14px Segoe UI, sans-serif'; ctx.textAlign = 'right'; ctx.fillText('5 cm', BX1 - cm5 - 10, ye + 5);
    ctx.font = '14px Segoe UI, sans-serif'; ctx.fillStyle = '#1b2a35';
    if (vue === 'temperature') {
      const x0 = 787, w = 176;
      ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.strokeStyle = '#c3d0da'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.roundRect(x0 - 20, 2, w + 40, 46, 7); ctx.fill(); ctx.stroke();
      for (let i = 0; i < w; i++) { const c = couleurT(i / w * 60); ctx.fillStyle = `rgb(${c})`; ctx.fillRect(x0 + i, 9, 1.5, 12); }
      ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1; ctx.strokeRect(x0, 9, w, 12);
      ctx.fillStyle = '#1b2a35'; ctx.font = '13px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      for (const v of [0, 20, 40, 60]) ctx.fillText(v + ' °C', x0 + v / 60 * w, 40);
    }
  }

  function dessiner(t) {
    sc.debut();
    if (!fige) tAnim = t;
    sc.fond('decor', dessinerDecor);
    if (rendreChamp()) {
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(fond, BX0, BY0, BX1 - BX0, BY1 - BY0);
    } else {
      ctx.fillStyle = `rgb(${EAU})`; ctx.fillRect(BX0, BY0, BX1 - BX0, BY1 - BY0);
      ctx.fillStyle = '#5b6b78'; ctx.font = '18px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Préparation du bac…', (BX0 + BX1) / 2, (BY0 + BY1) / 2);
    }
    dessinerGrains();
    dessinerSurface();
    dessinerVerre();
    dessinerCloison(t);
    dessinerReperesCloison(t);
    dessinerGobelet(t);
    dessinerVent();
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
      cancelAnimationFrame(raf); clearTimeout(minuteurCloison);
      if (worker) { worker.postMessage({ type: 'arret' }); worker.terminate(); }
      sc.arreter();
    },
  };
}
