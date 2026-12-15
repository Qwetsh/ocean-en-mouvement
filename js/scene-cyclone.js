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
import { canvasScene, curseur, bascule, nombreFR, plusOptions, couleurSST } from './ui.js?v=202612152329';
import { projection, hauteurPour, dessinerSST, dessinerTerres, sstMer, creerTestTerre, categorie } from './carte.js?v=202612152329';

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
  btnEffacer.addEventListener('click', () => { anciens.length = 0; cyc = null; journal.innerHTML = ''; tableau.hidden = true; });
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
      trace: [[lon, lat, 45]], Vmax: 45, fini: false, nomLieu: nomLieu || null, tEau: t,
    };
    changer(cyc, raison ? 'disparait' : 'grandit');
  }
  function changer(c, e) { c.etat = e; c.message = T('cyclones.etat.' + e); }

  function finir(c, pourquoi) {
    c.fini = true;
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

  // ---------- le cyclone vu d'en haut : bandes nuageuses en spirale qui tournent, masse centrale, œil ----------
  // Sens de rotation vu d'en haut : antihoraire dans l'hémisphère Nord, horaire dans l'hémisphère Sud.
  // Les bandes sont « traînantes » : en s'éloignant du centre, elles s'enroulent à l'opposé du sens de rotation.
  // Près de l'équateur (perturbation « equateur »), pas de rotation, comme avant.
  let phase = 0;
  function dessinerNuage(c, dt, tms) {
    const x = P.px(c.lon), y = P.py(c.lat), V = Math.max(0, c.V);
    const h = c.lat >= 0 ? 1 : -1;
    const tourne = c.raison !== 'equateur';
    phase += (tourne ? 1.3 + V / 75 : 0) * dt;                 // plus le vent est fort, plus ça tourne vite
    const R = 15 + V / 8;                                       // rayon de la masse nuageuse
    const net = c.raison ? 0.15 : Math.min(1, Math.max(0, (V - 40) / 140));   // organisation : de la perturbation au cyclone
    const vie = c.raison ? Math.min(1, Math.max(0.25, V / 45)) : 1;           // une perturbation qui disparaît pâlit
    const enroul = h * (1.5 + 1.7 * net), a0 = -h * phase;
    const nb = 3;
    ctx.save(); ctx.translate(x, y); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha = vie;
    if (!tourne) {
      // sans rotation, pas de spirale : un amas de nuages qui bouillonne sur place
      const amas = [[0, 0, 0.42]];
      for (let k = 0; k < 6; k++) amas.push([0.62 * Math.cos(k * 1.05 + 0.4), 0.55 * Math.sin(k * 1.05 + 0.4), 0.3]);
      const rr = (k) => R * amas[k][2] * (1 + 0.1 * Math.sin(tms / 450 + k * 1.7));
      ctx.fillStyle = 'rgba(10,22,38,.2)';
      amas.forEach(([u, v], k) => { ctx.beginPath(); ctx.arc(u * R + 3, v * R + 4, rr(k), 0, 7); ctx.fill(); });
      ctx.fillStyle = 'rgba(40,58,78,.4)';
      amas.forEach(([u, v], k) => { ctx.beginPath(); ctx.arc(u * R, v * R, rr(k) + 1.5, 0, 7); ctx.fill(); });
      ctx.fillStyle = 'rgba(246,249,252,.92)';
      amas.forEach(([u, v], k) => { ctx.beginPath(); ctx.arc(u * R, v * R, rr(k), 0, 7); ctx.fill(); });
      ctx.restore();
      return;
    }
    const bandes = [];
    for (let b = 0; b < nb; b++) {
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const u = 0.08 + 0.92 * i / 16, r = R * (0.3 + 0.95 * u), a = a0 + b * 2 * Math.PI / nb + enroul * u;
        pts.push([r * Math.cos(a), r * Math.sin(a), u]);
      }
      bandes.push(pts);
    }
    // chaque bande : des traits emboîtés, du plus long (fin, transparent) au plus court (épais, opaque),
    // pour une bande qui s'effile et pâlit vers l'extérieur sans « perles » aux raccords
    const PASSES = [[1, 0.2, 0.6], [0.72, 0.3, 0.7], [0.45, 0.4, 0.8]];   // [part de la bande, épaisseur / R, opacité]
    const trait = (pts, part, dx, dy) => {
      const n = Math.max(2, Math.round(16 * part));
      ctx.beginPath(); ctx.moveTo(pts[0][0] + dx, pts[0][1] + dy);
      for (let i = 1; i <= n; i++) ctx.lineTo(pts[i][0] + dx, pts[i][1] + dy);
    };
    // ombre portée et liseré sombre : le nuage se détache de l'eau, même là où elle est pâle
    ctx.strokeStyle = 'rgba(10,22,38,.2)'; ctx.lineWidth = R * 0.3 + 4;
    for (const pts of bandes) { trait(pts, 0.8, 3, 4); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(40,58,78,.32)';
    for (const pts of bandes) for (const [part, e] of PASSES) { ctx.lineWidth = R * e + 3; trait(pts, part, 0, 0); ctx.stroke(); }
    // bandes blanches
    for (const pts of bandes) for (const [part, e, op] of PASSES) {
      ctx.strokeStyle = `rgba(250,252,255,${op})`; ctx.lineWidth = R * e; trait(pts, part, 0, 0); ctx.stroke();
    }
    // masse centrale, au bord adouci
    const rc = R * (0.42 + 0.12 * net);
    ctx.fillStyle = 'rgba(10,22,38,.22)'; ctx.beginPath(); ctx.arc(3, 4, rc, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rc * 1.12);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.72, 'rgba(244,247,251,1)'); g.addColorStop(0.88, 'rgba(225,233,240,.95)'); g.addColorStop(1, 'rgba(120,140,160,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rc * 1.12, 0, 7); ctx.fill();
    // œil : seulement pour un cyclone (catégorie 1 et plus)
    if (!c.raison && categorie(V).n >= 1) {
      const re = Math.max(3, R * 0.11);
      ctx.fillStyle = 'rgba(28,44,62,.9)'; ctx.beginPath(); ctx.arc(0, 0, re, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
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
    dessinerNoms();
    if (cyc && !cyc.fini) dessinerNuage(cyc, dt, tms);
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
