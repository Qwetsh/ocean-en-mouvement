// Étape 3 des Cyclones : le vrai trajet de l'ouragan Florence (HURDAT2, NHC).
import { canvasScene, bascule, plusOptions, couleurSST } from './ui.js?v=202612152329';
import { projection, hauteurPour, dessinerSST, dessinerTerres, dessinerQuadrillage, categorie } from './carte.js?v=202612152329';

const REG = { lon0: -88, lon1: -12, lat0: 8, lat1: 46 };

export function sceneFlorence({ zone, outils, pied, T, D, el }) {
  const LW = 1000, LH = Math.round(hauteurPour(REG, 1000));
  const P = projection(REG, 0, 0, LW, LH);
  const pts = D.florence.points;
  const N = pts.length;
  const iCote = pts.findIndex(p => p.cote);
  let pos = 0, lecture = false, vitesse = 2;   // points (6 h) par seconde

  const btnLire = el('button', { class: 'btn principal' }, 'Lancer');
  btnLire.addEventListener('click', () => {
    if (pos >= N - 1) pos = 0;
    lecture = !lecture; majBouton();
  });
  function majBouton() { btnLire.textContent = lecture ? 'Pause' : (pos >= N - 1 ? 'Rejouer' : 'Lancer'); }
  const reglette = el('input', { type: 'range', min: 0, max: N - 1, step: 1, value: 0, style: 'width:260px', 'aria-label': 'date' });
  reglette.addEventListener('input', () => { pos = +reglette.value; lecture = false; majBouton(); });
  const btnMoins = el('button', { class: 'btn', title: '6 heures plus tôt' }, '◀ 6 h');
  const btnPlus = el('button', { class: 'btn', title: '6 heures plus tard' }, '6 h ▶');
  // le curseur de date suit les clics sur « ◀ 6 h » et « 6 h ▶ »
  btnMoins.addEventListener('click', () => { pos = Math.max(0, Math.round(pos) - 1); lecture = false; majBouton(); reglette.value = pos; });
  btnPlus.addEventListener('click', () => { pos = Math.min(N - 1, Math.round(pos) + 1); lecture = false; majBouton(); reglette.value = pos; });
  const opt = plusOptions(el, T);
  opt.boite.append(el('span', { class: 'etiquette' }, 'Vitesse'), bascule(el, [[2, 'x 1'], [5, 'x 2,5']], 2, v => { vitesse = v; }));
  outils.append(btnLire, btnMoins, reglette, btnPlus, opt.bouton, opt.boite);

  // photo
  const vignette = el('div', { class: 'photo-vignette', style: 'position:static;width:100%;margin:6px 0' });
  vignette.append(D.photo.cloneNode(), el('span', null, 'Florence vue depuis la Station spatiale internationale, le 12 septembre 2018 (photo NASA). Clique pour agrandir.'));
  vignette.addEventListener('click', () => {
    const g = el('div', { class: 'photo-grande' }, D.photo.cloneNode(), el('p', null, "L'ouragan Florence vu depuis la Station spatiale internationale, le 12 septembre 2018. Photo NASA."));
    g.addEventListener('click', () => g.remove());
    document.body.append(g);
  });
  pied.append(vignette, el('p', { style: 'font-size:.85rem;color:#5b6b78;margin:4px 0' }, 'Trajet et vents : HURDAT2, Centre national des ouragans (NHC, NOAA).'));

  const sc = canvasScene(zone, LW, LH, null);
  const ctx = sc.ctx;

  function interp(f) {
    const i = Math.min(N - 2, Math.floor(f)), a = f - i, p = pts[i], q = pts[i + 1];
    return { lon: p.lon + a * (q.lon - p.lon), lat: p.lat + a * (q.lat - p.lat), kmh: p.kmh + a * (q.kmh - p.kmh) };
  }

  // ---------- habillage ----------
  const BORD = '#c3d0da', ENCRE = '#1b2a35', POLICE = 'Segoe UI, sans-serif', COTE = '#7a1f1f';
  const XY = pts.map(p => [P.px(p.lon), P.py(p.lat)]);
  const largeur = (kmh) => 3.5 + kmh / 32;          // ruban du trajet : plus large quand le vent est plus fort
  let angle = 0;                                     // rotation du cyclone (radians, sens antihoraire à l'écran)

  function cartouche(c, x, y, w, h, bord = BORD, r = 8) {
    c.fillStyle = 'rgba(255,255,255,.95)'; c.strokeStyle = bord; c.lineWidth = 1.5;
    c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); c.stroke();
  }

  // légende fixe, en bas à gauche (sur l'Amérique du Sud et la mer des Caraïbes, loin du trajet)
  function legende(c) {
    const x = 3, pad = 12, t1 = 'Force du vent (couleur du trajet)', t2 = 'Eau : température moyenne en septembre (1991-2020)';   // x = 3 : couvre l'étiquette « 10° N »
    c.save();
    c.font = '600 15px ' + POLICE;
    const w = Math.max(c.measureText(t1).width, c.measureText(t2).width, 280) + 2 * pad, h = 142, y = LH - 8 - h;
    cartouche(c, x, y, w, h);
    c.textAlign = 'left'; c.fillStyle = ENCRE;
    c.fillText(t1, x + pad, y + 21);
    const pastille = (px, py, pw, col) => {
      c.fillStyle = col; c.strokeStyle = 'rgba(15,25,35,.5)'; c.lineWidth = 1;
      c.beginPath(); c.roundRect(px, py, pw, 16, 4); c.fill(); c.stroke();
    };
    c.font = '14px ' + POLICE;
    let xx = x + pad;
    for (const v of [40, 90]) {
      const k = categorie(v);
      pastille(xx, y + 31, 22, k.couleur);
      c.fillStyle = ENCRE; c.fillText(k.court, xx + 28, y + 44);
      xx += 28 + c.measureText(k.court).width + 16;
    }
    c.fillText('Cyclone, catégorie', x + pad, y + 70);
    xx = x + pad + c.measureText('Cyclone, catégorie').width + 10;
    c.font = '700 13px ' + POLICE; c.textAlign = 'center';
    for (const v of [130, 165, 190, 230, 270]) {
      const k = categorie(v);
      pastille(xx, y + 57, 24, k.couleur);
      c.fillStyle = k.n === 1 ? ENCRE : '#fff'; c.fillText(String(k.n), xx + 12, y + 70);
      xx += 29;
    }
    c.strokeStyle = 'rgba(27,42,53,.15)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(x + pad, y + 83); c.lineTo(x + w - pad, y + 83); c.stroke();
    c.font = '600 15px ' + POLICE; c.textAlign = 'left'; c.fillStyle = ENCRE;
    c.fillText(t2, x + pad, y + 102);
    const bx = x + pad, bw = w - 2 * pad, by = y + 109;
    for (let i = 0; i < bw; i++) { const col = couleurSST(-2 + i / bw * 34); c.fillStyle = `rgb(${col})`; c.fillRect(bx + i, by, 1.5, 12); }
    c.strokeStyle = '#3a4650'; c.lineWidth = 1; c.strokeRect(bx, by, bw, 12);
    c.font = '14px ' + POLICE; c.textAlign = 'center'; c.fillStyle = ENCRE;
    for (const [v, t] of [[0, '0'], [10, '10'], [20, '20'], [26, '26'], [30, '30 °C']]) c.fillText(t, bx + (v + 2) / 34 * bw, by + 27);
    c.restore();
  }

  function dessinerFond(c) {
    dessinerSST(c, P, D.sst[9]);
    const gr = c.createLinearGradient(0, 0, 0, LH);
    gr.addColorStop(0, '#e2ddd0'); gr.addColorStop(1, '#cfc7b2');
    c.save(); c.shadowColor = 'rgba(0,30,60,.45)'; c.shadowBlur = 7; c.shadowOffsetX = 1.5; c.shadowOffsetY = 2;
    dessinerTerres(c, P, D.terres, gr);
    c.restore();
    dessinerQuadrillage(c, P, 10);
    c.save();
    c.font = 'italic 600 17px ' + POLICE; c.fillStyle = 'rgba(11,57,84,.6)'; c.textAlign = 'center';
    c.fillText('Océan Atlantique', P.px(-45), P.py(36));
    c.restore();
    legende(c);
    c.strokeStyle = 'rgba(11,57,84,.55)'; c.lineWidth = 2; c.strokeRect(1, 1, LW - 2, LH - 2);
  }

  // trajet à venir en pointillés discrets ; trajet parcouru en ruban (couleur et largeur selon la force du vent)
  function trajet(c) {
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(20,30,40,.5)'; ctx.lineWidth = 2; ctx.setLineDash([3, 6]);
    ctx.beginPath(); XY.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
    ctx.setLineDash([]);
    const fin = Math.floor(pos), segs = [];
    for (let i = 1; i <= fin; i++) segs.push([XY[i - 1][0], XY[i - 1][1], XY[i][0], XY[i][1], pts[i].kmh]);
    if (pos > fin && fin < N - 1) segs.push([XY[fin][0], XY[fin][1], P.px(c.lon), P.py(c.lat), c.kmh]);
    // liseré sombre puis clair : le rouge et le jaune restent visibles sur l'eau chaude
    for (let passe = 0; passe < 3; passe++) {
      for (const [x0, y0, x1, y1, v] of segs) {
        const w = largeur(v);
        ctx.lineWidth = passe === 0 ? w + 5 : passe === 1 ? w + 3 : w;
        ctx.strokeStyle = passe === 0 ? 'rgba(15,25,35,.55)' : passe === 1 ? '#fff' : categorie(v).couleur;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // le cyclone vu d'en haut : bandes nuageuses qui tournent dans le sens antihoraire (hémisphère Nord),
  // œil au centre dès la catégorie 1, anneau de la couleur de sa catégorie
  function cyclone(x, y, kmh) {
    const k = categorie(kmh), R = 15 + kmh / 8;
    ctx.save(); ctx.translate(x, y);
    const g = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 1.15);
    g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.55, 'rgba(240,245,249,.5)'); g.addColorStop(1, 'rgba(240,245,249,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R * 1.15, 0, 7); ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(0, 0, R * 1.12, 0, 7); ctx.stroke();
    ctx.lineWidth = 2.6; ctx.strokeStyle = k.couleur; ctx.stroke();
    ctx.rotate(angle); ctx.lineCap = 'round';
    // vers l'extérieur, chaque bande tourne dans le sens horaire : elle traîne derrière la rotation antihoraire
    const BANDES = 4, PAS = 12;
    for (let passe = 0; passe < 2; passe++) {
      for (let b = 0; b < BANDES; b++) {
        const a0 = b * 2 * Math.PI / BANDES;
        let px = 0, py = 0;
        for (let m = 0; m <= PAS; m++) {
          const u = m / PAS, r = R * (0.24 + 0.86 * u), phi = a0 + u * 2.5;
          const X = r * Math.cos(phi), Y = r * Math.sin(phi);
          if (m) {
            ctx.lineWidth = R * 0.3 * (1 - 0.72 * u);
            if (passe === 0) { ctx.strokeStyle = 'rgba(20,40,60,.22)'; ctx.beginPath(); ctx.moveTo(px + 1.5, py + 2); ctx.lineTo(X + 1.5, Y + 2); }
            else { const l = Math.round(255 - 40 * u); ctx.strokeStyle = `rgb(${l},${l + 3 > 255 ? 255 : l + 3},${Math.min(255, l + 8)})`; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(X, Y); }
            ctx.stroke();
          }
          px = X; py = Y;
        }
      }
    }
    ctx.rotate(-angle);
    const n = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.52);
    n.addColorStop(0, '#ffffff'); n.addColorStop(0.6, 'rgba(255,255,255,.85)'); n.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = n; ctx.beginPath(); ctx.arc(0, 0, R * 0.52, 0, 7); ctx.fill();
    if (k.n >= 1) {
      const re = Math.max(3, R * 0.1);
      ctx.fillStyle = 'rgba(38,62,82,.85)'; ctx.beginPath(); ctx.arc(0, 0, re, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.restore();
  }

  // épingle du lieu d'arrivée sur la côte, sous le cyclone (elle ne cache pas son œil) ;
  // étiquette au-dessus à droite, par-dessus (ni le cyclone ni le trajet ne la cachent)
  function epingleCote() {
    const [x, y] = XY[iCote], hy = y - 24;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x, y, 6, 2.4, 0, 0, 7); ctx.fill();
    ctx.fillStyle = COTE; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - 4, y - 8, x - 10, y - 14, x - 10, hy);
    ctx.arc(x, hy, 10, Math.PI, 0);
    ctx.bezierCurveTo(x + 10, y - 14, x + 4, y - 8, x, y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, hy, 3.8, 0, 7); ctx.fill();
    ctx.restore();
  }
  function etiquetteCote() {
    const [x, y] = XY[iCote], hy = y - 24;
    ctx.save();
    const txt = 'arrivée sur la côte, 14/09';
    ctx.font = '600 15px ' + POLICE;
    const w = ctx.measureText(txt).width + 16, lx = x + 28, ly = hy - 60;
    ctx.strokeStyle = COTE; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x + 5, hy - 9); ctx.lineTo(lx + 12, ly + 26); ctx.stroke();
    cartouche(ctx, lx, ly, w, 26, COTE);
    ctx.fillStyle = COTE; ctx.textAlign = 'left'; ctx.fillText(txt, lx + 8, ly + 18);
    ctx.restore();
  }

  // cadran de la force du vent (même échelle et mêmes catégories que celui de carte.js, texte plus grand)
  function jauge(cx, cy, r, kmh, titre) {
    const MAX = 300, a0 = Math.PI, a1 = 2 * Math.PI;
    const ang = (v) => a0 + Math.min(v, MAX) / MAX * (a1 - a0);
    ctx.save();
    cartouche(ctx, cx - r - 24, cy - r - 38, 2 * r + 48, r + 98, BORD, 10);
    const bandes = [[0, 63], [63, 119], [119, 154], [154, 178], [178, 209], [209, 252], [252, 300]];
    for (const [v0, v1] of bandes) {
      ctx.strokeStyle = categorie((v0 + v1) / 2).couleur; ctx.lineWidth = 15;
      ctx.beginPath(); ctx.arc(cx, cy, r - 8, ang(v0), ang(v1)); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.5;
    for (const [v0] of bandes.slice(1)) { const a = ang(v0); ctx.beginPath(); ctx.moveTo(cx + (r - 16) * Math.cos(a), cy + (r - 16) * Math.sin(a)); ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); ctx.stroke(); }
    ctx.fillStyle = ENCRE; ctx.font = '14px ' + POLICE; ctx.textAlign = 'center';
    for (const v of [0, 100, 200, 300]) { const a = ang(v); ctx.fillText(v, cx + (r + 11) * Math.cos(a), cy + (r + 11) * Math.sin(a) + 5); }
    const a = ang(kmh || 0);
    ctx.strokeStyle = ENCRE; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + (r - 18) * Math.cos(a), cy + (r - 18) * Math.sin(a)); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, 7); ctx.fillStyle = ENCRE; ctx.fill();
    ctx.font = '600 15px ' + POLICE; ctx.fillText(titre, cx, cy - r - 17);
    ctx.font = '700 24px ' + POLICE;
    ctx.fillText(Math.round(kmh) + ' km/h', cx, cy + 30);
    const k = categorie(kmh);
    ctx.font = '600 15px ' + POLICE; ctx.fillStyle = k.n >= 1 ? COTE : ENCRE;
    ctx.fillText(k.nom, cx, cy + 53);
    ctx.restore();
  }

  function graphe(x, y, w, h) {
    ctx.save();
    cartouche(ctx, x, y, w, h, BORD, 10);
    const gx = x + 44, gy = y + 48, gw = w - 58, gh = h - 48 - 28;
    const X = (i) => gx + i / (N - 1) * gw, Y = (v) => gy + gh - Math.min(v, 260) / 260 * gh;
    ctx.fillStyle = ENCRE; ctx.font = '600 15px ' + POLICE; ctx.textAlign = 'left';
    ctx.fillText('Force du vent (km/h) jour après jour', x + 12, y + 21);
    // bandes très pâles des catégories, comme le cadran
    const seuils = [0, 63, 119, 154, 178, 209, 252, 260];
    ctx.globalAlpha = 0.14;
    for (let k = 0; k < seuils.length - 1; k++) { ctx.fillStyle = categorie((seuils[k] + seuils[k + 1]) / 2).couleur; ctx.fillRect(gx, Y(seuils[k + 1]), gw, Y(seuils[k]) - Y(seuils[k + 1])); }
    ctx.globalAlpha = 1;
    ctx.font = '14px ' + POLICE; ctx.textAlign = 'right'; ctx.lineWidth = 1;
    for (const v of [0, 100, 200]) {
      const yy = Y(v);
      ctx.fillStyle = ENCRE; ctx.fillText(v, gx - 6, yy + 5);
      ctx.strokeStyle = 'rgba(0,0,0,.13)'; ctx.beginPath(); ctx.moveTo(gx, yy); ctx.lineTo(gx + gw, yy); ctx.stroke();
    }
    // arrivée sur la côte
    ctx.strokeStyle = COTE; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(X(iCote), gy - 3); ctx.lineTo(X(iCote), gy + gh); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = COTE; ctx.font = '600 14px ' + POLICE; ctx.textAlign = 'center';
    ctx.fillText('arrivée sur la côte', Math.min(x + w - 70, X(iCote)), gy - 8);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(11,57,84,.3)'; ctx.lineWidth = 2;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(X(i), Y(p.kmh)) : ctx.moveTo(X(i), Y(p.kmh))); ctx.stroke();
    ctx.strokeStyle = '#0b3954'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= Math.floor(pos); i++) i ? ctx.lineTo(X(i), Y(pts[i].kmh)) : ctx.moveTo(X(i), Y(pts[i].kmh));
    const c = interp(pos); ctx.lineTo(X(pos), Y(c.kmh)); ctx.stroke();
    ctx.fillStyle = '#c0392b'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(X(pos), Y(c.kmh), 5.5, 0, 7); ctx.fill(); ctx.stroke();
    // dates
    ctx.fillStyle = ENCRE; ctx.font = '14px ' + POLICE; ctx.textAlign = 'center';
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      if (p.h === '00 h' && ['01/09', '05/09', '09/09', '13/09', '17/09'].includes(p.d)) ctx.fillText(p.d, X(i), gy + gh + 19);
    }
    ctx.restore();
  }

  let dernier = performance.now();
  function dessiner(t) {
    const dt = Math.min(0.1, (t - dernier) / 1000); dernier = t;
    if (lecture) {
      // on marque une pause à l'arrivée sur la côte
      const avant = pos;
      pos = Math.min(N - 1, pos + dt * vitesse);
      if (avant < iCote && pos >= iCote) { pos = iCote; lecture = false; }
      if (pos >= N - 1) lecture = false;
      if (!lecture) majBouton();
      reglette.value = Math.round(pos);
    }
    const c = interp(pos);
    angle -= Math.max(0, dt) * (0.8 + c.kmh / 80);    // plus le vent est fort, plus la rotation est rapide
    sc.debut();
    sc.fond('florence', dessinerFond);
    trajet(c);
    epingleCote();
    cyclone(P.px(c.lon), P.py(c.lat), c.kmh);
    etiquetteCote();
    // date et lieu, en haut au centre
    const p = pts[Math.round(pos)];
    ctx.save();
    cartouche(ctx, 300, 8, 330, 58, BORD, 8);
    ctx.fillStyle = '#0b3954'; ctx.font = '700 18px ' + POLICE; ctx.textAlign = 'left';
    ctx.fillText('Le ' + p.d + '/2018 à ' + p.h, 312, 32);
    ctx.font = '600 15px ' + POLICE; ctx.fillStyle = p.terre ? COTE : '#0b6aa2';
    ctx.fillText(p.terre ? 'Sur terre (États-Unis)' : 'En mer', 312, 56);
    ctx.restore();
    jauge(LW - 120, 134, 90, p.kmh, 'Force du vent de Florence');
    graphe(628, 200, 362, 186);
  }
  let raf = 0;
  const boucle = (t) => { dessiner(t); raf = requestAnimationFrame(boucle); };
  raf = requestAnimationFrame(boucle);

  return { detruire() { cancelAnimationFrame(raf); sc.arreter(); } };
}
