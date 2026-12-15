// Étape 1 des Cyclones : la carte du monde des températures de l'eau.
import { canvasScene, bascule, caseACocher, nombreFR } from './ui.js?v=202612152305';
import { projection, dessinerSST, dessinerTerres, dessinerQuadrillage, dessinerLegendeSST, dessinerSeuil, sstMer, creerTestTerre } from './carte.js?v=202612152305';

const REG = { lon0: -180, lon1: 180, lat0: -62, lat1: 66 };

export function sceneOceans({ zone, outils, T, D, el }) {
  const LW = 1000, LH = 420;
  const P = projection(REG, 0, 50, LW, 360);
  let mois = 9, seuil = true, point = null;
  const surTerre = creerTestTerre(D.terres);

  outils.append(
    el('span', { class: 'etiquette' }, 'Mois'),
    bascule(el, [[9, 'Septembre (fin de l\'été au nord)'], [2, 'Février (fin de l\'été au sud)']], 9, v => { mois = v; }),
    caseACocher(el, "Entourer l'eau à plus de 26 °C", true, v => { seuil = v; }));

  const sc = canvasScene(zone, LW, LH, null);
  const ctx = sc.ctx;

  function dessiner() {
    sc.debut();
    sc.fond(mois + ':' + seuil, (c) => {
      dessinerSST(c, P, D.sst[mois]);
      dessinerTerres(c, P, D.terres);
      dessinerQuadrillage(c, P, 20, { equateur: true });
      if (seuil) dessinerSeuil(c, P, D.sst[mois], 26);
      // noms des océans, placés hors de l'eau à plus de 26 °C (septembre comme février)
      c.save(); c.font = 'italic 700 17px Segoe UI, sans-serif'; c.textAlign = 'center';
      c.lineWidth = 4; c.strokeStyle = 'rgba(255,255,255,.85)'; c.fillStyle = '#0b3954';
      for (const [nom, lo, la] of [['Océan Pacifique', -138, 46], ['Océan Atlantique', -22, -42], ['Océan Indien', 80, -40]]) {
        c.strokeText(nom, P.px(lo), P.py(la)); c.fillText(nom, P.px(lo), P.py(la));
      }
      c.restore();
    });
    // tropiques
    ctx.save(); ctx.strokeStyle = 'rgba(30,40,50,.55)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 1.5;
    for (const la of [23.44, -23.44]) { ctx.beginPath(); ctx.moveTo(P.x, P.py(la)); ctx.lineTo(P.x + P.w, P.py(la)); ctx.stroke(); }
    ctx.setLineDash([]); ctx.fillStyle = '#1b2a35'; ctx.font = '13px Segoe UI, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('tropique du Cancer', P.x + P.w - 6, P.py(23.44) - 4);
    ctx.fillText('tropique du Capricorne', P.x + P.w - 6, P.py(-23.44) - 4);
    ctx.restore();
    dessinerLegendeSST(ctx, 20, 26, 300, "Température de l'eau en surface, moyenne " + (mois === 9 ? 'de septembre' : 'de février') + ' (NOAA)');
    if (point) {
      const x = P.px(point.lon), y = P.py(point.lat);
      ctx.save();
      ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke();
      const t = surTerre(point.lon, point.lat) ? null : sstMer(D.sst[mois], point.lon, point.lat);
      const lat = Math.abs(point.lat).toFixed(0) + '° ' + (point.lat >= 0 ? 'N' : 'S');
      const lon = Math.abs(point.lon).toFixed(0) + '° ' + (point.lon >= 0 ? 'E' : 'O');
      // la température et la latitude, en gros ; la longitude en petit
      const l1 = t == null ? 'Continent' : 'Eau : ' + nombreFR(t) + ' °C';
      const l2 = 'Latitude : ' + lat;
      const l3 = 'longitude ' + lon;
      ctx.font = '700 17px Segoe UI, sans-serif'; const w1 = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width);
      ctx.font = '13px Segoe UI, sans-serif'; const w = Math.max(w1, ctx.measureText(l3).width) + 24;
      let bx = x + 16, by = y - 78;
      if (bx + w > LW - 4) bx = x - 16 - w;
      if (by < 4) by = y + 14;
      ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.strokeStyle = '#0b3954'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(bx, by, w, 68, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#0b3954'; ctx.textAlign = 'left';
      ctx.font = '700 17px Segoe UI, sans-serif'; ctx.fillText(l1, bx + 12, by + 21); ctx.fillText(l2, bx + 12, by + 42);
      ctx.font = '13px Segoe UI, sans-serif'; ctx.fillStyle = '#5b6b78'; ctx.fillText(l3, bx + 12, by + 60);
      ctx.restore();
    }
  }
  let raf = 0;
  const boucle = () => { dessiner(); raf = requestAnimationFrame(boucle); };
  raf = requestAnimationFrame(boucle);

  sc.cv.addEventListener('pointerdown', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    if (P.dedans(x, y)) point = { lon: P.lon(x), lat: P.lat(y) };
  });
  sc.cv.addEventListener('pointermove', (e) => {
    if (e.buttons && e.pointerType !== 'mouse') return;
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    sc.cv.style.cursor = P.dedans(x, y) ? 'crosshair' : 'default';
    if (e.buttons && P.dedans(x, y)) point = { lon: P.lon(x), lat: P.lat(y) };
  });

  return { detruire() { cancelAnimationFrame(raf); sc.arreter(); } };
}
