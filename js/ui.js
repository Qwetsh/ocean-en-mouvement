// Petits outils d'interface partagés par les scènes.

// Repli pour les navigateurs anciens (Firefox avant 112, Chrome avant 99) : sans roundRect,
// la fiche de Brest, le cadran du vent et les bulles ne s'affichaient pas.
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.max(0, Math.min(typeof r === 'number' ? r : (r && r[0]) || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y);
    this.lineTo(x + w - r, y); this.arcTo(x + w, y, x + w, y + r, r);
    this.lineTo(x + w, y + h - r); this.arcTo(x + w, y + h, x + w - r, y + h, r);
    this.lineTo(x + r, y + h); this.arcTo(x, y + h, x, y + h - r, r);
    this.lineTo(x, y + r); this.arcTo(x, y, x + r, y, r);
    this.closePath();
    return this;
  };
}

// Canvas qui remplit sa zone, avec une scène dessinée dans un repère fixe (largeur LW x hauteur LH)
// centré et mis à l'échelle. Renvoie { cv, ctx, versScene(x, y), echelle() }.
export function canvasScene(zone, LW, LH, dessiner) {
  const cv = document.createElement('canvas');
  zone.append(cv);
  const ctx = cv.getContext('2d');
  let s = 1, ox = 0, oy = 0, dpr = 1;
  const fondCv = document.createElement('canvas');
  let fondCle = null;
  function taille() {
    const r = zone.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    cv.width = Math.max(1, Math.round(r.width * dpr));
    cv.height = Math.max(1, Math.round(r.height * dpr));
    s = Math.min(r.width / LW, r.height / LH);
    ox = (r.width - LW * s) / 2; oy = Math.min((r.height - LH * s) / 2, 10);
    if (oy < 0) oy = 0;
    if (dessiner) dessiner();
  }
  const ro = new ResizeObserver(taille);
  ro.observe(zone);
  taille();
  return {
    cv, ctx,
    debut() { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy); },
    versScene(clientX, clientY) { const r = cv.getBoundingClientRect(); return [(clientX - r.left - ox) / s, (clientY - r.top - oy) / s]; },
    versEcran(x, y) { return [ox + x * s, oy + y * s]; },
    echelle() { return s; },
    // fond fixe dessiné une seule fois (redessiné si la clé ou la taille change)
    fond(cle, dessin) {
      const k = cle + ':' + cv.width + 'x' + cv.height;
      if (k !== fondCle) {
        fondCv.width = cv.width; fondCv.height = cv.height;
        const c = fondCv.getContext('2d');
        c.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
        dessin(c);
        fondCle = k;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(fondCv, 0, 0);
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
    },
    arreter() { ro.disconnect(); },
  };
}

// Bouton « Plus d'options » : les commandes dont les questions obligatoires n'ont pas besoin
// vont dans options.boite, fermée au départ. options.bouton se place dans la barre d'outils.
export function plusOptions(el, T) {
  const boite = el('div', { class: 'options' });
  boite.hidden = true;
  const bouton = el('button', { class: 'btn options-btn', type: 'button', 'aria-expanded': 'false' }, T('bouton.options'));
  bouton.addEventListener('click', () => {
    boite.hidden = !boite.hidden;
    bouton.textContent = boite.hidden ? T('bouton.options') : T('bouton.moins');
    bouton.setAttribute('aria-expanded', String(!boite.hidden));
    bouton.classList.toggle('actif', !boite.hidden);
  });
  return { bouton, boite };
}

export function curseur(el, { etiquette, min, max, pas, valeur, format, onchange }) {
  const sortie = el('span', { class: 'valeur' });
  const input = el('input', { type: 'range', min, max, step: pas, value: valeur });
  const maj = () => { sortie.textContent = format(+input.value); };
  input.addEventListener('input', () => { maj(); onchange && onchange(+input.value); });
  maj();
  const g = el('div', { class: 'groupe' }, el('label', null, etiquette), input, sortie);
  g.input = input;
  g.fixer = (v) => { input.value = v; maj(); };
  return g;
}

export function bascule(el, choix, actif, onchange) {
  const b = el('div', { class: 'bascule' });
  const boutons = choix.map(([val, txt]) => {
    const bt = el('button', { type: 'button' }, txt);
    bt.addEventListener('click', () => { choisir(val); onchange(val); });
    b.append(bt);
    return [val, bt];
  });
  function choisir(v) { for (const [val, bt] of boutons) bt.classList.toggle('actif', val === v); }
  choisir(actif);
  b.choisir = choisir;
  return b;
}

export function caseACocher(el, texte, coche, onchange) {
  const input = el('input', { type: 'checkbox' });
  input.checked = coche;
  input.addEventListener('change', () => onchange(input.checked));
  const l = el('label', { class: 'case' }, input, texte);
  l.input = input;
  return l;
}

export function nombreFR(x, dec = 1) {
  return x.toFixed(dec).replace('.', ',').replace('-', '−');
}

// Palette de température de l'eau (°C -> [r, g, b])
const PAL = [
  [-2, [40, 30, 120]], [2, [45, 70, 190]], [8, [60, 140, 220]], [14, [120, 200, 230]],
  [20, [235, 240, 220]], [24, [250, 215, 120]], [27, [245, 150, 60]], [30, [215, 60, 40]], [34, [140, 20, 40]],
];
export function couleurSST(t) {
  if (t <= PAL[0][0]) return PAL[0][1];
  for (let i = 1; i < PAL.length; i++) {
    if (t <= PAL[i][0]) {
      const [t0, c0] = PAL[i - 1], [t1, c1] = PAL[i];
      const a = (t - t0) / (t1 - t0);
      return [c0[0] + a * (c1[0] - c0[0]), c0[1] + a * (c1[1] - c0[1]), c0[2] + a * (c1[2] - c0[2])];
    }
  }
  return PAL[PAL.length - 1][1];
}
