// Cartes : projection, température de l'eau (NOAA OI SST), terres (Natural Earth), quadrillage.
import { couleurSST } from './ui.js?v=202612131817';

// Projection équirectangulaire d'une région dans un rectangle (x, y, w, h) du repère de la scène.
export function projection(reg, x, y, w, h) {
  const { lon0, lon1, lat0, lat1 } = reg;
  return {
    reg, x, y, w, h,
    px: (lon) => x + (lon - lon0) / (lon1 - lon0) * w,
    py: (lat) => y + (lat1 - lat) / (lat1 - lat0) * h,
    lon: (X) => lon0 + (X - x) / w * (lon1 - lon0),
    lat: (Y) => lat1 - (Y - y) / h * (lat1 - lat0),
    dedans: (X, Y) => X >= x && X <= x + w && Y >= y && Y <= y + h,
  };
}

// hauteur conseillée pour une largeur donnée (facteur cosinus de la latitude moyenne)
export function hauteurPour(reg, w) {
  const c = Math.cos((reg.lat0 + reg.lat1) / 2 * Math.PI / 180);
  return w * (reg.lat1 - reg.lat0) / ((reg.lon1 - reg.lon0) * Math.max(c, 0.75));
}

// température de l'eau (°C) en un point, ou null sur terre
export function sstEn(grille, lon, lat, delta = 0) {
  let i = Math.floor(90 - lat), j = Math.floor(lon + 180);
  if (i < 0) i = 0; if (i > 179) i = 179;
  j = ((j % 360) + 360) % 360;
  const v = grille[i * 360 + j];
  return v === 255 ? null : v / 7 - 2 + delta;
}

