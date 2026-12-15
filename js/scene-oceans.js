// Étape 1 des Cyclones : la carte du monde des températures de l'eau.
import { canvasScene, bascule, caseACocher, nombreFR, couleurSST } from './ui.js?v=202612152329';
import { projection, dessinerSST, dessinerTerres, sstMer, creerTestTerre } from './carte.js?v=202612152329';

const REG = { lon0: -180, lon1: 180, lat0: -62, lat1: 66 };
const SEUIL = 26;
const POLICE = 'Segoe UI, sans-serif';

export function sceneOceans({ zone, outils, T, D, el }) {
  // marge à gauche pour les latitudes (hors de l'eau), bandeau en haut pour la légende
  const MX = 50, MY = 74, LW = MX + 1000 + 6, LH = MY + 360 + 6;
  const P = projection(REG, MX, MY, 1000, 360);
  let mois = 9, seuil = true, point = null;
  const surTerre = creerTestTerre(D.terres);

  outils.append(
    el('span', { class: 'etiquette' }, 'Mois'),
    bascule(el, [[9, 'Septembre (fin de l\'été au nord)'], [2, 'Février (fin de l\'été au sud)']], 9, v => { mois = v; }),
    caseACocher(el, "Entourer l'eau à plus de 26 °C", true, v => { seuil = v; }));

  const sc = canvasScene(zone, LW, LH, null);
  const ctx = sc.ctx;

  function cartouche(c, x, y, w, h, bord = '#c3d0da') {
    c.fillStyle = 'rgba(255,255,255,.95)'; c.strokeStyle = bord; c.lineWidth = 1.4;
    c.beginPath(); c.roundRect(x, y, w, h, 8); c.fill(); c.stroke();
  }
  // texte détouré de blanc : lisible sur l'eau comme sur la terre, sans cacher ce qu'il y a autour
  function texteDetoure(c, txt, x, y, couleur, halo = 4) {
    c.lineJoin = 'round'; c.lineWidth = halo; c.strokeStyle = 'rgba(255,255,255,.88)';
    c.strokeText(txt, x, y); c.fillStyle = couleur; c.fillText(txt, x, y);
  }

  // contour des cases à 26 °C ou plus : même calcul que dessinerSeuil (carte.js), chemin gardé par mois
  const chemins = new Map();
  function cheminSeuil(grille) {
    if (chemins.has(grille)) return chemins.get(grille);
    const { lon0, lon1, lat0, lat1 } = REG, p = new Path2D();
    const chaud = (i, j) => {
      if (i < 0 || i > 179) return false;
      j = ((j % 360) + 360) % 360;
      const v = grille[i * 360 + j];
      return v !== 255 && v / 7 - 2 >= SEUIL;
    };
    for (let i = Math.max(0, Math.floor(90 - lat1)); i <= Math.min(179, Math.ceil(90 - lat0)); i++) {
      for (let j = Math.floor(lon0 + 180); j < Math.ceil(lon1 + 180); j++) {
        if (!chaud(i, j)) continue;
        const lo = j - 180, la = 90 - i;
        if (!chaud(i - 1, j)) { p.moveTo(P.px(lo), P.py(la)); p.lineTo(P.px(lo + 1), P.py(la)); }
        if (!chaud(i + 1, j)) { p.moveTo(P.px(lo), P.py(la - 1)); p.lineTo(P.px(lo + 1), P.py(la - 1)); }
        if (!chaud(i, j - 1)) { p.moveTo(P.px(lo), P.py(la)); p.lineTo(P.px(lo), P.py(la - 1)); }
        if (!chaud(i, j + 1)) { p.moveTo(P.px(lo + 1), P.py(la)); p.lineTo(P.px(lo + 1), P.py(la - 1)); }
      }
    }
    chemins.set(grille, p);
    return p;
  }

  // légende : barre des couleurs dans un cartouche, en haut à gauche, hors de la carte
  const LEG = { x: MX + 12, y: 32, w: 420 };
  const xTemp = (t) => LEG.x + (Math.max(-2, Math.min(32, t)) + 2) / 34 * LEG.w;

  const bande = { g: 0, d: LW };   // place libre du bandeau, entre la légende et la clé du trait
  function dessinerLegende(c) {
    const titre = "Température de l'eau en surface, moyenne " + (mois === 9 ? 'de septembre' : 'de février') + ' (NOAA)';
    c.font = '600 16px ' + POLICE; c.textAlign = 'left';
    const wt = Math.max(LEG.w, c.measureText(titre).width) + 24;
    cartouche(c, MX, 4, wt, 66);
    bande.g = MX + wt; bande.d = LW - 6;
    c.fillStyle = '#1b2a35'; c.fillText(titre, LEG.x, 22);
    for (let i = 0; i < LEG.w; i++) { const k = couleurSST(-2 + i / LEG.w * 34); c.fillStyle = `rgb(${k})`; c.fillRect(LEG.x + i, LEG.y, 1.5, 16); }
    c.strokeStyle = '#3a4650'; c.lineWidth = 1; c.strokeRect(LEG.x, LEG.y, LEG.w, 16);
    c.textAlign = 'center';
    for (const v of [0, 10, 20, 26, 30]) {
      c.fillStyle = '#3a4650'; c.fillRect(xTemp(v) - 0.5, LEG.y + 16, 1, 4);
      c.fillStyle = '#1b2a35'; c.font = (v === SEUIL && seuil ? '700 ' : '') + '15px ' + POLICE;
      c.fillText(v + ' °C', xTemp(v), LEG.y + 35);
    }
    if (seuil) {
      // le trait de la carte, posé sur la barre à 26 °C
      const x = xTemp(SEUIL);
      c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 4.5; c.beginPath(); c.moveTo(x, LEG.y - 3); c.lineTo(x, LEG.y + 19); c.stroke();
      c.strokeStyle = '#111'; c.lineWidth = 2.2; c.stroke();
      // clé du trait, à droite du bandeau
      const txt = 'Trait noir : eau à plus de 26 °C';
      c.font = '600 16px ' + POLICE; c.textAlign = 'left';
      const wc = c.measureText(txt).width + 74, xc = LW - 6 - wc;
      cartouche(c, xc, 22, wc, 34);
      bande.d = xc;
      c.lineCap = 'square';
      c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 4.5;
      c.beginPath(); c.moveTo(xc + 14, 46); c.lineTo(xc + 14, 32); c.lineTo(xc + 30, 32); c.lineTo(xc + 30, 40); c.lineTo(xc + 46, 40); c.stroke();
      c.strokeStyle = '#111'; c.lineWidth = 2.2; c.stroke();
      c.lineCap = 'butt';
      c.fillStyle = '#1b2a35'; c.fillText(txt, xc + 60, 44);
    }
  }

  function dessinerFond(c) {
    dessinerSST(c, P, D.sst[mois]);
    // terres adoucies, côtes ombrées
    const gr = c.createLinearGradient(0, P.y, 0, P.y + P.h);
    gr.addColorStop(0, '#e2ddd0'); gr.addColorStop(1, '#cfc7b2');
    c.save(); c.shadowColor = 'rgba(0,30,60,.45)'; c.shadowBlur = 7; c.shadowOffsetX = 1.5; c.shadowOffsetY = 2;
    dessinerTerres(c, P, D.terres, gr);
    c.restore();
    c.save();
    c.beginPath(); c.rect(P.x, P.y, P.w, P.h); c.clip();
    // quadrillage tous les 20°
    c.strokeStyle = 'rgba(30,40,50,.2)'; c.lineWidth = 1; c.beginPath();
    for (let la = -60; la <= 60; la += 20) { c.moveTo(P.x, P.py(la)); c.lineTo(P.x + P.w, P.py(la)); }
    for (let lo = -160; lo < 180; lo += 20) { c.moveTo(P.px(lo), P.y); c.lineTo(P.px(lo), P.y + P.h); }
    c.stroke();
    // tropiques et équateur : pointillés liserés de blanc
    const ligne = (la, couleur, l, tirets) => {
      c.setLineDash(tirets);
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = l + 2.2; c.beginPath(); c.moveTo(P.x, P.py(la)); c.lineTo(P.x + P.w, P.py(la)); c.stroke();
      c.strokeStyle = couleur; c.lineWidth = l; c.stroke();
    };
    ligne(23.44, 'rgba(30,40,50,.7)', 1.6, [5, 6]);
    ligne(-23.44, 'rgba(30,40,50,.7)', 1.6, [5, 6]);
    ligne(0, 'rgba(160,20,20,.85)', 2, [9, 6]);
    c.setLineDash([]);
    // eau à 26 °C ou plus : trait noir liseré de blanc
    if (seuil) {
      const p = cheminSeuil(D.sst[mois]);
      c.lineCap = 'square';
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 4.6; c.stroke(p);
      c.strokeStyle = '#111'; c.lineWidth = 2.2; c.stroke(p);
      c.lineCap = 'butt';
    }
    // noms des lignes, posés sur les continents : ils ne cachent pas l'eau à lire
    c.textAlign = 'center';
    c.font = '600 16px ' + POLICE;
    texteDetoure(c, 'tropique du', P.px(92), P.py(23.44) - 24, '#1b2a35');      // sur l'Asie
    texteDetoure(c, 'Cancer', P.px(92), P.py(23.44) - 6, '#1b2a35');
    texteDetoure(c, 'tropique du', P.px(134), P.py(-23.44) + 19, '#1b2a35');    // sur l'Australie
    texteDetoure(c, 'Capricorne', P.px(134), P.py(-23.44) + 37, '#1b2a35');
    c.font = '700 16px ' + POLICE;
    texteDetoure(c, 'équateur', P.px(25), P.py(0) - 6, '#8e1414');
    // noms des océans, placés hors de l'eau à plus de 26 °C (septembre comme février)
    c.font = 'italic 700 18px ' + POLICE;
    for (const [nom, lo, la] of [['Océan Pacifique', -138, 46], ['Océan Atlantique', -22, -42], ['Océan Indien', 80, -40]]) {
      texteDetoure(c, nom, P.px(lo), P.py(la), '#0b3954', 5);
    }
    c.restore();
    // cadre fin
    c.strokeStyle = 'rgba(11,57,84,.55)'; c.lineWidth = 2; c.strokeRect(P.x, P.y, P.w, P.h);
    // latitudes dans la marge
    c.font = '600 16px ' + POLICE; c.textAlign = 'right';
    for (let la = -60; la <= 60; la += 20) {
      const y = P.py(la);
      c.fillStyle = '#5b6b78'; c.fillRect(P.x - 5, y - 0.5, 5, 1);
      c.fillStyle = la === 0 ? '#8e1414' : '#1b2a35';
      c.fillText(la === 0 ? '0°' : Math.abs(la) + '° ' + (la > 0 ? 'N' : 'S'), P.x - 8, y + 5);
    }
    dessinerLegende(c);
  }

  function dessinerPoint(t) {
    const x = P.px(point.lon), y = P.py(point.lat);
    const temp = surTerre(point.lon, point.lat) ? null : sstMer(D.sst[mois], point.lon, point.lat);
    const lat = Math.abs(point.lat).toFixed(0) + '° ' + (point.lat >= 0 ? 'N' : 'S');
    const lon = Math.abs(point.lon).toFixed(0) + '° ' + (point.lon >= 0 ? 'E' : 'O');
    ctx.save();
    // repère de lecture : de la marge des latitudes jusqu'au point
    ctx.setLineDash([6, 5]); ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath(); ctx.moveTo(P.x, y); ctx.lineTo(x - 11, y); ctx.stroke();
    ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(11,57,84,.9)'; ctx.stroke();
    ctx.setLineDash([]);
    // la latitude du point, dans la marge (par-dessus les graduations)
    ctx.font = '700 16px ' + POLICE; ctx.textAlign = 'right';
    const wl = ctx.measureText(lat).width + 8, xd = Math.max(P.x - 3, 1 + wl);   // xd : bord droit de l'étiquette
    ctx.fillStyle = '#0b3954'; ctx.beginPath(); ctx.roundRect(xd - wl, y - 11, wl, 22, 5); ctx.fill();
    ctx.beginPath(); ctx.moveTo(xd - 1, y - 6); ctx.lineTo(xd + 5, y); ctx.lineTo(xd - 1, y + 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(lat, xd - 4, y + 5);
    // viseur : onde au clic, cercle liseré, point central
    const age = (t - point.t0) / 700;
    if (age >= 0 && age < 1) {
      ctx.strokeStyle = `rgba(11,57,84,${(0.8 * (1 - age)).toFixed(3)})`; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, 9 + 22 * age, 0, 7); ctx.stroke();
    }
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke();
    ctx.lineWidth = 2.4; ctx.strokeStyle = '#111'; ctx.stroke();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 7); ctx.fill();
    // la température et la latitude, en gros ; la longitude en petit. La fiche reste dans le bandeau,
    // entre la légende et la clé du trait : elle ne cache jamais la carte.
    const l1 = temp == null ? 'Continent' : 'Eau : ' + nombreFR(temp) + ' °C';
    const l2 = 'Latitude : ' + lat;
    const l3 = 'longitude ' + lon;
    ctx.textAlign = 'left';
    ctx.font = '700 17px ' + POLICE;
    const pastille = temp == null ? 0 : 24;
    const w1 = Math.max(ctx.measureText(l1).width + pastille, ctx.measureText(l2).width);
    ctx.font = '15px ' + POLICE;
    const w = Math.max(w1, ctx.measureText(l3).width) + 26, h = 66;
    const bx = Math.max(bande.g + 8, Math.min(bande.d - 8 - w, (bande.g + bande.d - w) / 2)), by = 4;
    ctx.shadowColor = 'rgba(0,25,50,.22)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    cartouche(ctx, bx, by, w, h, '#0b3954');
    ctx.shadowColor = 'transparent';
    if (temp != null) {
      // pastille de la couleur de l'eau à cet endroit (la même échelle que la carte)
      ctx.fillStyle = `rgb(${couleurSST(temp)})`; ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(bx + 21, by + 18, 8, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#1b2a35';
    ctx.font = '700 17px ' + POLICE; ctx.fillText(l1, bx + 12 + pastille, by + 24); ctx.fillText(l2, bx + 12, by + 44);
    ctx.font = '15px ' + POLICE; ctx.fillStyle = '#5b6b78'; ctx.fillText(l3, bx + 12, by + 61);
    // la même température, repérée sur la barre de la légende
    if (temp != null) {
      const xt = xTemp(temp);
      ctx.fillStyle = '#111'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(xt, LEG.y + 3); ctx.lineTo(xt - 6, LEG.y - 7); ctx.lineTo(xt + 6, LEG.y - 7); ctx.closePath(); ctx.stroke(); ctx.fill();
    }
    ctx.restore();
  }

  function dessiner(t) {
    sc.debut();
    sc.fond(mois + ':' + seuil, dessinerFond);
    if (point) dessinerPoint(t);
  }
  let raf = 0;
  const boucle = (t) => { dessiner(t); raf = requestAnimationFrame(boucle); };
  raf = requestAnimationFrame(boucle);

  sc.cv.addEventListener('pointerdown', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    if (P.dedans(x, y)) point = { lon: P.lon(x), lat: P.lat(y), t0: performance.now() };
  });
  sc.cv.addEventListener('pointermove', (e) => {
    if (e.buttons && e.pointerType !== 'mouse') return;
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    sc.cv.style.cursor = P.dedans(x, y) ? 'crosshair' : 'default';
    if (e.buttons && P.dedans(x, y)) point = { lon: P.lon(x), lat: P.lat(y), t0: point ? point.t0 : performance.now() };
  });

  return { detruire() { cancelAnimationFrame(raf); sc.arreter(); } };
}
