// Étape 3 des Courants : l'hiver à Brest et à Québec.
import { canvasScene, caseACocher, nombreFR, plusOptions } from './ui.js?v=202612160700';
import { projection, hauteurPour, dessinerSST, dessinerTerres, dessinerQuadrillage, dessinerLegendeSST } from './carte.js?v=202612160700';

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

  const COUL = { brest: '#0b6aa2', quebec: '#7a3d9a' };
  const ORIGINE = { brest: 'océan Atlantique', quebec: 'continent' };
  let survol = null;

  function cartouche(x, y, w, h, bord = '#c3d0da') {
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = bord; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill(); ctx.stroke();
  }

  // ligne lissée (Catmull-Rom) en points de la scène, avec la distance parcourue à chaque point
  function lisser(lonlat, pas = 8) {
    const q = lonlat.map(([lo, la]) => [P.px(lo), P.py(la)]);
    const out = [];
    for (let k = 0; k < q.length - 1; k++) {
      const p0 = q[Math.max(0, k - 1)], p1 = q[k], p2 = q[k + 1], p3 = q[Math.min(q.length - 1, k + 2)];
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / pas));
      for (let m = 0; m < n; m++) {
        const u = m / n, u2 = u * u, u3 = u2 * u;
        out.push([0, 1].map(c => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * u + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * u3)));
      }
    }
    out.push(q[q.length - 1]);
    const d = [0];
    for (let k = 1; k < out.length; k++) d.push(d[k - 1] + Math.hypot(out[k][0] - out[k - 1][0], out[k][1] - out[k - 1][1]));
    return { p: out, d, L: d[d.length - 1] };
  }
  function auPoint(c, sv) {       // point et direction à la distance sv le long de la ligne
    sv = Math.max(0, Math.min(c.L, sv));
    let k = 1; while (k < c.d.length - 1 && c.d[k] < sv) k++;
    const a = c.p[k - 1], b = c.p[k], f = (sv - c.d[k - 1]) / Math.max(1e-6, c.d[k] - c.d[k - 1]);
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), Math.atan2(b[1] - a[1], b[0] - a[0])];
  }
  function tracer(c, s0, s1) {
    const [x0, y0] = auPoint(c, s0); ctx.moveTo(x0, y0);
    for (let k = 0; k < c.p.length; k++) if (c.d[k] > s0 && c.d[k] < s1) ctx.lineTo(c.p[k][0], c.p[k][1]);
    const [x1, y1] = auPoint(c, s1); ctx.lineTo(x1, y1);
  }
  const lGulf = lisser(GULF);
  const lAir = { brest: lisser(AIR.brest), quebec: lisser(AIR.quebec) };

  // ---------- vents d'ouest : filets qui glissent d'ouest en est ----------
  function dessinerVents(t) {
    ctx.save(); ctx.lineCap = 'round';
    const L = 66, seg = 8, v = 34;
    for (const [la, ph] of [[33, 0], [42, 0.45], [51, 0.2], [60, 0.7]]) {
      const y = P.py(la);
      for (let x0 = -170; x0 < LW + 170; x0 += 170) {
        const tete = x0 + ((t / 1000 * v + ph * 170) % 170);
        const yy = x => y + Math.sin(x / 40 + la) * 3;
        for (let k = 0; k < seg; k++) {
          const xa = tete - L * (1 - k / seg), xb = tete - L * (1 - (k + 1) / seg);
          if (xa < 8 || xb > LW - 8) continue;
          const a = (k + 1) / seg;
          ctx.strokeStyle = `rgba(15,25,40,${(0.28 * a).toFixed(3)})`; ctx.lineWidth = 4.5;
          ctx.beginPath(); ctx.moveTo(xa, yy(xa)); ctx.lineTo(xb, yy(xb)); ctx.stroke();
          ctx.strokeStyle = `rgba(255,255,255,${(0.85 * a).toFixed(3)})`; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(xa, yy(xa)); ctx.lineTo(xb, yy(xb)); ctx.stroke();
        }
        if (tete > 20 && tete < LW - 8) {
          ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(tete - 8, yy(tete) - 5); ctx.lineTo(tete, yy(tete)); ctx.lineTo(tete - 8, yy(tete) + 5); ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // ---------- Gulf Stream : ruban chaud qui s'affine, reflets qui coulent vers le nord-est ----------
  function dessinerGulf(t) {
    const c = lGulf, n = c.p.length, larg = sv => 15 - 9 * sv / c.L;
    const g = [], d = [];
    for (let k = 0; k < n; k++) {
      const a = c.p[Math.max(0, k - 1)], b = c.p[Math.min(n - 1, k + 1)];
      const an = Math.atan2(b[1] - a[1], b[0] - a[0]), w = larg(c.d[k]) / 2;
      g.push([c.p[k][0] - Math.sin(an) * w, c.p[k][1] + Math.cos(an) * w]);
      d.push([c.p[k][0] + Math.sin(an) * w, c.p[k][1] - Math.cos(an) * w]);
    }
    ctx.save();
    ctx.beginPath(); g.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    for (let k = n - 1; k >= 0; k--) ctx.lineTo(d[k][0], d[k][1]);
    ctx.closePath();
    const [xs, ys] = c.p[0], [xe, ye] = c.p[n - 1];
    const gr = ctx.createLinearGradient(xs, ys, xe, ye);
    gr.addColorStop(0, '#b8231a'); gr.addColorStop(1, '#f28c3a');
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = gr; ctx.fill();
    // pointe au bout du courant
    const [x1, y1, an] = auPoint(c, c.L);
    ctx.fillStyle = '#ee7a3c'; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1 + 14 * Math.cos(an), y1 + 14 * Math.sin(an));
    ctx.lineTo(x1 + 9 * Math.cos(an + 1.57), y1 + 9 * Math.sin(an + 1.57));
    ctx.lineTo(x1 + 9 * Math.cos(an - 1.57), y1 + 9 * Math.sin(an - 1.57)); ctx.closePath(); ctx.stroke(); ctx.fill();
    // reflets qui coulent
    ctx.lineCap = 'round';
    for (let k = 0; k < Math.floor(c.L / 70); k++) {
      const s0 = (t / 1000 * 45 + k * 70) % c.L, s1 = Math.min(c.L - 4, s0 + 24);
      if (s1 <= s0) continue;
      ctx.strokeStyle = 'rgba(255,244,228,.95)'; ctx.lineWidth = Math.max(2, larg(s0) * 0.42);
      ctx.beginPath(); tracer(c, s0, s1); ctx.stroke();
    }
    ctx.font = '700 15px Segoe UI, sans-serif'; ctx.textAlign = 'left';
    const txt = 'Gulf Stream (trajet simplifié)', x = P.px(-67), y = P.py(34), w = ctx.measureText(txt).width + 18;
    cartouche(x - 9, y - 18, w, 26, '#e3a48e');
    ctx.fillStyle = '#8e1f14'; ctx.fillText(txt, x, y);
    ctx.restore();
  }

  // ---------- air : ruban translucide, chevrons qui avancent, pointe au bord de la ville ----------
  function dessinerAir(id, t, a) {
    const c = lAir[id], col = COUL[id], fin = c.L - 16, tete = fin * a;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); tracer(c, 0, Math.max(1, tete - 6));
    ctx.strokeStyle = '#fff'; ctx.globalAlpha = 0.55; ctx.lineWidth = 24; ctx.stroke();   // liseré clair : le ruban se voit aussi sur la mer
    ctx.strokeStyle = col; ctx.globalAlpha = 0.4; ctx.lineWidth = 19; ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = col; ctx.lineWidth = 3;
    for (let s0 = (t / 1000 * 30) % 34; s0 < tete - 16; s0 += 34) {
      const [x, y, an] = auPoint(c, s0);
      ctx.beginPath();
      ctx.moveTo(x - 6 * Math.cos(an) + 6 * Math.sin(an), y - 6 * Math.sin(an) - 6 * Math.cos(an));
      ctx.lineTo(x, y);
      ctx.lineTo(x - 6 * Math.cos(an) - 6 * Math.sin(an), y - 6 * Math.sin(an) + 6 * Math.cos(an));
      ctx.stroke();
    }
    const [x, y, an] = auPoint(c, tete);
    ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 4 * Math.cos(an), y + 4 * Math.sin(an));
    ctx.lineTo(x - 16 * Math.cos(an) + 13 * Math.sin(an), y - 16 * Math.sin(an) - 13 * Math.cos(an));
    ctx.lineTo(x - 16 * Math.cos(an) - 13 * Math.sin(an), y - 16 * Math.sin(an) + 13 * Math.cos(an));
    ctx.closePath(); ctx.stroke(); ctx.fill();
    // d'où part l'air
    const [x0, y0] = auPoint(c, 0), txt = 'air venu : ' + ORIGINE[id];
    ctx.font = '600 14px Segoe UI, sans-serif';
    const w = ctx.measureText(txt).width + 16, xl = Math.max(8, Math.min(LW - w - 8, x0 - w / 2)), yl = y0 + (id === 'quebec' ? 46 : 16);   // Québec : sous le nom de la ville
    cartouche(xl, yl, w, 24, col);
    ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.fillText(txt, xl + 8, yl + 17);
    ctx.restore();
  }

  // ---------- villes en épingle ----------
  function dessinerVille(id, t) {
    const v = V[id], x = P.px(v.lon), y = P.py(v.lat), col = COUL[id], hy = y - 25;
    ctx.save();
    if (survol === id) {
      const r = 20 + 3 * Math.sin(t / 220);
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, hy + 4, r, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x, y, 7, 2.6, 0, 0, 7); ctx.fill();
    ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - 4, y - 9, x - 11, y - 15, x - 11, hy);
    ctx.arc(x, hy, 11, Math.PI, 0);
    ctx.bezierCurveTo(x + 11, y - 15, x + 4, y - 9, x, y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, hy, 4.2, 0, 7); ctx.fill();
    ctx.font = '700 16px Segoe UI, sans-serif';
    const w = ctx.measureText(v.nom).width + 16, xl = id === 'brest' ? x + 15 : x - 15 - w;
    cartouche(xl, hy - 13, w, 26, col);
    ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.fillText(v.nom, xl + 8, hy + 6);
    ctx.restore();
  }

  function carteVille(id) {
    const v = V[id], col = COUL[id];
    const x = P.px(v.lon), y = P.py(v.lat);
    const w = 318, h = 112;
    // au-dessus de leur ville, avec un écart entre les deux ; ni la légende ni les phrases de l'air ne sont cachées
    const bx = id === 'brest' ? x - w - 36 : x - 150, by = Math.max(id === 'brest' ? 84 : 100, y - h - 46);
    ctx.save();
    ctx.strokeStyle = col; ctx.lineWidth = 2;
    ctx.beginPath();
    if (id === 'brest') { ctx.moveTo(bx + w, by + h - 18); ctx.lineTo(x - 8, y - 30); } else { ctx.moveTo(x, by + h); ctx.lineTo(x, y - 38); }
    ctx.stroke();
    ctx.shadowColor = 'rgba(0,25,50,.25)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(bx, by, w, h, 10); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(bx, by, w, 28, [10, 10, 0, 0]); ctx.fill();
    ctx.strokeStyle = col; ctx.beginPath(); ctx.roundRect(bx, by, w, h, 10); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '700 18px Segoe UI, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(v.nom, bx + 12, by + 20);
    ctx.fillStyle = '#1b2a35'; ctx.font = '15px Segoe UI, sans-serif';
    ctx.fillText('Air, moyenne de janvier :', bx + 12, by + 54);
    ctx.font = '700 25px Segoe UI, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(nombreFR(v.janvier, 1) + ' °C', bx + w - 12, by + 56);
    ctx.font = '15px Segoe UI, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('Latitude : ' + nombreFR(v.lat, 1) + '° N', bx + 12, by + 78);
    ctx.fillStyle = '#3a4650';
    ctx.fillText('Eau de mer voisine en janvier : environ ' + Math.round(v.eau) + ' °C', bx + 12, by + 101);
    ctx.restore();
  }

  function dessinerFond(c) {
    dessinerSST(c, P, D.sst[1]);
    const gr = c.createLinearGradient(0, 0, 0, LH);
    gr.addColorStop(0, '#e2ddd0'); gr.addColorStop(1, '#cfc7b2');
    c.save(); c.shadowColor = 'rgba(0,30,60,.45)'; c.shadowBlur = 7; c.shadowOffsetX = 1.5; c.shadowOffsetY = 2;
    dessinerTerres(c, P, D.terres, gr);
    c.restore();
    dessinerQuadrillage(c, P, 5);
    c.strokeStyle = 'rgba(11,57,84,.55)'; c.lineWidth = 2; c.strokeRect(1, 1, LW - 2, LH - 2);
  }

  function dessiner(t) {
    sc.debut();
    sc.fond('brest', dessinerFond);
    if (montrerVents) dessinerVents(t);
    if (montrerGulf) dessinerGulf(t);
    for (const id of ['brest', 'quebec']) {
      const y = P.py(V[id].lat);
      if (montrerLat && choisies.has(id)) {
        ctx.save(); ctx.strokeStyle = 'rgba(25,35,45,.7)'; ctx.lineWidth = 2; ctx.setLineDash([10, 7]);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(LW, y); ctx.stroke(); ctx.restore();
      }
    }
    if (air) {
      const a = Math.min(1, (t - air.t0) / 6000);
      for (const id of ['brest', 'quebec']) dessinerAir(id, t, a);
    }
    for (const id of ['brest', 'quebec']) dessinerVille(id, t);
    // légende et vents d'ouest dans un même cartouche, en haut à gauche
    ctx.save();
    cartouche(8, 4, 302, montrerVents ? 90 : 70);
    dessinerLegendeSST(ctx, 20, 30, 270, "Température de l'eau en janvier");
    if (montrerVents) {
      ctx.lineCap = 'round'; ctx.strokeStyle = '#5b6b78'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(22, 78); ctx.lineTo(50, 78); ctx.moveTo(43, 73); ctx.lineTo(50, 78); ctx.lineTo(43, 83); ctx.stroke();
      ctx.fillStyle = '#1b2a35'; ctx.font = '600 14px Segoe UI, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText("Vents d'ouest (les plus fréquents)", 60, 83);
    }
    ctx.restore();
    for (const id of choisies) carteVille(id);
    // les deux phrases s'affichent dès le clic sur « D'où vient l'air ? », pendant que les rubans avancent
    if (air) {
      ctx.save(); ctx.font = '600 16px Segoe UI, sans-serif'; ctx.textAlign = 'left';
      let y = 6;
      // en haut à droite : ni la légende (à gauche) ni les fiches des villes (plus bas) ne les cachent
      for (const [txt, c] of [[T('courants.3.air.brest'), COUL.brest], [T('courants.3.air.quebec'), COUL.quebec]]) {
        const w = Math.min(LW - 330, ctx.measureText(txt).width + 24), x0 = LW - 10 - w;
        cartouche(x0, y, w, 30, c);
        ctx.fillStyle = c; ctx.fillText(txt, x0 + 12, y + 21);
        y += 36;
      }
      ctx.restore();
    }
  }
  let raf = 0;
  const boucle = (t) => { dessiner(t); raf = requestAnimationFrame(boucle); };
  raf = requestAnimationFrame(boucle);

  const proche = (x, y) => ['brest', 'quebec'].find(id => Math.hypot(x - P.px(V[id].lon), y + 14 - P.py(V[id].lat)) < 36);   // l'épingle monte au-dessus de la ville
  sc.cv.addEventListener('pointerdown', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    const id = proche(x, y);
    if (id) { if (choisies.has(id)) choisies.delete(id); else choisies.add(id); }
  });
  sc.cv.addEventListener('pointerleave', () => { survol = null; });
  sc.cv.addEventListener('pointermove', (e) => {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    survol = proche(x, y) || null;
    sc.cv.style.cursor = survol ? 'pointer' : 'default';
  });

  pied.append(el('p', { style: 'font-size:.85rem;color:#5b6b78;margin:4px 0' },
    "Air : moyennes de janvier 1991-2020 (Météo-France pour Brest, Environnement Canada pour Québec). Eau : moyennes de janvier 1991-2020 (NOAA)."));

  return {
    asavoir(n) { if (n === 6) { montrerGulf = true; caseGulf.input.checked = true; } },
    detruire() { cancelAnimationFrame(raf); sc.arreter(); },
  };
}
