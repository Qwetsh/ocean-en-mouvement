// Étape 2 des Cyclones (et bonus réchauffement) : faire naître un cyclone sur la carte.
//
// Règles (voir SOURCES.md) :
// - une perturbation ne grandit que sur l'océan, si l'eau atteint le seuil (26 °C) et à plus de
//   5° de latitude de l'équateur ;
// - elle se renforce vers une force maximale qui dépend de la température de l'eau
//   (formule de DeMaria et Kaplan, 1994) ;
// - sur une eau plus froide que le seuil, elle s'affaiblit ; sur terre, son vent baisse selon la
//   formule de Kaplan et DeMaria (1995) ;
// - trajet simplifié : vers l'ouest sous les tropiques, puis vers le nord-est.
// Bonus réchauffement : la mer est réchauffée partout de « delta » et le seuil monte d'autant ;
// la force maximale augmente d'environ 2,5 % par degré (pas le nombre de naissances).
import { canvasScene, curseur, bascule, nombreFR, plusOptions, couleurSST } from './ui.js?v=202612160700';
import { projection, hauteurPour, dessinerSST, dessinerTerres, sstMer, creerTestTerre, categorie } from './carte.js?v=202612160700';

const REG = { lon0: -100, lon1: 20, lat0: -25, lat1: 60 };

