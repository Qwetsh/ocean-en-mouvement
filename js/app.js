// Application « Océan en mouvement » : chargement, accueil, missions et étapes.
import { lireTextes, enHTML } from './textes.js?v=202612132307';
import { sceneBac } from './scene-bac.js?v=202612132307';
import { sceneBrest } from './scene-brest.js?v=202612132307';
import { sceneOceans } from './scene-oceans.js?v=202612132307';
import { sceneCyclone } from './scene-cyclone.js?v=202612132307';
import { sceneFlorence } from './scene-florence.js?v=202612132307';

const app = document.getElementById('app');

const MISSIONS = {
  courants: [
    { cle: 'courants.1', scene: sceneBac, opts: { mode: 'verser' } },
    { cle: 'courants.2', scene: sceneBac, opts: { mode: 'cloison' } },
    { cle: 'courants.3', scene: sceneBac, opts: { mode: 'vent' } },
    { cle: 'courants.4', scene: sceneBrest, opts: {} },
  ],
  cyclones: [
    { cle: 'cyclones.1', scene: sceneOceans, opts: {} },
    { cle: 'cyclones.2', scene: sceneCyclone, opts: {} },
    { cle: 'cyclones.3', scene: sceneFlorence, opts: {} },
    { cle: 'cyclones.4', scene: sceneCyclone, opts: { rechauffement: true } },
  ],
};

// Tout est chargé au démarrage : pendant la séance, l'application ne demande plus rien au réseau.
async function charger() {
  const txt = (u) => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.text(); });
  const bin = (u) => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.arrayBuffer(); }).then(b => new Uint8Array(b));
  const [textes, valeurs, terres, florence, m01, m02, m08, m09, moteur, worker] = await Promise.all([
    txt('contenu/textes.txt?v=202612132307').then(lireTextes),
    txt('donnees/valeurs.json?v=202612132307').then(JSON.parse),
    txt('donnees/terres.json?v=202612132307').then(JSON.parse),
    txt('donnees/florence.json?v=202612132307').then(JSON.parse),
    bin('donnees/sst_m01.bin?v=202612132307'), bin('donnees/sst_m02.bin?v=202612132307'), bin('donnees/sst_m08.bin?v=202612132307'), bin('donnees/sst_m09.bin?v=202612132307'),
    txt('js/bac-moteur.js?v=202612132307'), txt('js/bac-worker.js?v=202612132307'),
  ]);
  // le fil de calcul du bac est fabriqué ici, sans nouveau téléchargement
  const code = moteur + '\n' + worker.replace(/importScripts\([^)]*\);?/, '');
  const workerURL = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  // photo de Florence : chargée d'avance
  const photo = new Image();
  photo.src = 'images/florence-iss.jpg?v=202612132307';
  await new Promise(res => { photo.onload = photo.onerror = res; });
  // bandeau de terres pré-calculé (boîtes englobantes) pour les tests « sur terre »
  return { textes, valeurs, terres, florence, sst: { 1: m01, 2: m02, 8: m08, 9: m09 }, workerURL, photo };
}

let D = null;          // données
let sceneActive = null;

function T(cle) { return (D.textes[cle] != null) ? D.textes[cle] : '[' + cle + ']'; }

function el(tag, attrs, ...enfants) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of enfants) if (c != null) e.append(c);
  return e;
}

function arreterScene() {
  if (sceneActive && sceneActive.detruire) sceneActive.detruire();
  sceneActive = null;
  // les fenêtres ouvertes par-dessus la page (scientifiques, photo agrandie) se ferment aussi
  document.querySelectorAll('.fenetre, .photo-grande').forEach(f => f.remove());
}

function accueil() {
  arreterScene();
  app.innerHTML = '';
  const carte = (id) => {
    const cv = el('canvas');
    const b = el('button', { class: 'carte-mission', onclick: () => { location.hash = '#' + id + '/1'; } },
      cv, el('h2', null, T(id + '.titre')), el('p', null, T(id + '.resume')));
    requestAnimationFrame(() => dessinerVignette(cv, id));
    return b;
  };
  app.append(el('div', { class: 'accueil' },
    el('h1', null, T('accueil.titre')),
    el('p', { class: 'sous-titre' }, T('accueil.sous-titre')),
    el('div', { class: 'probleme' }, T('accueil.problematique')),
    el('p', { class: 'consigne' }, T('accueil.consigne')),
    el('div', { class: 'missions' }, carte('courants'), carte('cyclones')),
    el('div', { class: 'pied-prof' },
      el('a', { href: 'sources.html' }, 'Sources des données'),
      el('a', { href: 'vitesse.html' }, 'Test de vitesse (professeur)')),
  ));
}

