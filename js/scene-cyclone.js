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
import { canvasScene, curseur, bascule, nombreFR, plusOptions } from './ui.js?v=202612140041';
import { projection, hauteurPour, dessinerSST, dessinerTerres, dessinerQuadrillage, dessinerLegendeSST, dessinerJauge, sstMer, creerTestTerre, categorie, spirale } from './carte.js?v=202612140041';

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

  function dessinerTrace(c, actif) {
    const tr = c.trace;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = actif ? 5 : 3.5;
    for (let k = 1; k < tr.length; k++) {
      ctx.strokeStyle = c.raison ? 'rgba(90,90,90,.6)' : categorie(tr[k][2]).couleur;
      if (!actif) ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.moveTo(P.px(tr[k - 1][0]), P.py(tr[k - 1][1])); ctx.lineTo(P.px(tr[k][0]), P.py(tr[k][1])); ctx.stroke();
    }
    ctx.restore();
    const d = c.depart;
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(P.px(d.lon), P.py(d.lat), 4, 0, 7); ctx.fill();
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

  let dernier = performance.now(), reste = 0;
  function dessiner(tms) {
    const dt = Math.min(0.1, (tms - dernier) / 1000); dernier = tms;
    if (cyc && !cyc.fini) {
      reste += dt * vitesseSim;
      while (reste >= 1 && cyc && !cyc.fini) { heure(cyc); reste -= 1; }
    } else reste = 0;
    sc.debut();
    sc.fond('d' + delta, (c) => {
      dessinerSST(c, P, grille, delta);
      dessinerTerres(c, P, D.terres);
      dessinerQuadrillage(c, P, 10, { equateur: true });
    });
    // lieux à essayer
    for (const l of D.valeurs.lieuxCyclones) {
      const x = P.px(l.lon), y = P.py(l.lat);
      ctx.save(); ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(x, y, 17, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '700 21px Segoe UI, sans-serif'; ctx.textAlign = 'left';
      // Bretagne : nom sous le cercle, pour ne toucher ni Metz ni la bulle
      const dessous = l.nom === 'Bretagne', lx = dessous ? x : x + 22, ly = dessous ? y + 40 : y + 7;
      ctx.textAlign = dessous ? 'center' : 'left';
      ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.strokeText(l.nom, lx, ly); ctx.fillStyle = '#111'; ctx.fillText(l.nom, lx, ly);
      ctx.restore();
    }
    for (const c of anciens) dessinerTrace(c, false);
    if (cyc) {
      dessinerTrace(cyc, true);
      if (!cyc.fini) {
        const col = cyc.raison ? '#666' : categorie(cyc.V).couleur;
        const tourne = !(cyc.raison === 'equateur');
        spirale(ctx, P.px(cyc.lon), P.py(cyc.lat), 10 + cyc.V / 10, col, tourne ? -tms / 300 : 0);
      }
    }
    majEtat();
    dessinerLegendeSST(ctx, 262, 26, 260, "Eau en septembre" + (delta ? ' + ' + nombreFR(delta, 1) + ' °C' : '') + ' (NOAA)');
    // cadran et message, en haut à droite
    const V = cyc ? (cyc.fini ? cyc.Vmax : cyc.V) : null;
    dessinerJauge(ctx, 118, 132, 92, V, cyc && cyc.fini ? 'Force maximale atteinte' : 'Force du vent');
    if (cyc) {
      ctx.save(); ctx.font = '18px Segoe UI, sans-serif'; ctx.textAlign = 'left';
      // bulle : des données, jamais de cause
      // une perturbation qui ne grandit pas : l'eau du lieu choisi (comme dans « Tes essais ») ; sinon l'eau sous le cyclone
      const tIci = cyc.raison ? cyc.tEau : eau(cyc.lon, cyc.lat);
      const ici = (cyc.raison ? cyc.tEau == null : cyc.surTerre) ? 'sur terre' : 'eau à ' + nombreFR(tIci != null ? tIci : 0) + ' °C';
      const msg = cyc.fini ? cyc.message : 'Jour ' + (1 + Math.floor(cyc.heures / 24)) + ' · ' + ici + ' · ' + cyc.message.charAt(0).toLowerCase() + cyc.message.slice(1).replace(/\.$/, '');
      const lignes = couper(msg, 460);
      const w = Math.max(...lignes.map(l => ctx.measureText(l).width)) + 24;
      ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.strokeStyle = cyc.raison ? '#7a1f1f' : '#2a8a4a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(254, 74, w, 12 + 24 * lignes.length, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1b2a35';
      lignes.forEach((l, i) => ctx.fillText(l, 266, 96 + 24 * i));
      ctx.restore();
    } else {
      ctx.save(); ctx.font = '600 18px Segoe UI, sans-serif'; ctx.textAlign = 'left';
      const txt = T('cyclones.etat.attente');
      ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(254, 74, ctx.measureText(txt).width + 20, 32);
      ctx.fillStyle = '#0b3954'; ctx.fillText(txt, 264, 96);
      ctx.restore();
    }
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
