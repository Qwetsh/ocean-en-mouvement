// Fenêtre « Le mot latitude » : la définition, puis une animation en six étapes
// (l'équateur, l'angle, le parallèle, de 0° à 90°, sur la carte, à toi).
// Les textes viennent de contenu/textes.txt : [mot.latitude.*].
import { canvasScene } from './ui.js?v=202612160753';
import { enHTML } from './textes.js?v=202612160753';

const RAD = Math.PI / 180;
const METZ = { lat: 49.12, lon: 6.18 };      // 49° 07' N, 6° 11' E
const NB = 6;
const LW = 1000, LH = 440;
const ORANGE = '#e07a1f', ROUGE = '#c62828', OR = '#f2b01e', NUIT = '#0b3954';
// carte de l'étape 5 : même région en longitude que la carte des cyclones, toutes les latitudes
const CARTE = { lon0: -100, lon1: 20, lat0: -90, lat1: 90, x: 724, y: 34, k: 2.1 };
CARTE.w = (CARTE.lon1 - CARTE.lon0) * CARTE.k; CARTE.h = (CARTE.lat1 - CARTE.lat0) * CARTE.k;
const cx2px = (lon) => CARTE.x + (lon - CARTE.lon0) * CARTE.k;
const cy2px = (lat) => CARTE.y + (CARTE.lat1 - lat) * CARTE.k;

const lisse = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const borne = (x) => Math.max(0, Math.min(1, x));

// ---------- texture de la Terre (1 pixel = 0,5°) ----------
let TEX = null;
function texture(terres) {
  if (TEX) return TEX;
  const w = 720, h = 360;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#3f8fcc'); g.addColorStop(0.5, '#2a74b6'); g.addColorStop(1, '#3f8fcc');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = '#a8be84'; c.strokeStyle = '#6f7d58'; c.lineWidth = 0.8;
  c.beginPath();
  for (const r of terres) {
    c.moveTo((r[0] + 180) * 2, (90 - r[1]) * 2);
    for (let k = 2; k < r.length; k += 2) c.lineTo((r[k] + 180) * 2, (90 - r[k + 1]) * 2);
    c.closePath();
  }
  c.fill('evenodd'); c.stroke();
  // les régions polaires un peu plus claires (glace)
  const gl = c.createLinearGradient(0, 0, 0, h);
  gl.addColorStop(0, 'rgba(240,246,250,.85)'); gl.addColorStop(0.07, 'rgba(240,246,250,0)');
  gl.addColorStop(0.9, 'rgba(240,246,250,0)'); gl.addColorStop(0.97, 'rgba(240,246,250,.9)');
  c.fillStyle = gl; c.fillRect(0, 0, w, h);
  TEX = { cv, w, h, data: c.getImageData(0, 0, w, h).data };
  return TEX;
}

// ---------- globe (projection orthographique) ----------
// V = { cx, cy, R, lon0, tilt } ; tilt : la caméra est au-dessus de l'équateur de tilt degrés
function proj(V, lat, lon) {
  const la = lat * RAD, lo = (lon - V.lon0) * RAD;
  const X = Math.cos(la) * Math.sin(lo), Y = Math.sin(la), Z = Math.cos(la) * Math.cos(lo);
  const ct = Math.cos(V.tilt * RAD), st = Math.sin(V.tilt * RAD);
  return [V.cx + X * V.R, V.cy - (Y * ct - Z * st) * V.R, Y * st + Z * ct];
}
// point de l'écran -> [lat, lon] sur la face visible (le point est ramené sur le bord s'il en sort)
function inverse(V, sx, sy) {
  let x = (sx - V.cx) / V.R, y = -(sy - V.cy) / V.R;
  const r = Math.hypot(x, y);
  if (r > 0.999) { x *= 0.999 / r; y *= 0.999 / r; }
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const ct = Math.cos(V.tilt * RAD), st = Math.sin(V.tilt * RAD);
  const Y = y * ct + z * st, Z = -y * st + z * ct;
  return [Math.asin(Math.max(-1, Math.min(1, Y))) / RAD, V.lon0 + Math.atan2(x, Z) / RAD];
}