const cacheImages = new WeakMap();
// image de la température (1 pixel par degré) pour une grille et un réchauffement donnés
function imageSST(grille, delta) {
  if (!cacheImages.has(grille)) cacheImages.set(grille, new Map());
  const parGrille = cacheImages.get(grille);
  if (parGrille.has(delta)) return parGrille.get(delta);
  const cv = document.createElement('canvas'); cv.width = 360; cv.height = 180;
  const c = cv.getContext('2d'), im = c.createImageData(360, 180);
  for (let p = 0; p < 360 * 180; p++) {
    const v = grille[p];
    if (v === 255) { im.data[4 * p + 3] = 0; continue; }
    const t = v / 7 - 2 + delta, col = couleurSST(t);
    im.data[4 * p] = col[0]; im.data[4 * p + 1] = col[1]; im.data[4 * p + 2] = col[2]; im.data[4 * p + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  parGrille.set(delta, cv);
  return cv;
}

export function dessinerSST(ctx, P, grille, delta = 0) {
  const img = imageSST(grille, delta);
  const { lon0, lon1, lat0, lat1 } = P.reg;
  ctx.save();
  ctx.beginPath(); ctx.rect(P.x, P.y, P.w, P.h); ctx.clip();
  ctx.fillStyle = '#c9d6df'; ctx.fillRect(P.x, P.y, P.w, P.h);
  ctx.imageSmoothingEnabled = true;
  // la grille va de -180 à 180 en longitude et de 90 à -90 en latitude
  ctx.drawImage(img, lon0 + 180, 90 - lat1, lon1 - lon0, lat1 - lat0, P.x, P.y, P.w, P.h);
  ctx.restore();
}

// contour des cases plus chaudes que le seuil
export function dessinerSeuil(ctx, P, grille, seuil, delta = 0) {
  const { lon0, lon1, lat0, lat1 } = P.reg;
  ctx.save();
  ctx.beginPath(); ctx.rect(P.x, P.y, P.w, P.h); ctx.clip();
  ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
  ctx.beginPath();
  const chaud = (i, j) => {
    if (i < 0 || i > 179) return false;
    j = ((j % 360) + 360) % 360;
    const v = grille[i * 360 + j];
    return v !== 255 && v / 7 - 2 + delta >= seuil;
  };
  for (let i = Math.max(0, Math.floor(90 - lat1)); i <= Math.min(179, Math.ceil(90 - lat0)); i++) {
    for (let j = Math.floor(lon0 + 180); j < Math.ceil(lon1 + 180); j++) {
      if (!chaud(i, j)) continue;
      const lo = j - 180, la = 90 - i;
      if (!chaud(i - 1, j)) { ctx.moveTo(P.px(lo), P.py(la)); ctx.lineTo(P.px(lo + 1), P.py(la)); }
      if (!chaud(i + 1, j)) { ctx.moveTo(P.px(lo), P.py(la - 1)); ctx.lineTo(P.px(lo + 1), P.py(la - 1)); }
      if (!chaud(i, j - 1)) { ctx.moveTo(P.px(lo), P.py(la)); ctx.lineTo(P.px(lo), P.py(la - 1)); }
      if (!chaud(i, j + 1)) { ctx.moveTo(P.px(lo + 1), P.py(la)); ctx.lineTo(P.px(lo + 1), P.py(la - 1)); }
    }
  }
  ctx.stroke();
  ctx.restore();
}

export function dessinerTerres(ctx, P, terres, couleur = '#c3c6bb') {
  const { lon0, lon1, lat0, lat1 } = P.reg;
  ctx.save();
  ctx.beginPath(); ctx.rect(P.x, P.y, P.w, P.h); ctx.clip();
  ctx.fillStyle = couleur; ctx.strokeStyle = '#5f553f'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (const r of terres) {
    // boîte englobante rapide
    let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
    for (let k = 0; k < r.length; k += 2) { const a = r[k], b = r[k + 1]; if (a < mnx) mnx = a; if (a > mxx) mxx = a; if (b < mny) mny = b; if (b > mxy) mxy = b; }
    if (mxx < lon0 || mnx > lon1 || mxy < lat0 || mny > lat1) continue;
    ctx.moveTo(P.px(r[0]), P.py(r[1]));
    for (let k = 2; k < r.length; k += 2) ctx.lineTo(P.px(r[k]), P.py(r[k + 1]));
    ctx.closePath();
  }
  ctx.fill('evenodd'); ctx.stroke();
  ctx.restore();
}

export function dessinerQuadrillage(ctx, P, pas = 10, options = {}) {
  const { lon0, lon1, lat0, lat1 } = P.reg;
  ctx.save();
  ctx.strokeStyle = 'rgba(30,40,50,.25)'; ctx.lineWidth = 1;
  ctx.font = '13px Segoe UI, sans-serif'; ctx.fillStyle = '#1b2a35';
  ctx.beginPath();
  for (let la = Math.ceil(lat0 / pas) * pas; la <= lat1; la += pas) { ctx.moveTo(P.x, P.py(la)); ctx.lineTo(P.x + P.w, P.py(la)); }
  for (let lo = Math.ceil(lon0 / pas) * pas; lo <= lon1; lo += pas) { ctx.moveTo(P.px(lo), P.y); ctx.lineTo(P.px(lo), P.y + P.h); }
  ctx.stroke();
  ctx.textAlign = 'left';
  for (let la = Math.ceil(lat0 / pas) * pas; la <= lat1; la += pas) {
    if (P.py(la) < P.y + 12 || P.py(la) > P.y + P.h - 4) continue;
    const t = la === 0 ? '0°' : Math.abs(la) + '° ' + (la > 0 ? 'N' : 'S');
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(P.x + 2, P.py(la) - 15, ctx.measureText(t).width + 6, 15);
    ctx.fillStyle = '#1b2a35'; ctx.fillText(t, P.x + 5, P.py(la) - 3);
  }
  if (options.equateur && lat0 < 0 && lat1 > 0) {
    ctx.strokeStyle = 'rgba(160,20,20,.8)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(P.x, P.py(0)); ctx.lineTo(P.x + P.w, P.py(0)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(160,20,20,1)'; ctx.font = '600 14px Segoe UI, sans-serif';
    ctx.fillText('équateur', P.x + 50, P.py(0) - 4);
  }
  ctx.restore();
}

export function dessinerLegendeSST(ctx, x, y, w, titre) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(x - 8, y - 22, w + 16, 58);
  for (let i = 0; i < w; i++) { const c = couleurSST(-2 + i / w * 34); ctx.fillStyle = `rgb(${c})`; ctx.fillRect(x + i, y, 1.5, 14); }
  ctx.strokeStyle = '#3a4650'; ctx.strokeRect(x, y, w, 14);
  ctx.fillStyle = '#1b2a35'; ctx.font = '600 13px Segoe UI, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(titre, x, y - 7);
  ctx.font = '12px Segoe UI, sans-serif'; ctx.textAlign = 'center';
  for (const v of [0, 10, 20, 26, 30]) ctx.fillText(v + ' °C', x + (v + 2) / 34 * w, y + 29);
  ctx.restore();
}

// catégories (km/h, échelle de Saffir-Simpson)
export function categorie(kmh) {
  if (kmh < 63) return { court: 'Dépression', nom: 'Dépression tropicale', couleur: '#5b9bd5', n: -1 };
  if (kmh < 119) return { court: 'Tempête', nom: 'Tempête tropicale', couleur: '#3aa655', n: 0 };
  if (kmh < 154) return { court: 'Cat. 1', nom: 'Cyclone de catégorie 1', couleur: '#f2c12e', n: 1 };
  if (kmh < 178) return { court: 'Cat. 2', nom: 'Cyclone de catégorie 2', couleur: '#f28e2b', n: 2 };
  if (kmh < 209) return { court: 'Cat. 3', nom: 'Cyclone de catégorie 3', couleur: '#e15759', n: 3 };
  if (kmh < 252) return { court: 'Cat. 4', nom: 'Cyclone de catégorie 4', couleur: '#b6255a', n: 4 };
  return { court: 'Cat. 5', nom: 'Cyclone de catégorie 5', couleur: '#6a1b6a', n: 5 };
}

// cadran de la force du vent
export function dessinerJauge(ctx, cx, cy, r, kmh, titre) {
  const MAX = 300, a0 = Math.PI, a1 = 2 * Math.PI;
  const ang = (v) => a0 + Math.min(v, MAX) / MAX * (a1 - a0);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.strokeStyle = '#3a4650'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(cx - r - 16, cy - r - 34, 2 * r + 32, r + 92, 10); ctx.fill(); ctx.stroke();
  const bandes = [[0, 63], [63, 119], [119, 154], [154, 178], [178, 209], [209, 252], [252, 300]];
  for (const [v0, v1] of bandes) {
    ctx.strokeStyle = categorie((v0 + v1) / 2).couleur; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(cx, cy, r - 7, ang(v0), ang(v1)); ctx.stroke();
  }
  ctx.fillStyle = '#1b2a35'; ctx.font = '11px Segoe UI, sans-serif'; ctx.textAlign = 'center';
  for (const v of [0, 100, 200, 300]) { const a = ang(v); ctx.fillText(v, cx + (r + 9) * Math.cos(a), cy + (r + 9) * Math.sin(a) + 4); }
  const a = ang(kmh || 0);
  ctx.strokeStyle = '#1b2a35'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + (r - 18) * Math.cos(a), cy + (r - 18) * Math.sin(a)); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, 7); ctx.fillStyle = '#1b2a35'; ctx.fill();
  ctx.font = '600 13px Segoe UI, sans-serif'; ctx.fillText(titre || 'Force du vent', cx, cy - r - 16);
  ctx.font = '700 22px Segoe UI, sans-serif';
  ctx.fillText(kmh == null ? '--' : Math.round(kmh) + ' km/h', cx, cy + 28);
  if (kmh != null) {
    const c = categorie(kmh);
    ctx.font = '600 14px Segoe UI, sans-serif'; ctx.fillStyle = c.n >= 1 ? '#7a1f1f' : '#1b2a35';
    ctx.fillText(c.nom, cx, cy + 50);
  }
  ctx.restore();
}