export function sceneCyclone({ zone, outils, extra, T, D, el, rechauffement }) {
  const LW = 1000, LH = Math.round(hauteurPour(REG, 1000));
  const P = projection(REG, 0, 0, LW, LH);
  const C = D.valeurs.cyclones;
  const grille = D.sst[9];
  let delta = 0, vitesseSim = 12;   // heures simulées par seconde
  let cyc = null;                    // cyclone en cours
  const anciens = [];                // trajets précédents
  const journal = el('tbody');
  const tableau = el('table', { class: 'journal' },
    el('thead', null, el('tr', null, el('th', null, 'Lieu'), el('th', null, 'Eau'), el('th', null, 'Force max.'), el('th', null, 'Devient'))), journal);
  tableau.hidden = true;

  const surTerre = creerTestTerre(D.terres);
  const eau = (lon, lat) => surTerre(lon, lat) ? null : sstMer(grille, lon, lat, delta);
  const seuil = () => C.seuil + delta;
  // avec le réchauffement, l'air se réchauffe aussi : la force maximale ne suit que l'écart à la normale,
  // plus environ 2,5 % par degré (Knutson et al. 2020 : environ + 5 % pour 2 °C)
  const kmhMax = (t) => 3.6 * (C.mpi.A + C.mpi.B * Math.exp(C.mpi.C * (t - delta - C.mpi.T0))) * (1 + C.rechauffement.parDegre * delta);

  if (rechauffement) {
    outils.append(curseur(el, { etiquette: 'Réchauffement des océans', min: 0, max: 3, pas: 0.5, valeur: 0,
      format: v => '+ ' + nombreFR(v, 1) + ' °C', onchange: v => { delta = v; } }));
    const btn = el('button', { class: 'btn principal' }, T('bouton.giec'));
    btn.addEventListener('click', () => {
      const f = el('div', { class: 'fenetre' });
      const boite = el('div', null,
        el('button', { class: 'fermer btn', style: 'position:absolute;right:8px;top:8px' }, 'Fermer'),
        el('h3', { style: 'margin:0 0 8px;color:#0b3954' }, T('bouton.giec')));
      boite.insertAdjacentHTML('beforeend', T('cyclones.4.giec').split('\n').map(l => '<p>' + l.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>') + '</p>').join(''));
      boite.append(el('p', { style: 'font-size:.85rem;color:#5b6b78' }, 'Source : GIEC, 6e rapport (2021), groupe 1, résumé pour les décideurs et chapitre 11.'));
      f.append(boite);
      f.addEventListener('click', (e) => { if (e.target === f || e.target.classList.contains('fermer')) f.remove(); });
      document.body.append(f);
    });
    outils.append(btn);
  }
  const opt = plusOptions(el, T);
  opt.boite.append(el('span', { class: 'etiquette' }, 'Vitesse'),
    bascule(el, [[12, 'x 1'], [36, 'x 3']], 12, v => { vitesseSim = v; }));
  const btnEffacer = el('button', { class: 'btn' }, 'Effacer les trajets');
  btnEffacer.addEventListener('click', () => { anciens.length = 0; cyc = null; vapeurs.length = 0; journal.innerHTML = ''; tableau.hidden = true; });
  opt.boite.append(btnEffacer);
  outils.append(opt.bouton, opt.boite);

  // ce que devient la perturbation, en gros dans le panneau (en plus de la bulle sur la carte).
  // On dit ce que l'on voit, jamais pourquoi : les causes sont dans la correction.
  const etat = el('div', { class: 'etat-cyclone attente' }, T('cyclones.etat.attente'));
  let etatTexte = '';
  function majEtat() {
    const txt = cyc ? (cyc.nomLieu ? cyc.nomLieu + ' : ' : '') + cyc.message : T('cyclones.etat.attente');
    const cls = 'etat-cyclone' + (!cyc ? ' attente' : cyc.raison || cyc.etat === 'faiblit' || cyc.etat === 'fini' ? ' non' : '');
    if (txt === etatTexte && etat.className === cls) return;
    etatTexte = txt; etat.textContent = txt; etat.className = cls;
  }
  const sansEssai = el('p', { class: 'sans-essai' }, 'Aucun essai pour l\'instant.');
  extra.append(etat, el('h3', { class: 'titre-essais' }, 'Tes essais'), sansEssai, tableau);

  function poser(lon, lat, nomLieu) {
    if (cyc && !cyc.fini) finir(cyc, 'interrompu');
    const t = eau(lon, lat);
    let raison = null;
    if (t == null) raison = 'terre';
    else if (Math.abs(lat) < C.latMin) raison = 'equateur';
    else if (t < seuil()) raison = 'froid';
    cyc = {
      lon, lat, V: 45, heures: 0, heuresTerre: 0, surTerre: t == null, raison, depart: { lon, lat, t },
      trace: [[lon, lat, 45]], Vmax: 45, fini: false, nomLieu: nomLieu || null, tEau: t, anim: nouvelleAnim(),
    };
    changer(cyc, raison ? 'disparait' : 'grandit');
  }
  function changer(c, e) { c.etat = e; c.message = T('cyclones.etat.' + e); }

  function finir(c, pourquoi) {
    c.fini = true;
    c.anim.fin = c.anim.t;
    if (c.raison) changer(c, 'disparait');
    else if (pourquoi === 'sorti') changer(c, 'sorti');
    else if (pourquoi === 'interrompu') { c.etat = 'interrompu'; c.message = 'Essai interrompu.'; }
    else changer(c, 'fini');
    anciens.push(c);
    const d = c.depart;
    // une ligne par essai : le lieu, l'eau (ou « sur terre »), la force maximale, ce que devient la perturbation
    const coord = Math.abs(d.lat).toFixed(0) + '° ' + (d.lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(d.lon).toFixed(0) + '° ' + (d.lon >= 0 ? 'E' : 'O');
    const lieu = c.nomLieu ? c.nomLieu : coord;
    const eau = d.t == null ? 'sur terre' : nombreFR(d.t) + ' °C' + (delta ? ' (+ ' + nombreFR(delta, 1) + ')' : '');
    const cat = categorie(c.Vmax);
    // un essai interrompu (clic ailleurs avant la fin) n'a pas de force maximale : la ligne le dit
    const coupe = pourquoi === 'interrompu' && !c.raison;
    const res = coupe ? 'essai interrompu' : c.raison ? 'ne grandit pas, disparaît' : cat.n >= 1 ? 'cyclone de catégorie ' + cat.n : cat.nom.toLowerCase();
    const ligne = el('tr', { class: coupe ? 'interrompu' : '' }, el('td', null, el('strong', null, lieu)), el('td', null, eau),
      el('td', null, coupe ? '—' : el('strong', null, Math.round(c.Vmax) + ' km/h')), el('td', null, res));
    journal.prepend(ligne);
    tableau.hidden = false; sansEssai.hidden = true;
  }

  // une heure de vie
  function heure(c) {
    const la = Math.abs(c.lat), s = Math.min(1, Math.max(0, (la - 20) / 12));
    const sm = s * s * (3 - 2 * s);
    const u = -20 * (1 - sm) + 26 * sm, v = (6 + 10 * sm) * Math.sign(c.lat || 1);   // km/h
    c.lon += u / (111 * Math.cos(c.lat * Math.PI / 180)); c.lat += v / 111;
    const t = eau(c.lon, c.lat);
    const terre = t == null;
    if (c.raison) {
      c.V = Math.max(0, c.V - 0.5);                       // la perturbation s'efface
    } else if (terre) {
      if (!c.surTerre) c.V *= C.terre.R;                  // arrivée sur la côte
      const Vb = C.terre.Vb_kt * 1.852;
      c.V = Vb + (c.V - Vb) * Math.exp(-C.terre.alpha_h);
      c.heuresTerre++;
    } else if (Math.abs(c.lat) < C.latMin) {
      c.V -= c.V / 24;
    } else if (t >= seuil()) {
      c.V += (kmhMax(t) - c.V) / 36;
    } else {
      c.V -= c.V / 30;
    }
    if (!c.raison) {
      changer(c, terre || t < seuil() || Math.abs(c.lat) < C.latMin ? 'faiblit' : c.V > c.Vmax - 1 ? 'grandit' : 'garde');
    }
    c.surTerre = terre;
    c.heures++;
    c.Vmax = Math.max(c.Vmax, c.V);
    c.trace.push([c.lon, c.lat, c.V]);
    if (c.raison && c.V < 20) return finir(c, 'dissipe');
    if (!c.raison && (c.V < 40 || c.heuresTerre > 60 || (terre && c.V < 58 && c.heuresTerre > 24))) return finir(c, 'dissipe');
    if (c.lon < REG.lon0 || c.lon > REG.lon1 || c.lat < REG.lat0 || c.lat > REG.lat1 || c.heures > 24 * 16) return finir(c, 'sorti');
  }

  const sc = canvasScene(zone, LW, LH, null);
  const ctx = sc.ctx;
  const POLICE = 'Segoe UI, sans-serif';

  function cartouche(c, x, y, w, h, bord = '#c3d0da') {
    c.fillStyle = 'rgba(255,255,255,.95)'; c.strokeStyle = bord; c.lineWidth = 1.5;
    c.beginPath(); c.roundRect(x, y, w, h, 8); c.fill(); c.stroke();
  }

  // ---------- fond fixe : eau, terres adoucies aux côtes ombrées, quadrillage lisible, cadre ----------
  function dessinerFond(c) {
    dessinerSST(c, P, grille, delta);
    const gr = c.createLinearGradient(0, 0, 0, LH);
    gr.addColorStop(0, '#e2ddd0'); gr.addColorStop(1, '#cfc7b2');
    c.save(); c.shadowColor = 'rgba(0,30,60,.45)'; c.shadowBlur = 7; c.shadowOffsetX = 1.5; c.shadowOffsetY = 2;
    dessinerTerres(c, P, D.terres, gr);
    c.restore();
    // quadrillage tous les 10° ; étiquettes de latitude assez grandes pour être lues à 1366 x 650
    c.save();
    c.strokeStyle = 'rgba(30,40,50,.22)'; c.lineWidth = 1;
    c.beginPath();
    for (let la = -20; la <= REG.lat1; la += 10) { c.moveTo(0, P.py(la)); c.lineTo(LW, P.py(la)); }
    for (let lo = -100; lo <= REG.lon1; lo += 10) { c.moveTo(P.px(lo), 0); c.lineTo(P.px(lo), LH); }
    c.stroke();
    c.font = '600 20px ' + POLICE; c.textAlign = 'left';
    for (let la = -20; la <= REG.lat1; la += 10) {
      const y = P.py(la);
      if (y < 24 || y > LH - 6) continue;
      const t = la === 0 ? '0°' : Math.abs(la) + '° ' + (la > 0 ? 'N' : 'S');
      const xl = y < 216 ? 260 : 3;            // sous le cadran : à sa droite
      c.fillStyle = 'rgba(255,255,255,.82)'; c.beginPath(); c.roundRect(xl, y - 24, c.measureText(t).width + 10, 22, 4); c.fill();
      c.fillStyle = '#1b2a35'; c.fillText(t, xl + 5, y - 6);
    }
    // équateur
    c.strokeStyle = 'rgba(160,20,20,.8)'; c.lineWidth = 2.5; c.setLineDash([10, 7]);
    c.beginPath(); c.moveTo(0, P.py(0)); c.lineTo(LW, P.py(0)); c.stroke(); c.setLineDash([]);
    c.font = '700 20px ' + POLICE;
    const te = 'équateur', we = c.measureText(te).width;
    c.fillStyle = 'rgba(255,255,255,.82)'; c.beginPath(); c.roundRect(58, P.py(0) - 24, we + 12, 22, 4); c.fill();
    c.fillStyle = '#a01414'; c.fillText(te, 64, P.py(0) - 7);
    c.restore();
    c.strokeStyle = 'rgba(11,57,84,.55)'; c.lineWidth = 2; c.strokeRect(1, 1, LW - 2, LH - 2);
  }

  // ---------- trajets : un liseré sombre sous la couleur de la catégorie, pour se voir sur l'eau chaude ----------
  function dessinerTrace(c, actif) {
    const tr = c.trace, w = actif ? 5.5 : 4;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (tr.length > 1) {
      ctx.beginPath(); ctx.moveTo(P.px(tr[0][0]), P.py(tr[0][1]));
      for (let k = 1; k < tr.length; k++) ctx.lineTo(P.px(tr[k][0]), P.py(tr[k][1]));
      ctx.strokeStyle = actif ? 'rgba(12,22,32,.6)' : 'rgba(12,22,32,.38)'; ctx.lineWidth = w + 4; ctx.stroke();
      // couleur par tronçons de même catégorie
      if (!actif) ctx.globalAlpha = 0.72;
      ctx.lineWidth = w;
      let k = 1;
      while (k < tr.length) {
        const col = c.raison ? '#a7b0b7' : categorie(tr[k][2]).couleur;
        ctx.beginPath(); ctx.moveTo(P.px(tr[k - 1][0]), P.py(tr[k - 1][1]));
        while (k < tr.length && (c.raison || categorie(tr[k][2]).couleur === col)) { ctx.lineTo(P.px(tr[k][0]), P.py(tr[k][1])); k++; }
        ctx.strokeStyle = col; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // point de départ
    const d = c.depart;
    ctx.fillStyle = '#16232e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(P.px(d.lon), P.py(d.lat), 5, 0, 7); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // ---------- la naissance du cyclone, vue d'en haut ----------
  // 1. amas orageux : des nuages d'orage apparaissent un à un et bouillonnent sur place ;
  // 2. organisation : si la perturbation grandit, ils glissent vers le centre, s'étirent et se mettent à tourner ;
  // 3. cyclone : masse centrale, quatre bandes aux bords effilochés, ombre sur la mer, œil dès la catégorie 1 ;
  // 4. fin de vie : les bandes se défont, les nuages s'écartent et s'effacent.
  // Sens de rotation vu d'en haut : antihoraire dans l'hémisphère Nord, horaire dans l'hémisphère Sud ;
  // les bandes « traînent » : en s'éloignant du centre, elles s'enroulent à l'opposé du sens de rotation.
  // Une perturbation qui ne grandit pas ne s'organise jamais : elle fond (eau froide, terre) ou bouillonne
  // sur place sans tourner (équateur), comme le dit le calcul. L'animation ne change ni le calcul ni sa durée.
  const bruit = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const borne = (v) => Math.min(1, Math.max(0, v));
  const lisse = (v) => { v = borne(v); return v * v * (3 - 2 * v); };
  const DISSIP = 1.8;                                   // secondes pour qu'un essai fini s'efface
  const rayon = (V) => 24 + Math.max(0, V) / 4.5;       // rayon de la masse nuageuse (unités de la carte)
  const rond = (x, y, r) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 2 * Math.PI); };

  function nouvelleAnim() {
    const g = Math.random() * 100;
    const amas = [];
    for (let k = 0; k < 11; k++) amas.push({
      r0: k === 0 ? 0.08 : 0.28 + 0.68 * bruit(g, k), th: k * 2.4 + 0.8 * bruit(g, k + 50),
      s: 0.2 + 0.15 * bruit(g, k + 99), tApp: 0.07 * k + 0.1 * bruit(g, k + 7), ph: 6.3 * bruit(g, k + 3),
    });
    return { t: 0, rot: 0, org: 0, oeil: 0, fin: null, g, amas };
  }

  // le nuage est dessiné opaque sur un calque à part, puis posé d'un coup sur la carte avec son ombre :
  // transparence et ombre restent unies, sans « perles » là où les formes se chevauchent
  const calque = document.createElement('canvas'), cq = calque.getContext('2d');

  function dessinerNuage(c, dt) {
    const A = c.anim, t = A.t;
    const x = P.px(c.lon), y = P.py(c.lat), V = Math.max(0, c.V), h = c.lat >= 0 ? 1 : -1;
    const fin = A.fin == null ? 0 : lisse((t - A.fin) / DISSIP);
    // organisation : nulle pour une perturbation qui ne grandit pas ; sinon elle suit le vent, après la phase d'amas
    const cible = c.raison ? 0 : lisse((V - 48) / 80) * lisse((t - 0.6) / 1.4);
    A.org += (cible * (1 - fin) - A.org) * Math.min(1, dt * 2.5);
    A.oeil += ((!c.raison && A.fin == null && categorie(V).n >= 1 ? 1 : 0) - A.oeil) * Math.min(1, dt * 1.5);
    const org = A.org, tourne = c.raison !== 'equateur';
    A.rot += (tourne ? (0.35 + 1.4 * org) * (1 + V / 200) : 0) * dt;
    let vie = 1, taille = 1;
    if (c.raison === 'equateur') vie = borne((V - 20) / 10);
    else if (c.raison) { const f = borne((V - 20) / 25); vie = 0.3 + 0.7 * f; taille = 0.45 + 0.55 * f; }
    vie *= 1 - fin;
    if (vie < 0.01) return;
    const R = rayon(V), ec = 1 + 0.6 * fin, rot = -h * A.rot;
    // les nuages d'orage : trois lobes chacun ; en s'organisant, ils glissent vers le centre, s'étirent et rapetissent
    const lobes = [];
    for (const p of A.amas) {
      const app = lisse((t - p.tApp) / 0.35);
      const s = R * p.s * app * taille * (1 - 0.8 * org) * (1 + 0.12 * Math.sin(t * 3.2 + p.ph));
      if (s < 0.5) continue;
      const r = R * p.r0 * (1 - 0.4 * org) * ec, a = p.th + rot;
      let px = r * Math.cos(a), py = r * Math.sin(a);
      if (!tourne) { px += R * 0.05 * Math.sin(t * 0.9 + p.ph); py += R * 0.04 * Math.cos(t * 0.7 + p.ph); }
      const e = 1 + 1.3 * org;
      for (let j = 0; j < 3; j++) {
        const d = j ? s * 0.5 : 0, la = p.ph + j * 2.1, sj = s * (j ? 0.7 : 1);
        lobes.push([px + d * Math.cos(la), py + d * Math.sin(la), sj * e, sj / Math.sqrt(e), a + Math.PI / 2]);
      }
    }
    // les bandes : des rubans en spirale qui s'amincissent vers l'extérieur, aux bords bosselés et effilochés
    const bandes = [], bosses = [];
    const ob = lisse(org * 1.4);
    if (ob > 0.02) {
      const K = h * (2 + 1.4 * org), N = 30;
      for (let b = 0; b < 4; b++) {
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const u = i / N, n1 = bruit(A.g + b, i);
          const r = R * (0.3 + 0.95 * u) * ec * (0.6 + 0.4 * org);
          const a = rot + b * Math.PI / 2 + K * u + (n1 - 0.5) * 0.06;
          pts.push([r * Math.cos(a), r * Math.sin(a), R * (0.34 - 0.25 * u) * ob * (0.9 + 0.2 * n1)]);
        }
        bandes.push(pts);
        for (let i = 1; i < N; i += 2) {
          const [x0, y0, w] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0) || 1;
          const nx = -(y1 - y0) / L, ny = (x1 - x0) / L, n2 = bruit(A.g + b, i + 40), cote = (i >> 1) % 2 ? 1 : -1;
          const d = w * 0.5 * (0.6 + 0.4 * n2) * cote;
          bosses.push([x0 + nx * d, y0 + ny * d, w * (0.22 + 0.16 * n2)]);
        }
      }
    }
    const rc = R * (0.3 + 0.14 * org) * lisse(org * 1.6);                                   // masse centrale
    const re = R * (0.055 + 0.016 * Math.max(1, categorie(V).n)) * A.oeil;                  // œil
    // calque, en pixels de l'écran
    const m = ctx.getTransform().a || 1, RM = R * 1.6 * ec, cote = Math.ceil(2 * RM * m);
    if (calque.width < cote) { calque.width = cote; calque.height = cote; }
    cq.setTransform(1, 0, 0, 1, 0, 0); cq.globalCompositeOperation = 'source-over';
    cq.clearRect(0, 0, calque.width, calque.height);
    cq.setTransform(m, 0, 0, m, RM * m, RM * m);
    cq.lineCap = 'round'; cq.lineJoin = 'round';
    // trois couches : liseré sombre, corps gris clair, reflet blanc décalé vers le haut à gauche (relief)
    const couche = (coul, plus, reflet) => {
      cq.fillStyle = coul; cq.strokeStyle = coul;
      cq.beginPath();
      for (const [px, py, rx, ry, a] of lobes) {
        let X = px, Y = py, Rx = rx + plus, Ry = ry + plus;
        if (reflet) { const k = Math.min(rx, ry); X -= 0.2 * k; Y -= 0.25 * k; Rx = rx * 0.7; Ry = ry * 0.7; }
        cq.moveTo(X + Rx * Math.cos(a), Y + Rx * Math.sin(a)); cq.ellipse(X, Y, Rx, Ry, a, 0, 2 * Math.PI);
      }
      if (!reflet) {
        for (const [X, Y, r] of bosses) { cq.moveTo(X + r + plus, Y); cq.arc(X, Y, r + plus, 0, 2 * Math.PI); }
        if (rc > 0.5) { cq.moveTo(rc + plus, 0); cq.arc(0, 0, rc + plus, 0, 2 * Math.PI); }
      }
      cq.fill();
      // chaque bande par tronçons de quatre segments d'une même épaisseur (moins de traits à dessiner)
      for (const pts of bandes) for (let i = 1; i < pts.length; i += 4) {
        const j = Math.min(pts.length - 1, i + 3), w = pts[(i + j) >> 1][2];
        if (w < 0.6) continue;
        const dx = reflet ? -0.14 * w : 0, dy = reflet ? -0.18 * w : 0;
        cq.lineWidth = reflet ? w * 0.45 : w + 2 * plus;
        cq.beginPath(); cq.moveTo(pts[i - 1][0] + dx, pts[i - 1][1] + dy);
        for (let k = i; k <= j; k++) cq.lineTo(pts[k][0] + dx, pts[k][1] + dy);
        cq.stroke();
      }
    };
    couche('#6e8396', 1.6, false);
    couche('#dfe6ed', 0, false);
    couche('#ffffff', 0, true);
    // masse centrale, plus blanche au centre, et stries qui tournent
    if (rc > 0.5) {
      const g = cq.createRadialGradient(0, 0, 0, 0, 0, rc);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#f6f9fb'); g.addColorStop(1, '#dfe6ed');
      cq.fillStyle = g; cq.beginPath(); cq.arc(0, 0, rc, 0, 2 * Math.PI); cq.fill();
      cq.strokeStyle = 'rgba(170,188,205,.8)'; cq.lineWidth = Math.max(1.2, R * 0.03);
      for (let j = 0; j < 3; j++) {
        const rr = re + (rc - re) * (0.5 + 0.16 * j), a0 = rot * 1.3 + j * 2.1;
        cq.beginPath(); cq.arc(0, 0, rr, a0, a0 + h * 1.1, h < 0); cq.stroke();
      }
    }
    // l'œil s'ouvre sur la mer, bordé d'un anneau de nuages brillant
    if (re > 0.8) {
      cq.globalCompositeOperation = 'destination-out';
      const g = cq.createRadialGradient(0, 0, 0, 0, 0, re * 1.15);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.8, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      cq.fillStyle = g; cq.beginPath(); cq.arc(0, 0, re * 1.15, 0, 2 * Math.PI); cq.fill();
      cq.globalCompositeOperation = 'source-over';
      cq.strokeStyle = 'rgba(80,100,120,.75)'; cq.lineWidth = 1.4; cq.beginPath(); cq.arc(0, 0, re * 1.05, 0, 2 * Math.PI); cq.stroke();
      cq.strokeStyle = '#ffffff'; cq.lineWidth = re * 0.55; cq.beginPath(); cq.arc(0, 0, re * 1.05 + re * 0.4, 0, 2 * Math.PI); cq.stroke();
    }
    // les bouts des bandes pâlissent
    cq.globalCompositeOperation = 'destination-out';
    const f = cq.createRadialGradient(0, 0, R * 0.95 * ec, 0, 0, RM);
    f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,.9)');
    cq.fillStyle = f; cq.fillRect(-RM, -RM, 2 * RM, 2 * RM);
    cq.globalCompositeOperation = 'source-over';
    // posé sur la carte avec son ombre portée sur la mer
    ctx.save();
    ctx.globalAlpha = vie;
    ctx.shadowColor = 'rgba(8,20,35,.42)'; ctx.shadowBlur = R * 0.12 * m; ctx.shadowOffsetX = R * 0.1 * m; ctx.shadowOffsetY = R * 0.14 * m;
    ctx.drawImage(calque, 0, 0, cote, cote, x - RM, y - RM, 2 * RM, 2 * RM);
    ctx.restore();
  }

  // ---------- vapeur d'eau : de fines volutes montent de la mer autour de la perturbation ----------
  // plus nombreuses sur une eau plus chaude, aucune sur terre (il y en a aussi à l'équateur)
  const vapeurs = [];
  function majVapeurs(dt) {
    if (cyc && !cyc.fini) {
      const R = rayon(cyc.V), cx = P.px(cyc.lon), cy = P.py(cyc.lat);
      for (let k = Math.floor(40 * dt + Math.random()); k > 0; k--) {
        const a = Math.random() * 2 * Math.PI, r = R * (0.7 + 1.5 * Math.random());
        const X = cx + r * Math.cos(a), Y = cy + r * Math.sin(a);
        if (!P.dedans(X, Y)) continue;
        const T = eau(P.lon(X), P.lat(Y));
        if (T != null && Math.random() < borne((T - 23) / 6)) vapeurs.push({ x: X, y: Y, t: 0, vie: 1.1 + 0.5 * Math.random(), ph: Math.random() * 6.3 });
      }
    }
    for (const v of vapeurs) v.t += dt;
    for (let i = vapeurs.length - 1; i >= 0; i--) if (vapeurs[i].t >= vapeurs[i].vie) vapeurs.splice(i, 1);
  }
  function dessinerVapeurs() {
    if (!vapeurs.length) return;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const v of vapeurs) {
      const k = v.t / v.vie, a = 0.85 * Math.sin(Math.PI * k), y0 = v.y - 24 * k;
      ctx.beginPath();
      for (let j = 0; j <= 5; j++) { const X = v.x + 2.8 * Math.sin(v.ph + j * 1.1 + v.t * 5), Y = y0 - j * 3.2; j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.strokeStyle = `rgba(110,45,15,${0.3 * a})`; ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- vue en coupe, dans un encart sur le Sahara, là où aucun trajet ne passe ----------
  // Ce que l'on voit, sans en donner la cause : la mer et sa température, la vapeur qui monte, les nuages
  // d'orage qui grandissent en tours ; pour un cyclone formé, l'œil, l'air qui monte et l'air qui tourne.
  const COUPE = { w: 300, h: 244 };
  let rectCoupe = null;
  function dessinerCoupe(c) {
    rectCoupe = null;
    const A = c && c.anim;
    if (!A) return;
    const fin = A.fin == null ? 0 : lisse((A.t - A.fin) / DISSIP);
    const alpha = lisse(A.t / 0.4) * (1 - fin);
    if (alpha < 0.01) return;
    const { w, h } = COUPE;
    const bx = P.px(-17.2);
    let by = P.py(33);
    const dx = P.px(c.depart.lon), dy = P.py(c.depart.lat);
    if (dx > bx - 40 && dy > by - 40 && dy < by + h + 40) by = LH - h - 10;   // essai lancé sur le Sahara : encart plus bas
    rectCoupe = [bx, by, w, h];
    const V = Math.max(0, c.V), t = A.t, hem = c.lat >= 0 ? 1 : -1, org = A.org, oeil = A.oeil;
    const T = c.raison ? c.tEau : eau(c.lon, c.lat);
    const pv = T == null ? 0 : borne((T - 23) / 6);
    ctx.save(); ctx.globalAlpha = alpha;
    cartouche(ctx, bx, by, w, h, '#8a9aa6');
    ctx.fillStyle = '#0b3954'; ctx.font = '700 20px ' + POLICE; ctx.textAlign = 'left';
    ctx.fillText('Vue en coupe', bx + 10, by + 24);
    const ax = bx + 8, ay = by + 33, aw = w - 16, ah = h - 33 - 34, mer = ay + ah - 30, xc = ax + aw / 2, base = mer - 20;
    const Hmax = base - ay - 12;
    // légende, sous le dessin
    const ly = by + h - 12;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgb(55,105,155)'; ctx.lineWidth = 2; ctx.beginPath();
    for (let j = 0; j <= 5; j++) { const X = bx + 16 + 2.4 * Math.sin(j * 1.3), Y = ly + 2 - j * 3.2; j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke();
    ctx.fillStyle = '#1b2a35'; ctx.font = '600 17px ' + POLICE; ctx.fillText("vapeur d'eau", bx + 26, ly);
    const lx = bx + 26 + ctx.measureText("vapeur d'eau").width + 20;
    ctx.strokeStyle = '#c2410c'; ctx.lineWidth = 2.6;
    for (const dyc of [0, -7]) { ctx.beginPath(); ctx.moveTo(lx - 6, ly - 2 + dyc); ctx.lineTo(lx, ly - 8 + dyc); ctx.lineTo(lx + 6, ly - 2 + dyc); ctx.stroke(); }
    ctx.fillText('air qui monte', lx + 12, ly);
    // dessin
    ctx.save(); ctx.beginPath(); ctx.roundRect(ax, ay, aw, ah, 5); ctx.clip();
    const ciel = ctx.createLinearGradient(0, ay, 0, mer); ciel.addColorStop(0, '#c6daeb'); ciel.addColorStop(1, '#eef4f9');
    ctx.fillStyle = ciel; ctx.fillRect(ax, ay, aw, mer - ay);
    ctx.fillStyle = T == null ? '#cfc7b2' : `rgb(${couleurSST(T)})`; ctx.fillRect(ax, mer, aw, ay + ah - mer);
    ctx.strokeStyle = T == null ? '#a89f86' : 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let X = ax; X <= ax + aw + 4; X += 4) { const Y = mer + (T == null ? 0 : 1.5 * Math.sin(X / 7 + t * 3)); X === ax ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y); }
    ctx.stroke();
    // vapeur qui monte de la mer
    ctx.lineWidth = 1.8;
    for (let k = 0, nv = Math.round(18 * pv); k < nv; k++) {
      const ph = (t * 0.5 + bruit(k, 1)) % 1, x0 = ax + 10 + bruit(k, 2) * (aw - 20), y0 = mer - 3 - ph * (mer - ay) * 0.45;
      ctx.strokeStyle = `rgba(55,105,155,${0.85 * Math.sin(Math.PI * ph)})`; ctx.beginPath();
      for (let j = 0; j <= 4; j++) { const X = x0 + 2.4 * Math.sin(k + j * 1.3 + t * 4), Y = y0 - j * 3; j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke();
    }
    // les nuages d'orage : des boules qui se chevauchent largement, pour un bord bosselé et continu
    const equateur = c.raison === 'equateur';
    const grow = c.raison && !equateur ? lisse(t / 0.8) * borne((V - 20) / 25) : lisse(t / 1.2);
    const tour = (L, X, H, lg, id) => {
      if (H < 4) return;
      const pas = lg * 0.3;
      for (let yy = 0, j = 0; yy <= H; yy += pas, j++) {
        const r = lg * 0.5 * (0.85 + 0.2 * bruit(id, j)) * (1 + 0.06 * Math.sin(t * 2.4 + j + id));
        L.push([X + (bruit(id, j + 9) - 0.5) * lg * 0.3, base - yy, r]);
        if (j % 2 === 0) L.push([X + (bruit(id, j + 20) > 0.5 ? 1 : -1) * lg * 0.36, base - yy - pas * 0.5, r * 0.62]);
      }
      if (H > Hmax * 0.55) for (let k = -2; k <= 2; k++) L.push([X + k * lg * 0.42, base - H + 2, lg * 0.3]);   // le sommet s'étale
    };
    // dix tours qui glissent d'une disposition à l'autre :
    // - amas : éparses, de hauteurs variées, qui bouillonnent (hautes à l'équateur, petites et fondantes sur eau froide ou sur terre) ;
    // - cyclone : de chaque côté de l'œil, un mur de nuages très haut, puis des bandes plus basses séparées par des trouées,
    //   et au sommet une enclume qui s'étale vers l'extérieur
    const n = Math.max(1, categorie(V).n), e = (5 + 2.4 * n) * oeil, o = lisse(org);
    const Hc = Hmax * (0.62 + 0.38 * borne((V - 60) / 180));
    const hAmas = Hmax * (c.raison && !equateur ? 0.3 : 0.8) * grow;
    const MUR = [[12, 1, 24], [30, 0.85, 24], [62, 0.52, 22], [86, 0.4, 20], [112, 0.28, 18]];   // [écart à l'œil, hauteur, largeur]
    const L = [], cols = [];
    for (const s of [-1, 1]) MUR.forEach(([d, hr, lg], k) => {
      const id = 50 + 2 * k + (s > 0 ? 1 : 0);
      const xa = xc + (bruit(A.g, id) - 0.5) * aw * 0.86 + (equateur ? 5 * Math.sin(t * 0.8 + id) : 0);
      const ha = hAmas * (0.35 + 0.65 * bruit(A.g, id + 30)) * (k < 2 ? 1 : 0.55) * (1 + 0.07 * Math.sin(t * 2 + id * 1.7));
      const X = xa + (xc + s * (e + d) - xa) * o;
      const H = ha + (Hc * hr * (0.95 + 0.05 * Math.sin(t * 2.2 + k + s)) - ha) * o;
      tour(L, X, H, 24 + (lg - 24) * o, id);
      if (k < 2) cols.push([X, H, k === 0 ? Math.max(o, pv * (1 - o)) : pv * (1 - o)]);
    });
    if (o > 0.05) for (const s of [-1, 1]) for (let X = e + 10; X <= aw * 0.5 + 12; X += 6) {
      const u = (X - e) / (aw * 0.5);
      L.push([xc + s * X, base - Hc + 3 + u * 16, (9.5 - 4.5 * u) * o]);
    }
    const nuage = ctx.createLinearGradient(0, ay, 0, base); nuage.addColorStop(0, '#ffffff'); nuage.addColorStop(1, '#c2cfda');
    const peindre = (L, a) => {
      if (a < 0.01 || !L.length) return;
      ctx.globalAlpha = alpha * a;
      ctx.fillStyle = 'rgba(70,92,115,.6)'; ctx.beginPath(); for (const [X, Y, r] of L) rond(X, Y, r + 1.5); ctx.fill();
      ctx.fillStyle = nuage; ctx.beginPath(); for (const [X, Y, r] of L) rond(X, Y, r); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); for (const [X, Y, r] of L) rond(X - r * 0.2, Y - r * 0.25, r * 0.55); ctx.fill();
    };
    const fleches = (X, bas, haut, a) => {   // chevrons qui montent
      const H = bas - haut;
      if (H < 14 || a < 0.01) return;
      ctx.globalAlpha = alpha * a; ctx.strokeStyle = '#c2410c'; ctx.lineWidth = 2.6; ctx.setLineDash([]);
      for (let j = 0; j < 3; j++) {
        const Y = bas - ((t * 38 + j * H / 3) % H);
        ctx.beginPath(); ctx.moveTo(X - 5, Y + 4); ctx.lineTo(X, Y - 2); ctx.lineTo(X + 5, Y + 4); ctx.stroke();
      }
    };
    // l'air qui tourne : une ellipse en pointillés qui défilent, moitié derrière les nuages, moitié devant
    const tourne = !c.raison && org > 0.05;
    const ey = base - Hc * 0.35, erx = aw * 0.42, ery = 10;
    const ellipse = (a0, a1) => {
      ctx.globalAlpha = alpha * org * (a0 ? 0.55 : 0.95);
      ctx.strokeStyle = '#0b3954'; ctx.lineWidth = 2.4; ctx.setLineDash([8, 7]); ctx.lineDashOffset = hem * t * 25;
      ctx.beginPath(); ctx.ellipse(xc, ey, erx, ery, 0, a0, a1); ctx.stroke(); ctx.setLineDash([]);
    };
    if (tourne) ellipse(Math.PI, 2 * Math.PI);
    peindre(L, 1);
    cols.forEach(([X, H, a]) => fleches(X, base, base - H * 0.88, a));
    if (tourne) {
      ellipse(0, Math.PI);
      ctx.fillStyle = '#0b3954';
      ctx.beginPath(); ctx.moveTo(xc + hem * 9, ey + ery); ctx.lineTo(xc - hem * 3, ey + ery - 6); ctx.lineTo(xc - hem * 3, ey + ery + 6); ctx.fill();
      // l'air entre en bas vers le centre, et ressort en haut vers l'extérieur
      ctx.globalAlpha = alpha * org * 0.85; ctx.strokeStyle = '#0b3954'; ctx.lineWidth = 2;
      const xs = aw * 0.46, xe = e + 14;
      for (const s of [-1, 1]) for (let j = 0; j < 3; j++) {
        const p = xs - ((t * 30 + j * (xs - xe) / 3) % (xs - xe)), X = xc + s * p, Y = mer - 9;
        ctx.beginPath(); ctx.moveTo(X + s * 7, Y); ctx.lineTo(X - s * 3, Y); ctx.moveTo(X + s * 1, Y - 4); ctx.lineTo(X - s * 3, Y); ctx.lineTo(X + s * 1, Y + 4); ctx.stroke();
        const q = xe + ((t * 30 + j * (xs - xe) / 3) % (xs - xe)), X2 = xc + s * q, Y2 = base - Hc + 3;
        ctx.beginPath(); ctx.moveTo(X2 - s * 7, Y2); ctx.lineTo(X2 + s * 3, Y2); ctx.moveTo(X2 - s * 1, Y2 - 4); ctx.lineTo(X2 + s * 3, Y2); ctx.lineTo(X2 - s * 1, Y2 + 4); ctx.stroke();
      }
    }
    // étiquettes : la mer (sa température) et l'œil
    ctx.globalAlpha = alpha; ctx.font = '700 17px ' + POLICE; ctx.textAlign = 'left';
    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.fillStyle = '#1b2a35';
    const tm = T == null ? 'terre' : 'mer à ' + nombreFR(T) + ' °C';
    ctx.strokeText(tm, ax + 8, mer + 21); ctx.fillText(tm, ax + 8, mer + 21);
    if (oeil > 0.5 && org > 0.5) {
      ctx.globalAlpha = alpha * borne((oeil - 0.5) * 2); ctx.textAlign = 'center'; ctx.font = '700 16px ' + POLICE;
      ctx.strokeText('œil', xc, base - Hc * 0.5); ctx.fillText('œil', xc, base - Hc * 0.5);
    }
    ctx.restore();
    ctx.restore();
  }

  // ---------- lieux à essayer : cible qui respire tant qu'aucun essai ne tourne, nom en cartouche ----------
  // les cercles sous les trajets, les noms par-dessus : un trajet ne cache jamais un nom
  function dessinerCibles(tms) {
    const attente = !cyc || cyc.fini;
    ctx.save();
    for (const l of D.valeurs.lieuxCyclones) {
      const x = P.px(l.lon), y = P.py(l.lat);
      const r = 17 + (attente ? 2.5 * Math.sin(tms / 380) : 0);
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 5.5;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#16232e'; ctx.lineWidth = 2.2; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  function dessinerNoms() {
    ctx.save();
    for (const l of D.valeurs.lieuxCyclones) {
      const x = P.px(l.lon), y = P.py(l.lat);
      ctx.font = '700 22px ' + POLICE;
      // Bretagne : nom sous le cercle, pour ne toucher ni Metz ni le trajet
      const w = ctx.measureText(l.nom).width + 16, dessous = l.nom === 'Bretagne';
      const bx = dessous ? x - w / 2 : x + 24, by = dessous ? y + 25 : y - 15;
      cartouche(ctx, bx, by, w, 31, '#8a9aa6');
      ctx.fillStyle = '#16232e'; ctx.textAlign = 'left'; ctx.fillText(l.nom, bx + 8, by + 23);
    }
    ctx.restore();
  }

  // ---------- cadran de la force du vent (en haut à gauche, sur la terre) ----------
  function dessinerJauge(kmh, titre) {
    const r = 84, cx = 130, cy = 132, MAX = 300;
    const ang = (v) => Math.PI + Math.min(v, MAX) / MAX * Math.PI;
    ctx.save();
    cartouche(ctx, 8, cy - r - 44, 244, r + 118, '#9fb1bf');
    const bandes = [[0, 63], [63, 119], [119, 154], [154, 178], [178, 209], [209, 252], [252, 300]];
    ctx.lineWidth = 15;
    for (const [v0, v1] of bandes) {
      ctx.strokeStyle = categorie((v0 + v1) / 2).couleur;
      ctx.beginPath(); ctx.arc(cx, cy, r - 8, ang(v0), ang(v1)); ctx.stroke();
    }
    ctx.fillStyle = '#3a4650'; ctx.font = '600 17px ' + POLICE; ctx.textAlign = 'center';
    for (const v of [0, 100, 200, 300]) { const a = ang(v); ctx.fillText(v, cx + (r + 12) * Math.cos(a), cy + (r + 12) * Math.sin(a) + 6); }
    const a = ang(kmh || 0);
    ctx.strokeStyle = '#1b2a35'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + (r - 20) * Math.cos(a), cy + (r - 20) * Math.sin(a)); ctx.stroke();
    ctx.fillStyle = '#1b2a35'; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 7); ctx.fill();
    ctx.font = '600 20px ' + POLICE; ctx.fillText(titre, cx, cy - r - 20);
    ctx.font = '700 30px ' + POLICE;
    ctx.fillText(kmh == null ? '--' : Math.round(kmh) + ' km/h', cx, cy + 34);
    if (kmh != null) {
      const k = categorie(kmh);
      let fs = 20;
      do { ctx.font = '600 ' + fs + 'px ' + POLICE; } while (ctx.measureText(k.nom).width > 232 && --fs > 15);
      ctx.fillStyle = k.n >= 1 ? '#7a1f1f' : '#1b2a35';
      ctx.fillText(k.nom, cx, cy + 62);
    }
    ctx.restore();
  }

  // ---------- légende de la température de l'eau (en bas à gauche, sur la terre et le Pacifique froid) ----------
  const LEG = { x: 70, y: LH - 82, w: 360 };
  function dessinerLegende() {
    const { x, y, w } = LEG, bw = w - 28;
    ctx.save();
    cartouche(ctx, x, y, w, 74);
    ctx.fillStyle = '#1b2a35'; ctx.font = '600 20px ' + POLICE; ctx.textAlign = 'left';
    ctx.fillText(delta ? 'Eau en septembre + ' + nombreFR(delta, 1) + ' °C (NOAA)' : 'Eau en septembre, en °C (NOAA)', x + 14, y + 23);
    for (let i = 0; i < bw; i++) { const col = couleurSST(-2 + i / bw * 34); ctx.fillStyle = `rgb(${col})`; ctx.fillRect(x + 14 + i, y + 31, 1.5, 15); }
    ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1; ctx.strokeRect(x + 14, y + 31, bw, 15);
    ctx.font = '600 18px ' + POLICE; ctx.textAlign = 'center';
    for (const v of [0, 10, 20, 26, 30]) {
      const xv = x + 14 + (v + 2) / 34 * bw;
      ctx.fillStyle = '#3a4650'; ctx.fillRect(xv - 0.5, y + 46, 1, 4);
      ctx.fillStyle = '#1b2a35'; ctx.fillText(String(v), xv, y + 67);
    }
    ctx.restore();
  }

  function couper(txt, largeur) {
    const mots = txt.split(' '), lignes = [];
    let l = '';
    for (const m of mots) {
      const essai = l ? l + ' ' + m : m;
      if (ctx.measureText(essai).width > largeur && l) { lignes.push(l); l = m; } else l = essai;
    }
    if (l) lignes.push(l);
    return lignes;
  }

  // bulle de message, juste au-dessus de la légende : elle ne cache plus les trajets, qui partent vers le nord
  function bulle(lignes, bord, couleur) {
    const w = Math.max(...lignes.map(l => ctx.measureText(l).width)) + 28, hh = 14 + 29 * lignes.length;
    const x = LEG.x, y = LEG.y - 8 - hh;
    ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.strokeStyle = bord; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, hh, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = bord; ctx.beginPath(); ctx.roundRect(x, y, 6, hh, [8, 0, 0, 8]); ctx.fill();
    ctx.fillStyle = couleur; ctx.textAlign = 'left';
    lignes.forEach((l, i) => ctx.fillText(l, x + 16, y + 30 + 29 * i));
  }

  let dernier = performance.now(), reste = 0;
  function dessiner(tms) {
    const dt = Math.min(0.1, Math.max(0, (tms - dernier) / 1000)); dernier = tms;
    if (cyc && !cyc.fini) {
      reste += dt * vitesseSim;
      while (reste >= 1 && cyc && !cyc.fini) { heure(cyc); reste -= 1; }
    } else reste = 0;
    sc.debut();
    sc.fond('d' + delta, dessinerFond);
    dessinerCibles(tms);
    for (const c of anciens) dessinerTrace(c, false);
    if (cyc) dessinerTrace(cyc, true);
    majVapeurs(dt); dessinerVapeurs();
    dessinerNoms();
    // les essais finis s'effacent en quelques instants ; l'essai en cours vit
    for (const c of anciens) if (c.anim.t - c.anim.fin < DISSIP) { c.anim.t += dt; dessinerNuage(c, dt); }
    if (cyc && !cyc.fini) { cyc.anim.t += dt; dessinerNuage(cyc, dt); }
    dessinerCoupe(cyc);
    majEtat();
    // cadran, en haut à gauche
    const V = cyc ? (cyc.fini ? cyc.Vmax : cyc.V) : null;
    dessinerJauge(V, cyc && cyc.fini ? 'Force maximale atteinte' : 'Force du vent');
    dessinerLegende();
    ctx.save();
    if (cyc) {
      ctx.font = '600 22px ' + POLICE;
      // bulle : des données, jamais de cause
      // une perturbation qui ne grandit pas : l'eau du lieu choisi (comme dans « Tes essais ») ; sinon l'eau sous le cyclone
      const tIci = cyc.raison ? cyc.tEau : eau(cyc.lon, cyc.lat);
      const ici = (cyc.raison ? cyc.tEau == null : cyc.surTerre) ? 'sur terre' : 'eau à ' + nombreFR(tIci != null ? tIci : 0) + ' °C';
      const msg = cyc.fini ? cyc.message : 'Jour ' + (1 + Math.floor(cyc.heures / 24)) + ' · ' + ici + ' · ' + cyc.message.charAt(0).toLowerCase() + cyc.message.slice(1).replace(/\.$/, '');
      bulle(couper(msg, 450), cyc.raison ? '#a33a3a' : '#2a8a4a', '#1b2a35');
    } else {
      ctx.font = '600 22px ' + POLICE;
      bulle([T('cyclones.etat.attente')], '#0b6aa2', '#0b3954');
    }
    ctx.restore();
  }
  let raf = 0;
  const boucle = (t) => { dessiner(t); raf = requestAnimationFrame(boucle); };
  raf = requestAnimationFrame(boucle);

  sc.cv.addEventListener('pointerdown', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    if (!P.dedans(x, y)) return;
    if (rectCoupe && x >= rectCoupe[0] && x <= rectCoupe[0] + rectCoupe[2] && y >= rectCoupe[1] && y <= rectCoupe[1] + rectCoupe[3]) return;
    // un toucher près d'un lieu marqué le prend exactement
    for (const l of D.valeurs.lieuxCyclones) if (Math.hypot(x - P.px(l.lon), y - P.py(l.lat)) < 22) { poser(l.lon, l.lat, l.nom); return; }
    poser(P.lon(x), P.lat(y));
  });
  sc.cv.addEventListener('pointermove', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    sc.cv.style.cursor = P.dedans(x, y) ? 'crosshair' : 'default';
  });

  return { detruire() { cancelAnimationFrame(raf); sc.arreter(); } };
}