function rendreGlobe(off, n, V, T) {
  if (off.width !== n) { off.width = n; off.height = n; }
  const c = off.getContext('2d');
  const im = c.createImageData(n, n), d = im.data, src = T.data;
  const ct = Math.cos(V.tilt * RAD), st = Math.sin(V.tilt * RAD), l0 = V.lon0 * RAD;
  const Lx = -0.42, Ly = 0.48, Lz = 0.77, h = n / 2;
  for (let j = 0; j < n; j++) {
    const y = -((j + 0.5) - h) / h;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) - h) / h, r2 = x * x + y * y;
      if (r2 >= 1) continue;
      const z = Math.sqrt(1 - r2);
      const Y = y * ct + z * st, Z = -y * st + z * ct;
      const la = Math.asin(Y), lo = l0 + Math.atan2(x, Z);
      const latD = la / RAD; let lonD = lo / RAD;
      lonD = ((lonD + 180) % 360 + 360) % 360;
      const u = Math.min(T.w - 1, (lonD * 2) | 0), v = Math.min(T.h - 1, Math.max(0, ((90 - latD) * 2) | 0));
      const s = (v * T.w + u) * 4;
      let r = src[s], g = src[s + 1], b = src[s + 2];
      // quadrillage léger tous les 30°
      const dla = Math.abs(latD - Math.round(latD / 30) * 30), dlo = Math.abs(lonD - Math.round(lonD / 30) * 30) * Math.cos(la);
      if (dla < 0.45 || (dlo < 0.45 && Math.abs(latD) < 80)) { r = r * 0.72 + 70; g = g * 0.72 + 70; b = b * 0.72 + 70; }
      const lum = 0.42 + 0.68 * Math.max(0, x * Lx + y * Ly + z * Lz);
      const k = (j * n + i) * 4;
      d[k] = Math.min(255, r * lum); d[k + 1] = Math.min(255, g * lum); d[k + 2] = Math.min(255, b * lum);
      d[k + 3] = Math.min(255, (1 - Math.sqrt(r2)) * h * 255);
    }
  }
  c.putImageData(im, 0, 0);
}

