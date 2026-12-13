// Moteur du bac virtuel : eau vue de côté, en 2D.
// Méthode (voir R&D, Synthese_RD.md) : approximation de Boussinesq, tourbillon et fonction de
// courant, équation de Poisson résolue exactement (sinus en hauteur, tridiagonal en longueur),
// transport semi-lagrangien (MacCormack limité pour la température et le sel), colorant sur une
// grille deux fois plus fine, loi de densité de l'eau non linéaire (Tanaka 2001) + sel.
// Utilisable dans un Web Worker (importScripts) et dans Node (tests).
'use strict';

function creerBac(opt) {
  opt = opt || {};
  const NX = opt.nx || 200, NZ = opt.nz || 80;
  const L = 0.30, H = 0.12;                  // bac de 30 cm, 12 cm d'eau
  const LARGEUR = 0.10;                      // largeur du bac (vers l'arrière) : 10 cm
  const dx = L / NX, dz = H / NZ;
  const nx = NX + 1, nz = NZ + 1, N = nx * nz;
  const g = 9.81;
  const dt = opt.dt || 0.025;
  // Viscosité effective (10 fois l'eau) : stabilise le calcul à cette résolution.
  const nu = opt.nu || 1e-5 * (200 / NX);
  const kapT = opt.kap || 1.5e-7;            // diffusion de la chaleur (eau : 1,4e-7 m2/s)

  function rhoEau(T) {                        // kg/m3, eau pure (Tanaka et al. 2001)
    const a1 = -3.983035, a2 = 301.797, a3 = 522528.9, a4 = 69.34881, a5 = 999.974950;
    return a5 * (1 - (T + a1) * (T + a1) * (T + a2) / (a3 * (T + a4)));
  }
  const BETA_S = 0.76;                        // kg/m3 de plus par g de sel par kg d'eau

  const w = new Float64Array(N), psi = new Float64Array(N);
  const T = new Float64Array(N), S = new Float64Array(N), rho = new Float64Array(N);
  const u = new Float64Array(N), v = new Float64Array(N);
  const fx = new Float64Array(N), fz = new Float64Array(N);   // points de départ (avant)
  const bx = new Float64Array(N), bz = new Float64Array(N);   // points d'arrivée (arrière)
  const t1 = new Float64Array(N), t2 = new Float64Array(N);
  const DF = 2, fnx = NX * DF + 1, fnz = NZ * DF + 1, FN = fnx * fnz;
  // colorant : un champ par couleur de gobelet (0 rouge, 1 bleu, 2 vert, 3 jaune) ; « dye » = champ 0
  const NCOUL = 4;
  const dyes = [], dyesT = [], actif = [false, false, false, false];
  for (let c = 0; c < NCOUL; c++) { dyes.push(new Float32Array(FN)); dyesT.push(new Float32Array(FN)); }
  const dye = dyes[0];
  const fineCell = (dx / DF) * (dz / DF);

  // --- Poisson : lap psi = w, psi = 0 au bord
  const M = NZ - 1;
  const sinTab = new Float64Array(M * M);
  for (let m = 0; m < M; m++) for (let k = 0; k < M; k++) sinTab[m * M + k] = Math.sin(Math.PI * (m + 1) * (k + 1) / NZ);
  const lam = new Float64Array(M);
  for (let m = 0; m < M; m++) lam[m] = (2 * Math.cos(Math.PI * (m + 1) / NZ) - 2) / (dz * dz);
  const hat = new Float64Array(M * nx), cp = new Float64Array(nx), dp = new Float64Array(nx);
  const col = new Float64Array(M);
  function poisson() {
    for (let i = 1; i < nx - 1; i++) {
      for (let k = 0; k < M; k++) col[k] = w[i + (k + 1) * nx];
      for (let m = 0; m < M; m++) {
        let s = 0; const row = m * M;
        for (let k = 0; k < M; k++) s += sinTab[row + k] * col[k];
        hat[m * nx + i] = s;
      }
    }
    const a = 1 / (dx * dx);
    for (let m = 0; m < M; m++) {
      const b = -2 * a + lam[m], base = m * nx;
      cp[1] = a / b; dp[1] = hat[base + 1] / b;
      for (let i = 2; i < nx - 1; i++) {
        const den = b - a * cp[i - 1];
        cp[i] = a / den; dp[i] = (hat[base + i] - a * dp[i - 1]) / den;
      }
      hat[base + nx - 2] = dp[nx - 2];
      for (let i = nx - 3; i >= 1; i--) hat[base + i] = dp[i] - cp[i] * hat[base + i + 1];
    }
    const nrm = 2 / NZ;
    for (let i = 1; i < nx - 1; i++) {
      for (let m = 0; m < M; m++) col[m] = hat[m * nx + i];
      for (let k = 0; k < M; k++) {
        let s = 0;
        for (let m = 0; m < M; m++) s += sinTab[m * M + k] * col[m];
        psi[i + (k + 1) * nx] = s * nrm;
      }
    }
  }
  function vitesses() {
    for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) {
      const p = i + k * nx;
      u[p] = (psi[p + nx] - psi[p - nx]) / (2 * dz);
      v[p] = -(psi[p + 1] - psi[p - 1]) / (2 * dx);
    }
    // bords : glissement libre (seule la vitesse le long de la paroi existe)
    for (let i = 0; i < nx; i++) {
      u[i] = psi[i + nx] / dz; v[i] = 0;
      const p = i + (nz - 1) * nx; u[p] = -psi[p - nx] / dz; v[p] = 0;
    }
    for (let k = 0; k < nz; k++) {
      const p = k * nx; u[p] = 0; v[p] = -psi[p + 1] / dx;
      const q = nx - 1 + k * nx; u[q] = 0; v[q] = psi[q - 1] / dx;
    }
    u[0] = v[0] = u[nx - 1] = v[nx - 1] = 0;
    u[(nz - 1) * nx] = v[(nz - 1) * nx] = u[N - 1] = v[N - 1] = 0;
  }
  function echant(f, x, z) {                  // x, z en indices de nœud
    if (x < 0) x = 0; else if (x > nx - 1) x = nx - 1;
    if (z < 0) z = 0; else if (z > nz - 1) z = nz - 1;
    let i = x | 0, k = z | 0; if (i > nx - 2) i = nx - 2; if (k > nz - 2) k = nz - 2;
    const ax = x - i, az = z - k, p = i + k * nx;
    return (f[p] * (1 - ax) + f[p + 1] * ax) * (1 - az) + (f[p + nx] * (1 - ax) + f[p + nx + 1] * ax) * az;
  }
  // points de départ (h > 0) ou d'arrivée (h < 0), RK2, en indices
  function remonter(h, ox, oz) {
    const sx = h / dx, sz = h / dz;
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const p = i + k * nx;
      const xm = i - 0.5 * sx * u[p], zm = k - 0.5 * sz * v[p];
      let X = i - sx * echant(u, xm, zm), Z = k - sz * echant(v, xm, zm);
      if (X < 0) X = 0; else if (X > nx - 1) X = nx - 1;
      if (Z < 0) Z = 0; else if (Z > nz - 1) Z = nz - 1;
      ox[p] = X; oz[p] = Z;
    }
  }
  function transporter(f, mac) {
    for (let p = 0; p < N; p++) t1[p] = echant(f, fx[p], fz[p]);
    if (!mac) { f.set(t1); return; }
    for (let p = 0; p < N; p++) t2[p] = echant(t1, bx[p], bz[p]);
    for (let p = 0; p < N; p++) {
      let val = t1[p] + 0.5 * (f[p] - t2[p]);
      const X = fx[p], Z = fz[p];
      const ii = Math.min(X | 0, nx - 2), kk = Math.min(Z | 0, nz - 2), q = ii + kk * nx;
      const a = f[q], b = f[q + 1], c = f[q + nx], d = f[q + nx + 1];
      const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
      if (val < lo || val > hi) val = t1[p];
      t2[p] = val;
    }
    f.set(t2);
  }
  function transporterColorant() {
    // déplacement interpolé depuis la grille de calcul, appliqué à chaque couleur présente
    const L = []; for (let c = 0; c < NCOUL; c++) if (actif[c]) L.push(c);
    if (!L.length) return;
    for (let k = 0; k < fnz; k++) {
      const z = k / DF;
      for (let i = 0; i < fnx; i++) {
        const x = i / DF;
        const X = echant(fx, x, z) * DF, Z = echant(fz, x, z) * DF;
        let ii = X | 0, kk = Z | 0; if (ii > fnx - 2) ii = fnx - 2; if (kk > fnz - 2) kk = fnz - 2;
        const ax = X - ii, az = Z - kk, q = ii + kk * fnx;
        const a = (1 - ax) * (1 - az), b = ax * (1 - az), cc = (1 - ax) * az, d = ax * az;
        for (const c of L) {
          const f = dyes[c];
          dyesT[c][i + k * fnx] = f[q] * a + f[q + 1] * b + f[q + fnx] * cc + f[q + fnx + 1] * d;
        }
      }
    }
    for (const c of L) dyes[c].set(dyesT[c]);
  }
  function diffuser(f, coef) {
    if (coef <= 0) return;
    // sous-pas pour rester stable (méthode explicite)
    const n = Math.max(1, Math.ceil(coef * dt / (Math.min(dx, dz) ** 2) / 0.2));
    const ax = coef * dt / n / (dx * dx), az = coef * dt / n / (dz * dz);
    for (let s = 0; s < n; s++) {
      t1.set(f);
      for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) {
        const p = i + k * nx;
        f[p] = t1[p] + ax * (t1[p + 1] - 2 * t1[p] + t1[p - 1]) + az * (t1[p + nx] - 2 * t1[p] + t1[p - nx]);
      }
    }
  }
  function neumann(f) {
    for (let i = 0; i < nx; i++) { f[i] = f[i + nx]; f[i + (nz - 1) * nx] = f[i + (nz - 2) * nx]; }
    for (let k = 0; k < nz; k++) { f[k * nx] = f[1 + k * nx]; f[nx - 1 + k * nx] = f[nx - 2 + k * nx]; }
  }

  // --- état de l'expérience
  const etat = {
    temps: 0,
    T0: 20,
    verse: null,      // { T, S, c, vite, duree (s), ecoule (s), x0, x1, z0, taux, pousse, sens }
    vent: 0,          // force du vent : -3..3 (signe = sens ; + vers la droite)
    glace: false, lampe: false,
    cloison: false,   // cloison en place (le calcul est figé)
    salinite: false,
    agitation: 0,
    nVerse: 0,        // numéro du gobelet en cours (repart de 0 quand on remplit le bac)
  };
  function lisse(e) { return e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e); }
  let rnd = 12345;
  function alea() { rnd = (rnd * 1103515245 + 12345) & 0x7fffffff; return rnd / 0x7fffffff; }

  // grains (comme du poivre dans le vrai bac)
  const NG = opt.grains || 500;
  const gx = new Float64Array(NG), gz = new Float64Array(NG);
  function semerGrains() { for (let n = 0; n < NG; n++) { gx[n] = (0.01 + 0.98 * alea()) * L; gz[n] = (0.01 + 0.98 * alea()) * H; } }

  function remplir(T0) {
    etat.T0 = T0; etat.temps = 0; etat.verse = null; etat.nVerse = 0; etat.agitation = 0; etat.cloison = false; etat.salinite = false;
    w.fill(0); psi.fill(0); u.fill(0); v.fill(0); S.fill(0); T.fill(T0);
    for (let c = 0; c < NCOUL; c++) { dyes[c].fill(0); actif[c] = false; }
    semerGrains();
  }
  function cloison(TG, TD, SG, SD) {
    remplir(TD);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const p = i + k * nx;
      if (i * dx < L / 2) { T[p] = TG; S[p] = SG || 0; }
      else { T[p] = TD; S[p] = SD || 0; }
    }
    for (let k = 0; k < fnz; k++) for (let i = 0; i < fnx; i++) {
      const x = (i / DF) * dx;
      dye[i + k * fnx] = x < L / 2 - 1e-9 ? 1 : (Math.abs(x - L / 2) < 1e-9 ? 0.5 : 0);
    }
    actif[0] = true;
    etat.cloison = true;
  }
  // verser un gobelet de 400 mL ; p.x = endroit où tombe l'eau (m, à gauche par défaut), p.c = couleur
  // Durée fixe, calée sur l'ancien décompte au colorant (doux : 15 à 18 s, vite : 2 à 3,5 s).
  function verser(p) {
    const vite = !!p.vite;
    const c = Math.max(0, Math.min(NCOUL - 1, p.c | 0));
    const demi = vite ? 0.026 : 0.0185;
    let xc = p.x == null ? 0.008 + demi : p.x;
    xc = Math.max(0.008 + demi, Math.min(L - 0.008 - demi, xc));
    // près d'une paroi, l'eau arrive avec un peu d'élan vers le milieu du bac ; au milieu, pas d'élan
    const sens = xc < 0.07 ? 1 : xc > L - 0.07 ? -1 : 0;
    actif[c] = true;
    etat.nVerse++;
    etat.verse = {
      T: p.T, S: p.S || 0, c, vite, duree: vite ? 2.7 : 16, ecoule: 0,
      xc, x0: xc - demi, x1: xc + demi,
      z0: vite ? H - 0.06 : H - 0.015,
      taux: vite ? 3 : 4,
      pousse: vite || !sens ? 0 : 0.004, sens,
    };
    if (vite) etat.agitation = 1;
  }

  function forcages() {
    const vs = etat.verse;
    if (vs && vs.ecoule < vs.duree) {
      vs.ecoule += dt;
      const r = Math.min(1, vs.taux * dt);
      for (let k = 0; k < nz; k++) {
        const z = k * dz; if (z < vs.z0) continue;
        for (let i = 0; i < nx; i++) {
          const x = i * dx; if (x < vs.x0 || x > vs.x1) continue;
          const p = i + k * nx;
          T[p] += r * (vs.T - T[p]); S[p] += r * (vs.S - S[p]);
        }
      }
      // l'eau du gobelet remplace l'eau du bac : sa couleur monte, les autres couleurs baissent
      const fc = dyes[vs.c];
      for (let k = 0; k < fnz; k++) {
        const z = (k / DF) * dz; if (z < vs.z0) continue;
        for (let i = 0; i < fnx; i++) {
          const x = (i / DF) * dx; if (x < vs.x0 || x > vs.x1) continue;
          const q = i + k * fnx;
          for (let c = 0; c < NCOUL; c++) if (actif[c]) dyes[c][q] -= r * dyes[c][q];
          fc[q] += r;
        }
      }
      if (vs.pousse > 0) {
        // l'eau versée arrive avec un peu d'élan vers le milieu du bac
        for (let k = 1; k < nz - 1; k++) {
          const z = k * dz; if (z < vs.z0 - 2 * dz) continue;
          const dF = vs.sens * vs.pousse * (lisse((z + dz - vs.z0) / 0.004) - lisse((z - dz - vs.z0) / 0.004)) / (2 * dz);
          for (let i = 1; i < nx - 1; i++) {
            const x = i * dx; if (vs.sens > 0 ? x > vs.x1 + 0.02 : x < vs.x0 - 0.02) continue;
            w[i + k * nx] += dt * dF;
          }
        }
      }
    } else if (vs) {
      vs.fini = true;
    }
    if (etat.agitation > 0.03) {
      // verser vite : l'eau tourbillonne et se mélange (effet stylisé : le calcul est en 2D)
      const ag = etat.agitation;
      const enCours = vs && !vs.fini && vs.vite;
      if (enCours) {
        for (let n = 0; n < 3; n++) {
          const xc = Math.max(0.01, Math.min(L - 0.01, vs.xc - 0.035 + 0.07 * alea())), zc = H - 0.065 * alea();
          const sgn = alea() < 0.5 ? -1 : 1, A = 60 * sgn * (0.5 + alea()), r2 = 0.005 * 0.005;
          const i0 = Math.max(1, ((xc - 0.012) / dx) | 0), i1 = Math.min(nx - 2, ((xc + 0.012) / dx) | 0);
          const k0 = Math.max(1, ((zc - 0.012) / dz) | 0), k1 = Math.min(nz - 2, ((zc + 0.012) / dz) | 0);
          for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
            const ex = i * dx - xc, ez = k * dz - zc;
            w[i + k * nx] += dt * A * Math.exp(-(ex * ex + ez * ez) / r2);
          }
        }
      } else {
        etat.agitation *= Math.exp(-dt / 2.5);
      }
      const amort = 1 - dt * 1.2 * ag * (enCours ? 0.3 : 1);
      for (let p = 0; p < N; p++) w[p] *= amort;
    }
    if (etat.vent !== 0) {
      // le vent entraîne la couche de surface (force décroissante sous la surface).
      // Calage : au cran 3, l'eau de surface avance d'environ 4 à 5 cm/s, comme sous un ventilateur
      // (2 à 3 % de la vitesse d'un souffle de 2 m/s) ; sans vent, environ 0,9 cm/s à 30 s.
      const f0 = (opt.forceVent || 0.02) * etat.vent, del = 0.006;
      for (let k = 1; k < nz - 1; k++) {
        const z = k * dz;
        const dF = f0 * (Math.exp(-(H - z - dz) / del) - Math.exp(-(H - z + dz) / del)) / (2 * dz);
        if (Math.abs(dF) < 1e-9) continue;
        for (let i = 2; i < nx - 2; i++) w[i + k * nx] += dt * dF;
      }
    }
    if (etat.glace) {   // glace au bout droit : l'eau de surface y est refroidie vers 2 °C
      const r = 0.9 * dt;
      for (let k = 0; k < nz; k++) {
        const z = k * dz; if (z < H - 0.015) continue;
        for (let i = 0; i < nx; i++) {
          const x = i * dx; if (x < L - 0.05) continue;
          const p = i + k * nx; T[p] += r * (1 - T[p]);
        }
      }
    }
    if (etat.lampe) {   // lampe au bout gauche : la surface y est chauffée vers 30 °C
      const r = 0.25 * dt;
      for (let k = 0; k < nz; k++) {
        const z = k * dz; if (z < H - 0.008) continue;
        for (let i = 0; i < nx; i++) {
          const x = i * dx; if (x > 0.08) continue;
          const p = i + k * nx; T[p] += r * (30 - T[p]);
        }
      }
    }
  }
  function flottabilite() {
    for (let p = 0; p < N; p++) rho[p] = rhoEau(T[p]) + BETA_S * S[p];
    const c = g / (rhoEau(etat.T0) * 2 * dx) * dt;
    for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) {
      const p = i + k * nx;
      w[p] += c * (rho[p + 1] - rho[p - 1]);
    }
  }
  function grains() {
    for (let n = 0; n < NG; n++) {
      const x = gx[n] / dx, z = gz[n] / dz;
      const u1 = echant(u, x, z), v1 = echant(v, x, z);
      const xm = x + 0.5 * dt * u1 / dx, zm = z + 0.5 * dt * v1 / dz;
      let X = gx[n] + dt * echant(u, xm, zm), Z = gz[n] + dt * echant(v, xm, zm);
      if (X < 0.001) X = 0.001; else if (X > L - 0.001) X = L - 0.001;
      if (Z < 0.001) Z = 0.001; else if (Z > H - 0.001) Z = H - 0.001;
      gx[n] = X; gz[n] = Z;
    }
  }
  function pas() {
    if (etat.cloison) return;
    forcages();
    flottabilite();
    // frottement de l'eau contre les parois avant et arrière du bac (le calcul est en 2D)
    const fr = 1 - dt * 0.03;
    for (let p = 0; p < N; p++) w[p] *= fr;
    remonter(dt, fx, fz);
    transporter(w, false);
    transporter(T, true);
    if (etat.salinite || (etat.verse && etat.verse.S > 0)) { etat.salinite = true; transporter(S, true); }
    transporterColorant();
    diffuser(w, nu);
    diffuser(T, kapT);
    neumann(T); neumann(S);
    for (let i = 0; i < nx; i++) { w[i] = 0; w[i + (nz - 1) * nx] = 0; }
    for (let k = 0; k < nz; k++) { w[k * nx] = 0; w[nx - 1 + k * nx] = 0; }
    poisson(); vitesses(); grains();
    etat.temps += dt;
  }
  // utilisé seulement pour le MacCormack : points d'arrivée
  const pasOrig = pas;
  function pasComplet() {
    if (etat.cloison) return;
    remonter(-dt, bx, bz);    // avec les vitesses du pas précédent
    pasOrig();
  }

  semerGrains();
  return {
    NX, NZ, nx, nz, L, H, dx, dz, dt, DF, fnx, fnz, LARGEUR,
    T, S, dye, dyes, actif, u, v, gx, gz, NG, etat,
    remplir, cloison, verser, pas: pasComplet,
    retirerCloison() { etat.cloison = false; },
    temperature(xm, zm) { return echant(T, xm / dx, zm / dz); },
    densite: rhoEau,
  };
}

if (typeof module !== 'undefined') module.exports = { creerBac };