export function spirale(ctx, x, y, taille, couleur, angle) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.strokeStyle = couleur; ctx.lineWidth = Math.max(2, taille / 6); ctx.lineCap = 'round';
  for (let b = 0; b < 3; b++) {
    ctx.beginPath();
    for (let t = 0; t <= 1; t += 0.05) {
      const rr = taille * (0.25 + 0.75 * t), an = b * 2 * Math.PI / 3 + t * 2.2;
      const X = rr * Math.cos(an), Y = -rr * Math.sin(an);
      t === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = couleur; ctx.beginPath(); ctx.arc(0, 0, taille * 0.22, 0, 7); ctx.fill();
  ctx.restore();
}

// Test « sur terre » d'après les côtes dessinées (règle pair-impair, comme le dessin)
export function creerTestTerre(terres) {
  const boites = terres.map(r => {
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (let k = 0; k < r.length; k += 2) { if (r[k] < a) a = r[k]; if (r[k] > b) b = r[k]; if (r[k + 1] < c) c = r[k + 1]; if (r[k + 1] > d) d = r[k + 1]; }
    return [a, b, c, d];
  });
  return (lon, lat) => {
    let dedans = false;
    for (let n = 0; n < terres.length; n++) {
      const bx = boites[n];
      if (lon < bx[0] || lon > bx[1] || lat < bx[2] || lat > bx[3]) continue;
      const r = terres[n], m = r.length;
      for (let i = 0, j = m - 2; i < m; j = i, i += 2) {
        const yi = r[i + 1], yj = r[j + 1];
        if ((yi > lat) !== (yj > lat) && lon < (r[j] - r[i]) * (lat - yi) / (yj - yi) + r[i]) dedans = !dedans;
      }
    }
    return dedans;
  };
}

// température de la mer près d'une côte : si la case est marquée « terre » dans la grille de la
// NOAA, on prend la moyenne des cases de mer voisines
export function sstMer(grille, lon, lat, delta = 0) {
  const t = sstEn(grille, lon, lat, delta);
  if (t != null) return t;
  let s = 0, n = 0;
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const v = sstEn(grille, lon + a, lat + b, delta);
    if (v != null) { s += v; n++; }
  }
  return n ? s / n : null;
}