// courbe sur le globe : f(u) -> [lat, lon], u de 0 à fin ; face cachée en pointillés pâles
function courbe(ctx, V, f, fin, styleAvant, styleArriere, n = 120) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const u = i / n * fin; pts.push(proj(V, ...f(u))); }
  for (const avant of [false, true]) {
    if (avant) styleAvant(); else { if (!styleArriere) continue; styleArriere(); }
    ctx.beginPath();
    let dedans = false;
    for (const [x, y, z] of pts) {
      const ok = avant ? z >= 0 : z < 0;
      if (ok) { dedans ? ctx.lineTo(x, y) : ctx.moveTo(x, y); dedans = true; } else dedans = false;
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function texte(ctx, s, x, y, { taille = 20, couleur = NUIT, align = 'left', gras = true, halo = true } = {}) {
  ctx.font = (gras ? '700 ' : '500 ') + taille + 'px Segoe UI, system-ui, sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (halo) { ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineJoin = 'round'; ctx.strokeText(s, x, y); }
  ctx.fillStyle = couleur; ctx.fillText(s, x, y);
}

function ecrireLat(lat) {
  const v = Math.round(Math.abs(lat));
  if (v === 0) return '0°';
  return v + '° ' + (lat > 0 ? 'N' : 'S');
}

function epingle(ctx, x, y, alpha = 1, rayon = 8) {
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = ORANGE; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, rayon, 0, 7); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// angle au centre entre la direction de A (sur l'équateur) et celle de B, ouvert à la proportion p
function angleCentre(ctx, V, A, B, p, lat, alpha = 1) {
  if (alpha <= 0) return;
  const a0 = Math.atan2(-(A[1] - V.cy), A[0] - V.cx), a1 = Math.atan2(-(B[1] - V.cy), B[0] - V.cx);
  const a = a0 + (a1 - a0) * p, r = V.R * 0.3;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(242,176,30,.42)';
  ctx.beginPath(); ctx.moveTo(V.cx, V.cy); ctx.arc(V.cx, V.cy, r, -a0, -a, a > a0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#b26a00'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(V.cx, V.cy, r, -a0, -a, a > a0); ctx.stroke();
  // rayons du centre
  ctx.strokeStyle = NUIT; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(V.cx, V.cy); ctx.lineTo(A[0], A[1]); ctx.stroke();
  const bx = V.cx + (V.R * Math.cos(a)) * Math.hypot(B[0] - V.cx, B[1] - V.cy) / V.R, by = V.cy - V.R * Math.sin(a) * Math.hypot(B[0] - V.cx, B[1] - V.cy) / V.R;
  ctx.strokeStyle = ORANGE;
  ctx.beginPath(); ctx.moveTo(V.cx, V.cy); ctx.lineTo(bx, by); ctx.stroke();
  ctx.fillStyle = NUIT; ctx.beginPath(); ctx.arc(V.cx, V.cy, 5, 0, 7); ctx.fill();
  if (p > 0.15 && Math.abs(lat) >= 4) {
    const am = (a0 + a) / 2, rl = r + 34;
    texte(ctx, Math.round(Math.abs(lat * p)) + '°', V.cx + rl * Math.cos(am), V.cy - rl * Math.sin(am), { taille: 22, couleur: '#8a4f00', align: 'center' });
  }
  ctx.restore();
}

export function ouvrirLatitude({ el, T, D }) {
  const TX = texture(D.terres);
  const TT = (k) => T('mot.latitude.' + k);

  const legende = el('div', { class: 'legende-mot' });
  const zone = el('div', { class: 'zone-mot' });
  const pastilles = el('div', { class: 'pastilles-mot' });
  const btnPrec = el('button', { class: 'btn', type: 'button' }, '◀ ' + TT('precedente'));
  const btnSuiv = el('button', { class: 'btn principal', type: 'button' }, TT('suivante') + ' ▶');
  const btnRejouer = el('button', { class: 'btn', type: 'button' }, '↺ ' + TT('rejouer'));
  const btnFermer = el('button', { class: 'btn fermer-mot', type: 'button' }, TT('fermer'));
  const boite = el('div', { class: 'boite-mot', role: 'dialog', 'aria-label': TT('titre') },
    el('div', { class: 'tete-mot' }, el('h2', null, TT('titre')), btnFermer),
    el('div', { class: 'definition-mot', html: enHTML(TT('definition')) }),
    legende, zone,
    el('div', { class: 'nav-mot' }, btnPrec, pastilles, btnSuiv, btnRejouer));
  const fen = el('div', { class: 'fenetre fenetre-mot' }, boite);
  document.body.append(fen);

  // ---------- état ----------
  let etape = 1, tau = 0, actif = true;
  const V = { cx: 500, cy: 228, R: 180, lon0: METZ.lon - 40, tilt: 22 };
  const pt = { lat: METZ.lat, lon: METZ.lon };
  let aBouge = false;          // étape 6 : l'élève a déjà déplacé le point
  let glisse = null;           // 'globe' | 'carte' pendant un glissement
  const off = document.createElement('canvas');
  let dernierGlobe = '';

  const boutonsP = [];
  for (let i = 1; i <= NB; i++) {
    const b = el('button', { class: 'pastille-mot', type: 'button', title: TT('etape.' + i + '.titre') }, String(i));
    b.addEventListener('click', () => aller(i));
    pastilles.append(b); boutonsP.push(b);
  }
  function aller(i) {
    etape = Math.max(1, Math.min(NB, i)); tau = 0;
    if (etape === 6) { pt.lat = METZ.lat; pt.lon = METZ.lon; aBouge = false; }
    legende.innerHTML = '<strong>' + TT('etape.' + etape + '.titre') + '</strong> ' + enHTML(TT('etape.' + etape)).replace(/^<p>|<\/p>$/g, '');
    boutonsP.forEach((b, k) => b.classList.toggle('actif', k + 1 === etape));
    btnPrec.disabled = etape === 1; btnSuiv.disabled = etape === NB;
    sc.cv.style.cursor = etape === 6 ? 'grab' : '';
  }
  btnPrec.addEventListener('click', () => aller(etape - 1));
  btnSuiv.addEventListener('click', () => aller(etape + 1));
  btnRejouer.addEventListener('click', () => aller(etape));

  function fermer() {
    actif = false; sc.arreter(); fen.remove();
    document.removeEventListener('keydown', clavier);
  }
  function clavier(e) {
    if (e.key === 'Escape') fermer();
    else if (e.key === 'ArrowRight') aller(etape + 1);
    else if (e.key === 'ArrowLeft') aller(etape - 1);
  }
  btnFermer.addEventListener('click', fermer);
  fen.addEventListener('pointerdown', (e) => { if (e.target === fen) fermer(); });
  document.addEventListener('keydown', clavier);

  const sc = canvasScene(zone, LW, LH, () => {});

  // ---------- glisser le point (étape 6) ----------
  function placer(e) {
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    if (glisse === 'globe') { const [la, lo] = inverse(V, x, y); pt.lat = la; pt.lon = lo; }
    else if (glisse === 'carte') {
      pt.lat = Math.max(-90, Math.min(90, CARTE.lat1 - (y - CARTE.y) / CARTE.k));
      pt.lon = Math.max(CARTE.lon0, Math.min(CARTE.lon1, CARTE.lon0 + (x - CARTE.x) / CARTE.k));
    }
    aBouge = true;
  }
  sc.cv.addEventListener('pointerdown', (e) => {
    if (etape !== 6) return;
    const [x, y] = sc.versScene(e.clientX, e.clientY);
    if (Math.hypot(x - V.cx, y - V.cy) <= V.R + 12) glisse = 'globe';
    else if (x >= CARTE.x - 10 && x <= CARTE.x + CARTE.w + 10 && y >= CARTE.y - 10 && y <= CARTE.y + CARTE.h + 10) glisse = 'carte';
    else return;
    try { sc.cv.setPointerCapture(e.pointerId); } catch (_) { /* pointeur déjà relâché */ }
    sc.cv.style.cursor = 'grabbing';
    placer(e);
  });
  sc.cv.addEventListener('pointermove', (e) => { if (glisse) placer(e); });
  const lacher = () => { glisse = null; if (etape === 6) sc.cv.style.cursor = 'grab'; };
  sc.cv.addEventListener('pointerup', lacher);
  sc.cv.addEventListener('pointercancel', lacher);

  // ---------- cibles de chaque étape ----------
  function cible() {
    const c = { cx: 500, R: 180, tilt: 0, lon0: null, spin: 0 };
    if (etape === 1) { c.tilt = 22; c.spin = -14; }
    else if (etape === 2) { c.lon0 = METZ.lon - 70; }
    else if (etape === 3) { c.tilt = 24; if (tau < 1.2) c.lon0 = METZ.lon + 55; else c.spin = -20; }
    else if (etape === 4) { c.lon0 = METZ.lon - 70; }
    else { c.cx = 268; c.R = 172; c.lon0 = -40; }
    return c;
  }
  function suivre(dt) {
    const c = cible(), k = 1 - Math.exp(-dt * 3.2);
    V.cx += (c.cx - V.cx) * k; V.R += (c.R - V.R) * k; V.tilt += (c.tilt - V.tilt) * k;
    if (c.lon0 != null) { const d = ((c.lon0 - V.lon0 + 540) % 360) - 180; V.lon0 += d * k; }
    V.lon0 += c.spin * dt;
    V.lon0 = ((V.lon0 + 540) % 360) - 180;
  }
  // latitude du point selon l'étape
  function latPoint() {
    if (etape === 4) {
      const seg = [[1.2, 3.4, 49.12, 90], [4.2, 6.4, 90, 0], [7.2, 9.4, 0, -90]];
      let l = METZ.lat;
      for (const [t0, t1, a, b] of seg) { if (tau >= t0) l = a + (b - a) * lisse((tau - t0) / (t1 - t0)); }
      return l;
    }
    if (etape === 5) return tau < 1.6 ? METZ.lat : METZ.lat * Math.cos((tau - 1.6) * 2 * Math.PI / 11);
    if (etape === 6) return pt.lat;
    return METZ.lat;
  }

  // ---------- dessin ----------
  function dessinerCarte(ctx, alpha, lat, lon) {
    if (alpha <= 0) return;
    const { x, y, w, h } = CARTE;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(11,57,84,.12)'; ctx.fillRect(x + 4, y + 5, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(TX.cv, (CARTE.lon0 + 180) * 2, 0, (CARTE.lon1 - CARTE.lon0) * 2, 360, x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let la = -80; la <= 80; la += 10) { ctx.moveTo(x, cy2px(la)); ctx.lineTo(x + w, cy2px(la)); }
    for (let lo = -90; lo <= 10; lo += 10) { ctx.moveTo(cx2px(lo), y); ctx.lineTo(cx2px(lo), y + h); }
    ctx.stroke();
    ctx.strokeStyle = ROUGE; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, cy2px(0)); ctx.lineTo(x + w, cy2px(0)); ctx.stroke();
    ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, h);
    for (const la of [90, 60, 30, 0, -30, -60, -90]) {
      texte(ctx, la === 0 ? '0°' : Math.abs(la) + '° ' + (la > 0 ? 'N' : 'S'), x - 8, cy2px(la), { taille: 16, align: 'right', couleur: la === 0 ? ROUGE : NUIT, gras: la === 0 });
      ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x - 5, cy2px(la)); ctx.lineTo(x, cy2px(la)); ctx.stroke();
    }
    texte(ctx, TT('equateur'), x + 8, cy2px(0) - 13, { taille: 15, couleur: ROUGE });
    // le parallèle du point et le point
    if (lat != null) {
      const yy = cy2px(lat);
      ctx.strokeStyle = OR; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke();
      if (lon >= CARTE.lon0 && lon <= CARTE.lon1) epingle(ctx, cx2px(lon), yy);
    }
    ctx.restore();
  }

  function compteur(ctx, x, y, titre, lat, alpha) {
    if (alpha <= 0) return;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = ORANGE; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(x, y, 196, 78, 10); ctx.fill(); ctx.stroke();
    texte(ctx, titre, x + 14, y + 20, { taille: 17, couleur: '#3a4650', halo: false });
    texte(ctx, ecrireLat(lat), x + 14, y + 53, { taille: 34, couleur: '#8a4f00', halo: false });
    ctx.restore();
  }

  function dessiner(dt) {
    sc.debut();
    const ctx = sc.ctx;
    // globe
    const s = sc.echelle(), dpr = window.devicePixelRatio || 1;
    const n = Math.max(40, Math.min(440, Math.round(2 * V.R * s * dpr)));
    // le globe n'est recalculé que s'il a tourné, penché ou changé de taille
    const cle = n + ':' + V.lon0.toFixed(2) + ':' + V.tilt.toFixed(2);
    if (cle !== dernierGlobe) { rendreGlobe(off, n, V, TX); dernierGlobe = cle; }
    // halo d'atmosphère
    const ga = ctx.createRadialGradient(V.cx, V.cy, V.R * 0.96, V.cx, V.cy, V.R * 1.1);
    ga.addColorStop(0, 'rgba(120,180,235,.55)'); ga.addColorStop(1, 'rgba(120,180,235,0)');
    ctx.fillStyle = ga; ctx.beginPath(); ctx.arc(V.cx, V.cy, V.R * 1.1, 0, 7); ctx.fill();
    ctx.drawImage(off, V.cx - V.R, V.cy - V.R, 2 * V.R, 2 * V.R);

    const lat = latPoint();
    const plat = V.tilt < 3;      // vue de côté : les angles sont vrais
    // axe et pôles
    const pn = proj(V, 90, 0), ps = proj(V, -90, 0);
    const axeA = etape <= 4 ? 1 : 0.6;
    ctx.save(); ctx.globalAlpha = axeA;
    ctx.strokeStyle = 'rgba(11,57,84,.75)'; ctx.lineWidth = 2.5;
    const ux = (pn[0] - ps[0]) / (2 * V.R), uy = (pn[1] - ps[1]) / (2 * V.R);
    ctx.beginPath(); ctx.moveTo(pn[0], pn[1]); ctx.lineTo(pn[0] + ux * 22, pn[1] + uy * 22);
    ctx.moveTo(ps[0], ps[1]); ctx.lineTo(ps[0] - ux * 22, ps[1] - uy * 22); ctx.stroke();
    texte(ctx, TT('pole-nord'), pn[0] + 14, pn[1] - 16, { taille: 17 });
    texte(ctx, TT('pole-sud'), ps[0] + 14, ps[1] + 18, { taille: 17 });
    ctx.restore();

    // équateur
    const pEq = etape === 1 ? lisse(tau / 1.8) : 1;
    courbe(ctx, V, (u) => [0, V.lon0 - 180 + u * 360], pEq,
      () => { ctx.strokeStyle = ROUGE; ctx.lineWidth = 4; },
      () => { ctx.strokeStyle = 'rgba(198,40,40,.35)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); });
    // étiquettes de l'étape 1
    if (etape === 1) {
      const a = lisse((tau - 1.8) / 0.8);
      ctx.save(); ctx.globalAlpha = a;
      texte(ctx, TT('equateur') + ' (0°)', V.cx + V.R + 16, V.cy, { taille: 20, couleur: ROUGE });
      texte(ctx, TT('hemisphere-nord'), V.cx + V.R * 0.78 + 30, V.cy - V.R * 0.62, { taille: 20 });
      texte(ctx, TT('hemisphere-sud'), V.cx + V.R * 0.78 + 30, V.cy + V.R * 0.62, { taille: 20 });
      ctx.restore();
    } else {
      texte(ctx, TT('equateur'), V.cx - V.R - 12, V.cy - 14, { taille: 17, couleur: ROUGE, align: 'right' });
    }

    // étape 2 : Metz et l'angle
    if (etape === 2) {
      const M = proj(V, METZ.lat, METZ.lon), A = proj(V, 0, METZ.lon);
      const aPin = lisse((tau - 1.1) / 0.5);
      // méridien de Metz, de l'équateur à Metz
      const pm = lisse((tau - 3.6) / 1.6);
      if (pm > 0) courbe(ctx, V, (u) => [u * METZ.lat, METZ.lon], pm, () => { ctx.strokeStyle = OR; ctx.lineWidth = 4; }, null, 40);
      if (tau > 1.8) {
        const pa = lisse((tau - 1.8) / 0.8), pb = lisse((tau - 2.6) / 0.8);
        // rayon vers l'équateur, puis vers Metz
        ctx.save(); ctx.strokeStyle = NUIT; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(V.cx, V.cy); ctx.lineTo(V.cx + (A[0] - V.cx) * pa, V.cy + (A[1] - V.cy) * pa); ctx.stroke();
        if (pb > 0) { ctx.strokeStyle = ORANGE; ctx.beginPath(); ctx.moveTo(V.cx, V.cy); ctx.lineTo(V.cx + (M[0] - V.cx) * pb, V.cy + (M[1] - V.cy) * pb); ctx.stroke(); }
        ctx.fillStyle = NUIT; ctx.beginPath(); ctx.arc(V.cx, V.cy, 5, 0, 7); ctx.fill();
        ctx.restore();
        texte(ctx, TT('centre'), V.cx - 10, V.cy + 26, { taille: 17, align: 'right' });
      }
      const pang = lisse((tau - 3.6) / 1.6);
      if (pang > 0 && plat) angleCentre(ctx, V, A, M, pang, METZ.lat);
      epingle(ctx, M[0], M[1], aPin);
      if (aPin > 0) texte(ctx, 'Metz', M[0] + 14, M[1] - 14, { taille: 20 });
      compteur(ctx, 16, 14, TT('compteur.metz'), METZ.lat * pang, lisse((tau - 3.4) / 0.4));
    }

    // étape 3 : le parallèle de Metz
    if (etape === 3) {
      const pp = lisse((tau - 0.6) / 1.6);
      courbe(ctx, V, (u) => [METZ.lat, V.lon0 - 180 + u * 360], pp,
        () => { ctx.strokeStyle = OR; ctx.lineWidth = 4.5; },
        () => { ctx.strokeStyle = 'rgba(242,176,30,.5)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); });
      const M = proj(V, METZ.lat, METZ.lon);
      if (M[2] > 0) { epingle(ctx, M[0], M[1]); texte(ctx, 'Metz', M[0] + 14, M[1] - 14, { taille: 20 }); }
      // nom du parallèle, à droite du cercle
      const D = proj(V, METZ.lat, V.lon0 + 90);
      ctx.save(); ctx.globalAlpha = pp;
      texte(ctx, TT('parallele'), D[0] + 14, D[1] - 4, { taille: 20, couleur: '#8a4f00' });
      ctx.restore();
      compteur(ctx, 16, 14, TT('compteur.metz'), METZ.lat, 1);
    }

    // étapes 4, 5, 6 : un point qui se déplace, son parallèle et l'angle
    if (etape >= 4) {
      const lon = etape === 6 ? pt.lon : METZ.lon;
      const P = proj(V, lat, lon);
      // le parallèle, vu de côté : un trait horizontal d'un bord à l'autre du globe
      const yy = V.cy - V.R * Math.sin(lat * RAD), dx = V.R * Math.cos(lat * RAD);
      const a = etape === 4 ? lisse((tau - 0.8) / 0.6) : 1;
      ctx.save(); ctx.globalAlpha = a;
      ctx.strokeStyle = OR; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(V.cx - dx, yy); ctx.lineTo(V.cx + dx, yy); ctx.stroke();
      ctx.restore();
      if (plat) {
        // angle au centre : vers le bord du globe, là où il est vrai
        const A = [V.cx + V.R, V.cy], B = [V.cx + dx, yy];
        angleCentre(ctx, V, A, B, 1, lat, a);
      }
      if (P[2] > -0.05) epingle(ctx, P[0], P[1], a, 9);
      if (etape === 4) {
        const nom = Math.abs(lat - 90) < 0.5 ? TT('pole-nord') : Math.abs(lat + 90) < 0.5 ? TT('pole-sud') : Math.abs(lat) < 0.5 && tau > 6 ? TT('equateur') : null;
        if (nom) texte(ctx, nom + ' : ' + ecrireLat(lat), 22, 116, { taille: 22, couleur: '#8a4f00' });
        compteur(ctx, 16, 14, TT('compteur.point'), lat, a);
      } else {
        const ac = etape === 5 ? lisse((tau - 0.5) / 0.9) : 1;
        dessinerCarte(ctx, ac, lat, lon);
        // lien entre le globe et la carte
        ctx.save(); ctx.globalAlpha = ac * 0.8;
        ctx.strokeStyle = '#b26a00'; ctx.lineWidth = 2; ctx.setLineDash([5, 6]);
        ctx.beginPath(); ctx.moveTo(V.cx + dx + 6, yy); ctx.lineTo(CARTE.x - 62, cy2px(lat)); ctx.stroke();
        ctx.restore();
        compteur(ctx, 470, 12, TT('compteur.point'), lat, ac);
        if (etape === 6 && !aBouge) {
          // invitation : un cercle qui bat autour du point
          const r = 14 + 6 * (0.5 + 0.5 * Math.sin(performance.now() / 260));
          ctx.save(); ctx.strokeStyle = ORANGE; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(P[0], P[1], r, 0, 7); ctx.stroke(); ctx.restore();
          texte(ctx, TT('glisse'), P[0] - 20, P[1] - 34, { taille: 18, align: 'center', couleur: '#8a4f00' });
        }
      }
    }
  }

  let avant = performance.now();
  function boucle(t) {
    if (!actif || !document.body.contains(fen)) { actif = false; sc.arreter(); return; }
    const dt = Math.min(0.1, (t - avant) / 1000); avant = t;
    tau += dt;
    suivre(dt);
    dessiner(dt);
    requestAnimationFrame(boucle);
  }
  aller(1);
  requestAnimationFrame(boucle);
  btnSuiv.focus();
  return { fermer };
}