function dessinerVignette(cv, id) {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const c = cv.getContext('2d'); c.scale(dpr, dpr);
  const W = r.width, H = r.height;
  if (id === 'courants') {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#d9363e'); g.addColorStop(0.35, '#f2b3a0'); g.addColorStop(0.55, '#bcd9ee'); g.addColorStop(1, '#1d5fd1');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(W * .12, H * .2); c.lineTo(W * .85, H * .2); c.stroke();
    c.beginPath(); c.moveTo(W * .88, H * .3); c.quadraticCurveTo(W * .97, H * .55, W * .88, H * .8); c.stroke();
    c.beginPath(); c.moveTo(W * .85, H * .85); c.lineTo(W * .12, H * .85); c.stroke();
    const fl = (x, y, dx) => { c.beginPath(); c.moveTo(x, y); c.lineTo(x - dx * 12, y - 8); c.moveTo(x, y); c.lineTo(x - dx * 12, y + 8); c.stroke(); };
    fl(W * .85, H * .2, 1); fl(W * .12, H * .85, -1);
  } else {
    c.fillStyle = '#0b6aa2'; c.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2;
    for (let b = 0; b < 4; b++) {
      c.strokeStyle = 'rgba(255,255,255,' + (0.9 - b * 0.15) + ')'; c.lineWidth = 9 - b * 1.5;
      c.beginPath();
      for (let a = 0; a < 5.5; a += 0.05) {
        const rr = 10 + a * 13, an = a + b * Math.PI / 2;
        const x = cx + rr * Math.cos(an), y = cy - rr * Math.sin(an) * 0.8;
        a === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
      }
      c.stroke();
    }
    c.fillStyle = '#0b6aa2'; c.beginPath(); c.arc(cx, cy, 8, 0, 7); c.fill();
  }
}

function mission(id, num) {
  const etapes = MISSIONS[id];
  if (!etapes) return accueil();
  num = Math.min(Math.max(1, num | 0), etapes.length);
  const et = etapes[num - 1];
  arreterScene();
  app.innerHTML = '';

  const onglets = el('div', { class: 'onglets' });
  etapes.forEach((e, i) => {
    onglets.append(el('button', { class: 'onglet' + (i + 1 === num ? ' actif' : ''), onclick: () => { location.hash = '#' + id + '/' + (i + 1); } }, T(e.cle + '.onglet')));
  });
  const barre = el('div', { class: 'barre' },
    el('span', { class: 'nom-mission' }, T(id + '.titre')), onglets, el('span', { class: 'espace' }),
    el('button', { class: 'bouton-accueil', onclick: () => { location.hash = '#accueil'; } }, T('bouton.accueil')));

  const outils = el('div', { class: 'outils' });
  const zone = el('div', { class: 'zone-dessin' });
  const scene = el('div', { class: 'scene' }, outils, zone);

  const defile = el('div', { class: 'defile' });
  defile.append(el('h2', null, T(et.cle + '.titre')));
  defile.append(el('div', { class: 'consigne-etape', html: enHTML(T(et.cle + '.consigne')) }));
  const q = el('div', { class: 'questions' }, el('h3', null, T('noter')));
  q.insertAdjacentHTML('beforeend', enHTML(T(et.cle + '.questions')));
  // aide repliée sous une question : texte [<étape>.aide.<numéro>]
  for (const k of Object.keys(D.textes)) {
    const m = k.match(/^(.+)\.aide\.(\d+)$/);
    if (!m || m[1] !== et.cle) continue;
    const p = [...q.querySelectorAll('p')].find(x => x.textContent.trim().startsWith(m[2] + '.'));
    const aide = el('details', { class: 'aide' }, el('summary', null, T('bouton.aide')), el('div', { html: enHTML(T(k)) }));
    if (p) p.after(aide); else q.append(aide);
  }
  // bonus replié : on ne montre d'abord que les questions obligatoires
  if (D.textes[et.cle + '.bonus']) {
    q.append(el('details', { class: 'bonus-replie' }, el('summary', null, T('bouton.bonus')), el('div', { class: 'bonus', html: enHTML(T(et.cle + '.bonus')) })));
  }
  defile.append(q);
  if (D.textes[et.cle + '.asavoir']) defile.append(el('div', { class: 'asavoir', html: enHTML(T(et.cle + '.asavoir')) }));
  const extra = el('div', { class: 'extra' });
  defile.append(extra);
  if (D.textes[et.cle + '.simplifie']) {
    defile.append(el('details', { class: 'simplifie' }, el('summary', null, T('simplifie')), el('div', { html: enHTML(T(et.cle + '.simplifie')) })));
  }
  const nav = el('div', { class: 'nav-etapes' },
    el('button', { class: 'precedent', onclick: () => { location.hash = '#' + id + '/' + (num - 1); } }, '◀ ' + T('bouton.precedent')),
    el('button', { class: 'suivant', onclick: () => { location.hash = '#' + id + '/' + (num + 1); } }, T('bouton.suivant') + ' ▶'));
  if (num === 1) nav.firstChild.disabled = true;
  if (num === etapes.length) nav.lastChild.disabled = true;
  const panneau = el('aside', { class: 'panneau' }, defile, nav);

  app.append(barre, el('div', { class: 'contenu' }, scene, panneau));
  sceneActive = et.scene({ zone, outils, extra, T, D, el, ...et.opts });
}

function route() {
  const h = location.hash.replace(/^#/, '');
  const [id, n] = h.split('/');
  if (MISSIONS[id]) mission(id, +n || 1); else accueil();
}

charger().then(d => {
  D = d;
  window.addEventListener('hashchange', route);
  route();
}).catch(err => {
  app.innerHTML = '';
  app.append(el('div', { class: 'chargement' }, "L'application n'a pas pu se charger (" + err.message + '). Recharge la page.'));
  console.error(err);
});
