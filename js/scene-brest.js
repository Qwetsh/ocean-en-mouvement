// Étape 3 des Courants : l'hiver à Brest et à Québec.
import { canvasScene, caseACocher, nombreFR, plusOptions } from './ui.js?v=202612140041';
import { projection, hauteurPour, dessinerSST, dessinerTerres, dessinerQuadrillage, dessinerLegendeSST } from './carte.js?v=202612140041';

const REG = { lon0: -95, lon1: 15, lat0: 22, lat1: 68 };
const GULF = [[-80.5, 25], [-79.6, 30], [-76, 34.5], [-71, 37.8], [-62, 40], [-50, 42], [-40, 45], [-30, 48.5], [-20, 51.5], [-12, 54.5]];
const AIR = {
  brest: [[-42, 45], [-30, 46.5], [-18, 47.6], [-10, 48.2], [-4.42, 48.45]],
  quebec: [[-97, 50], [-90, 48.8], [-83, 47.6], [-77, 47], [-71.38, 46.8]],
};

export function sceneBrest({ zone, outils, pied, T, D, el }) {
  const LW = 1000, LH = Math.round(hauteurPour(REG, 1000));
  const P = projection(REG, 0, 0, LW, LH);
  const V = D.valeurs.villes;
  const choisies = new Set();
  let montrerLat = true, montrerGulf = false, montrerVents = true;   // Gulf Stream : seulement avec l'« À savoir » de la question 6, ou par les options
  let air = null;

  const btnAir = el('button', { class: 'btn principal' }, T('bouton.air'));
  btnAir.addEventListener('click', () => { air = { t0: performance.now() }; });
  const opt = plusOptions(el, T);
  const caseGulf = caseACocher(el, 'Gulf Stream', false, v => { montrerGulf = v; });
  opt.boite.append(
    caseACocher(el, 'Latitudes', true, v => { montrerLat = v; }),
    caseGulf,
    caseACocher(el, "Vents d'ouest", true, v => { montrerVents = v; }));
  outils.append(
    el('span', { class: 'etiquette' }, 'Clique sur une ville de la carte.'),
    btnAir, opt.bouton, opt.boite);

  const sc = canvasScene(zone, LW, LH, null);
  const ctx = sc.ctx;

  function chemin(points, t, couleur, largeur, tirets) {
    ctx.save();
    ctx.strokeStyle = couleur; ctx.lineWidth = largeur; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (tirets) { ctx.setLineDash(tirets); ctx.lineDashOffset = -t / 40; }
    ctx.beginPath();
    points.forEach(([lo, la], i) => { const x = P.px(lo), y = P.py(la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
    ctx.setLineDash([]);
    if (!tirets) {
      const [a, b] = [points[points.length - 2], points[points.length - 1]];
      const x1 = P.px(b[0]), y1 = P.py(b[1]), an = Math.atan2(y1 - P.py(a[1]), x1 - P.px(a[0]));
      ctx.fillStyle = couleur; ctx.beginPath();
      ctx.moveTo(x1 + 10 * Math.cos(an), y1 + 10 * Math.sin(an));
      ctx.lineTo(x1 - 16 * Math.cos(an - 0.6), y1 - 16 * Math.sin(an - 0.6));
      ctx.lineTo(x1 - 16 * Math.cos(an + 0.6), y1 - 16 * Math.sin(an + 0.6)); ctx.fill();
    }
    ctx.restore();
  }

  function fleche(x, y, l) {
    const dy = -l * 0.12;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y + dy);
    ctx.moveTo(x + l, y + dy); ctx.lineTo(x + l - 11, y + dy - 7);
    ctx.moveTo(x + l, y + dy); ctx.lineTo(x + l - 11, y + dy + 7); ctx.stroke();
  }

  function carteVille(id) {
    const v = V[id];
    const x = P.px(v.lon), y = P.py(v.lat);
    const w = 300, h = 112;
    // les deux fiches au-dessus de leur ville : elles ne cachent ni le Gulf Stream, ni la légende, ni l'une l'autre
    let bx = id === 'brest' ? x - w - 40 : x - 150, by = y - h - 45;
    if (by < 100) by = 100;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.strokeStyle = '#0b3954'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(id === 'brest' ? bx + w : x, id === 'brest' ? by + h * 0.7 : by + h); ctx.lineTo(x, y); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(bx, by, w, h, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0b3954'; ctx.font = '700 19px Segoe UI, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(v.nom, bx + 12, by + 25);
    ctx.font = '15px Segoe UI, sans-serif'; ctx.fillStyle = '#1b2a35';
    ctx.fillText('Latitude : ' + nombreFR(v.lat, 1) + '° N', bx + 12, by + 49);
    ctx.fillText('Air, moyenne de janvier :', bx + 12, by + 72);
    ctx.font = '700 16px Segoe UI, sans-serif';
    ctx.fillText(nombreFR(v.janvier, 1) + ' °C', bx + 196, by + 72);
    ctx.font = '14px Segoe UI, sans-serif'; ctx.fillStyle = '#3a4650';
    ctx.fillText('Eau de mer voisine en janvier : environ ' + Math.round(v.eau) + ' °C', bx + 12, by + 96);
    ctx.restore();
  }

  function dessiner(t) {
    sc.debut();
    sc.fond('brest', (c) => {
      dessinerSST(c, P, D.sst[1]);
      dessinerTerres(c, P, D.terres);
      dessinerQuadrillage(c, P, 5);
    });
    if (montrerVents) {
      ctx.save(); ctx.strokeStyle = 'rgba(40,50,70,.7)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      const dec = (t / 30) % 150;
      for (const la of [42, 51, 60]) for (let x0 = -150; x0 < LW; x0 += 150) {
        const x = x0 + dec + (la === 51 ? 60 : 0), y = P.py(la);
        if (x < 40 || x > LW - 70) continue;
        fleche(x, y, 56);
      }
      // étiquette en haut à gauche, sous la légende (les fiches des villes et les messages sont ailleurs)
      const tx = 26, ty = 90;
      ctx.font = '600 15px Segoe UI, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(tx - 6, ty - 16, 258, 22);
      ctx.fillStyle = '#1b2a35'; ctx.textAlign = 'left'; ctx.fillText("Vents d'ouest (les plus fréquents)", tx, ty);
      ctx.restore();
    }
    if (montrerGulf) {
      chemin(GULF, t, '#c0392b', 9, null);
      chemin(GULF, t, 'rgba(255,225,205,.95)', 3, [10, 14]);
      ctx.save(); ctx.font = '700 16px Segoe UI, sans-serif'; ctx.textAlign = 'left';
      const x = P.px(-67), y = P.py(34);
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(x - 4, y - 16, 228, 22);
      ctx.fillStyle = '#8e1f14'; ctx.fillText('Gulf Stream (trajet simplifié)', x, y);
      ctx.restore();
    }
    for (const id of ['brest', 'quebec']) {
      const v = V[id], x = P.px(v.lon), y = P.py(v.lat);
      if (montrerLat && choisies.has(id)) {
        ctx.save(); ctx.strokeStyle = id === 'brest' ? '#0b6aa2' : '#7a3d9a'; ctx.lineWidth = 2.5; ctx.setLineDash([10, 7]);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(LW, y); ctx.stroke(); ctx.restore();
      }
    }
    if (air) {
      const a = Math.min(1, (t - air.t0) / 6000);
      for (const id of ['brest', 'quebec']) {
        const pts = AIR[id];
        const n = (pts.length - 1) * a, i = Math.min(pts.length - 2, Math.floor(n)), f = n - i;
        const lo = pts[i][0] + f * (pts[i + 1][0] - pts[i][0]), la = pts[i][1] + f * (pts[i + 1][1] - pts[i][1]);
        const c = id === 'brest' ? '#0b6aa2' : '#7a3d9a';
        ctx.save();
        ctx.strokeStyle = c; ctx.lineWidth = 4; ctx.setLineDash([3, 8]); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(P.px(pts[0][0]), P.py(pts[0][1]));
        for (let k = 1; k <= i; k++) ctx.lineTo(P.px(pts[k][0]), P.py(pts[k][1]));
        ctx.lineTo(P.px(lo), P.py(la)); ctx.stroke(); ctx.setLineDash([]);
        const x = P.px(lo), y = P.py(la);
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = '700 12px Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('air', x, y + 4);
        ctx.restore();
      }
    }
    for (const id of ['brest', 'quebec']) {
      const v = V[id], x = P.px(v.lon), y = P.py(v.lat);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0b3954'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 10, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#0b3954'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill();
      ctx.font = '700 17px Segoe UI, sans-serif'; ctx.textAlign = id === 'brest' ? 'left' : 'right';
      const lx = id === 'brest' ? x + 14 : x - 14;
      ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.strokeText(v.nom, lx, y - 12); ctx.fillStyle = '#0b3954'; ctx.fillText(v.nom, lx, y - 12);
    }
    // légende en haut à gauche : les fiches des villes ne la cachent pas
    dessinerLegendeSST(ctx, 20, 30, 270, "Température de l'eau en janvier");
    for (const id of choisies) carteVille(id);
    // les deux phrases s'affichent dès le clic sur « D'où vient l'air ? », pendant que les bulles avancent
    if (air) {
      ctx.save(); ctx.font = '600 17px Segoe UI, sans-serif'; ctx.textAlign = 'left';
      let y = 8;
      // en haut à droite : ni la légende (à gauche) ni les fiches des villes (plus bas) ne les cachent
      for (const [txt, c] of [[T('courants.3.air.brest'), '#0b6aa2'], [T('courants.3.air.quebec'), '#7a3d9a']]) {
        const w = Math.min(LW - 320, ctx.measureText(txt).width + 24), x0 = LW - 10 - w;
        ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.strokeStyle = c; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(x0, y, w, 32, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c; ctx.fillText(txt, x0 + 12, y + 22);
        y += 38;
      }
      ctx.restore();
    }
  }
  let raf = 0;
  const boucle = (t) => { dessiner(t); raf = requestAnimationFrame(boucle); };
  raf = requestAnimationFrame(boucle);

  const proche = (x, y) => ['brest', 'quebec'].find(id => Math.hypot(x - P.px(V[id].lon), y - P.py(V[id].lat)) < 36);
  sc.cv.addEventListener('pointerdown', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    const id = proche(x, y);
    if (id) { if (choisies.has(id)) choisies.delete(id); else choisies.add(id); }
  });
  sc.cv.addEventListener('pointermove', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    sc.cv.style.cursor = proche(x, y) ? 'pointer' : 'default';
  });

  pied.append(el('p', { style: 'font-size:.85rem;color:#5b6b78;margin:4px 0' },
    "Air : moyennes de janvier 1991-2020 (Météo-France pour Brest, Environnement Canada pour Québec). Eau : moyennes de janvier 1991-2020 (NOAA)."));

  return {
    asavoir(n) { if (n === 6) { montrerGulf = true; caseGulf.input.checked = true; } },
    detruire() { cancelAnimationFrame(raf); sc.arreter(); },
  };
}
