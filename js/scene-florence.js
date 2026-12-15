// Étape 3 des Cyclones : le vrai trajet de l'ouragan Florence (HURDAT2, NHC).
import { canvasScene, bascule, plusOptions } from './ui.js?v=202612152242';
import { projection, hauteurPour, dessinerSST, dessinerTerres, dessinerQuadrillage, dessinerJauge, categorie, spirale } from './carte.js?v=202612152242';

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

  function graphe(x, y, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
    const gx = x + 40, gy = y + 26, gw = w - 54, gh = h - 54;
    ctx.fillStyle = '#1b2a35'; ctx.font = '600 13px Segoe UI, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('Force du vent (km/h) jour après jour', x + 10, y + 17);
    ctx.font = '11px Segoe UI, sans-serif'; ctx.textAlign = 'right';
    for (const v of [0, 100, 200]) {
      const yy = gy + gh - v / 260 * gh;
      ctx.fillText(v, gx - 4, yy + 4);
      ctx.strokeStyle = 'rgba(0,0,0,.1)'; ctx.beginPath(); ctx.moveTo(gx, yy); ctx.lineTo(gx + gw, yy); ctx.stroke();
    }
    const X = (i) => gx + i / (N - 1) * gw, Y = (v) => gy + gh - v / 260 * gh;
    // arrivée sur la côte
    ctx.strokeStyle = '#7a1f1f'; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(X(iCote), gy - 4); ctx.lineTo(X(iCote), gy + gh); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#7a1f1f'; ctx.textAlign = 'right'; ctx.fillText('arrivée sur la côte', X(iCote) - 3, gy + 8);
    ctx.strokeStyle = 'rgba(11,57,84,.3)'; ctx.lineWidth = 2;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(X(i), Y(p.kmh)) : ctx.moveTo(X(i), Y(p.kmh))); ctx.stroke();
    ctx.strokeStyle = '#0b3954'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= Math.floor(pos); i++) i ? ctx.lineTo(X(i), Y(pts[i].kmh)) : ctx.moveTo(X(i), Y(pts[i].kmh));
    const c = interp(pos); ctx.lineTo(X(pos), Y(c.kmh)); ctx.stroke();
    ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(X(pos), Y(c.kmh), 5, 0, 7); ctx.fill();
    // dates
    ctx.fillStyle = '#1b2a35'; ctx.textAlign = 'center';
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      if (p.h === '00 h' && ['01/09', '05/09', '09/09', '13/09', '17/09'].includes(p.d)) ctx.fillText(p.d, X(i), gy + gh + 14);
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
    sc.debut();
    sc.fond('florence', (c) => {
      dessinerSST(c, P, D.sst[9]);
      dessinerTerres(c, P, D.terres);
      dessinerQuadrillage(c, P, 10);
    });
    // trajet complet (pointillés) puis trajet parcouru (couleur de la catégorie)
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(30,30,30,.45)'; ctx.lineWidth = 2; ctx.setLineDash([3, 5]);
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(P.px(p.lon), P.py(p.lat)) : ctx.moveTo(P.px(p.lon), P.py(p.lat))); ctx.stroke();
    ctx.setLineDash([]); ctx.lineWidth = 6;
    const fin = Math.floor(pos);
    for (let i = 1; i <= fin; i++) {
      ctx.strokeStyle = categorie(pts[i].kmh).couleur;
      ctx.beginPath(); ctx.moveTo(P.px(pts[i - 1].lon), P.py(pts[i - 1].lat)); ctx.lineTo(P.px(pts[i].lon), P.py(pts[i].lat)); ctx.stroke();
    }
    ctx.restore();
    // point d'arrivée sur la côte
    const pc = pts[iCote];
    ctx.save(); ctx.fillStyle = '#7a1f1f'; ctx.beginPath(); ctx.arc(P.px(pc.lon), P.py(pc.lat), 5, 0, 7); ctx.fill();
    ctx.font = '600 13px Segoe UI, sans-serif'; ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = '#fff';
    ctx.strokeText('arrivée sur la côte, 14/09', P.px(pc.lon) + 9, P.py(pc.lat) - 9);
    ctx.fillText('arrivée sur la côte, 14/09', P.px(pc.lon) + 9, P.py(pc.lat) - 9);
    ctx.restore();
    const c = interp(pos);
    spirale(ctx, P.px(c.lon), P.py(c.lat), 10 + c.kmh / 9, categorie(c.kmh).couleur, -t / 300);
    // date et lieu, en haut au centre
    const p = pts[Math.round(pos)];
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.strokeStyle = '#0b3954'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(300, 8, 330, 58, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0b3954'; ctx.font = '700 18px Segoe UI, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('Le ' + p.d + '/2018 à ' + p.h, 312, 32);
    ctx.font = '600 15px Segoe UI, sans-serif'; ctx.fillStyle = p.terre ? '#7a1f1f' : '#0b6aa2';
    ctx.fillText(p.terre ? 'Sur terre (États-Unis)' : 'En mer', 312, 56);
    ctx.restore();
    dessinerJauge(ctx, LW - 120, 132, 92, p.kmh, 'Force du vent de Florence');
    graphe(640, 200, 350, 170);
  }
  let raf = 0;
  const boucle = (t) => { dessiner(t); raf = requestAnimationFrame(boucle); };
  raf = requestAnimationFrame(boucle);

  return { detruire() { cancelAnimationFrame(raf); sc.arreter(); } };
}
