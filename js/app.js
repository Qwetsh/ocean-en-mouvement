// Application « Océan en mouvement » : chargement, accueil, missions et étapes.
import { lireTextes, enHTML, remplacer } from './textes.js?v=202612160753';
import { sceneBac } from './scene-bac.js?v=202612160753';
import { sceneBrest } from './scene-brest.js?v=202612160753';
import { sceneOceans } from './scene-oceans.js?v=202612160753';
import { sceneCyclone } from './scene-cyclone.js?v=202612160753';
import { sceneFlorence } from './scene-florence.js?v=202612160753';
import { ouvrirLatitude } from './mot-latitude.js?v=202612160753';

const app = document.getElementById('app');

const MISSIONS = {
  courants: [
    { cle: 'courants.1', scene: sceneBac, opts: { mode: 'verser' } },
    { cle: 'courants.2', scene: sceneBac, opts: { mode: 'vent' } },
    { cle: 'courants.3', scene: sceneBrest, opts: {} },
    { cle: 'courants.4', scene: sceneBac, opts: { mode: 'cloison' } },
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
    txt('contenu/textes.txt?v=202612160753').then(lireTextes),
    txt('donnees/valeurs.json?v=202612160753').then(JSON.parse),
    txt('donnees/terres.json?v=202612160753').then(JSON.parse),
    txt('donnees/florence.json?v=202612160753').then(JSON.parse),
    bin('donnees/sst_m01.bin?v=202612160753'), bin('donnees/sst_m02.bin?v=202612160753'), bin('donnees/sst_m08.bin?v=202612160753'), bin('donnees/sst_m09.bin?v=202612160753'),
    txt('js/bac-moteur.js?v=202612160753'), txt('js/bac-worker.js?v=202612160753'),
  ]);
  // le fil de calcul du bac est fabriqué ici, sans nouveau téléchargement
  const code = moteur + '\n' + worker.replace(/importScripts\([^)]*\);?/, '');
  const workerURL = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  // photo de Florence : chargée d'avance
  const photo = new Image();
  photo.src = 'images/florence-iss.jpg?v=202612160753';
  await new Promise(res => { photo.onload = photo.onerror = res; });
  // bandeau de terres pré-calculé (boîtes englobantes) pour les tests « sur terre »
  return { textes, valeurs, terres, florence, sst: { 1: m01, 2: m02, 8: m08, 9: m09 }, workerURL, photo };
}

let D = null;          // données
const MOTS = { latitude: ouvrirLatitude };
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

// Découpe les questions d'une étape : une par ligne « N. ... » ou « **Bonus N** : ... »
function majuscule(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
function decouper(texte) {
  const items = [];
  for (const ligne of (texte || '').split('\n')) {
    const l = ligne.trim();
    if (!l) continue;
    const q = l.match(/^(\d+)\.\s+(.*)$/);
    const b = l.match(/^\*\*Bonus(?:\s+\d+)?\*\*\s*:\s*(.*)$/);
    if (q) items.push({ num: +q[1], texte: q[2] });
    else if (b) items.push({ bonus: true, texte: majuscule(b[1]) });
    else if (items.length) items[items.length - 1].texte += '\n' + l;
  }
  return items;
}

function mission(id, num, qInit) {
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
  if (D.textes[et.cle + '.intro']) defile.append(el('p', { class: 'intro-etape', html: enHTML(T(et.cle + '.intro')).replace(/^<p>|<\/p>$/g, '') }));
  // la consigne de manipulation peut changer d'une question à l'autre : [<étape>.consigne.<numéro>]
  const consigne = el('div', { class: 'consigne-etape' });
  defile.append(consigne);

  // une question à la fois : le cadre, la fin de mission, puis ce que la scène ajoute, puis les textes repliés
  const items = decouper(T(et.cle + '.questions'));
  const total = Math.max(0, ...etapes.flatMap(e => decouper(D.textes[e.cle + '.questions'] || '').filter(x => !x.bonus).map(x => x.num)));
  const nbBonus = items.filter(x => x.bonus).length;
  const cadre = el('div', { class: 'questions' });
  defile.append(cadre);
  // ?version=reunion : la fin de mission de la version avec réunion entre groupes (gardée pour une autre année)
  const versionReunion = new URLSearchParams(location.search).get('version') === 'reunion';
  const finMission = el('div', { class: 'fin-mission', html: enHTML(T('fin.' + id + (versionReunion ? '.reunion' : ''))) });
  finMission.hidden = true;
  defile.append(finMission);
  const extra = el('div', { class: 'extra' });
  defile.append(extra);
  if (D.textes[et.cle + '.simplifie']) {
    defile.append(el('details', { class: 'simplifie' }, el('summary', null, T('simplifie')), el('div', { html: enHTML(T(et.cle + '.simplifie')) })));
  }
  // tout en bas : ce qui ne sert pas à répondre (photo, sources)
  const pied = el('div', { class: 'pied' });
  defile.append(pied);

  const btnPrec = el('button', { class: 'precedent', type: 'button' }, '◀ ' + T('bouton.qprecedente'));
  const btnSuiv = el('button', { class: 'suivant', type: 'button' });
  const nav = el('div', { class: 'nav-etapes' }, btnPrec, btnSuiv);
  let iq = qInit === 'fin' ? items.length - 1 : 0;
  if (iq < 0) iq = 0;
  function montrer(i) {
    iq = i;
    const it = items[i];
    const cleQ = it && !it.bonus ? et.cle + '.consigne.' + it.num : null;
    consigne.innerHTML = enHTML(cleQ && D.textes[cleQ] ? D.textes[cleQ] : T(et.cle + '.consigne'));
    cadre.innerHTML = '';
    if (it) {
      const k = it.bonus ? items.slice(0, i + 1).filter(x => x.bonus).length : 0;
      cadre.append(el('h3', null, it.bonus ? remplacer(T('bonus.titre'), { n: k, total: nbBonus }) : remplacer(T('question.titre'), { n: it.num, total })));
      cadre.append(el('div', { class: 'texte-question', html: enHTML(it.texte) }));
      cadre.append(el('p', { class: 'case-feuille' }, it.bonus ? T('bonus.case') : remplacer(T('question.case'), { n: it.num })));
      if (!it.bonus) {
        const c = et.cle + '.', n = it.num;
        if (D.textes[c + 'aide.' + n]) {
          cadre.append(el('details', { class: 'aide' }, el('summary', null, D.textes[c + 'aide.' + n + '.bouton'] || T('bouton.aide')), el('div', { html: enHTML(T(c + 'aide.' + n)) })));
        }
        // mot animé : bouton qui ouvre sa fenêtre (définition et animation)
        if (D.textes[c + 'mot.' + n]) {
          for (const mot of T(c + 'mot.' + n).split(',').map(x => x.trim())) {
            if (MOTS[mot]) cadre.append(el('button', { class: 'bouton-mot', type: 'button', onclick: () => MOTS[mot]({ el, T, D }) }, T('mot.' + mot + '.bouton')));
          }
        }
        if (D.textes[c + 'info.' + n]) cadre.append(el('div', { class: 'info', html: enHTML(T(c + 'info.' + n)) }));
        if (D.textes[c + 'asavoir.' + n]) {
          cadre.append(el('div', { class: 'asavoir', html: '<p><strong>' + T('asavoir') + '</strong> : ' + enHTML(T(c + 'asavoir.' + n)).replace(/^<p>/, '') }));
        }
        if (D.textes[c + 'asavoir-replie.' + n]) {
          const d = el('details', { class: 'aide asavoir-replie' }, el('summary', null, T('asavoir')), el('div', { html: enHTML(T(c + 'asavoir-replie.' + n)) }));
          // la scène peut montrer quelque chose quand l'élève ouvre l'encadré (Brest et Québec : le Gulf Stream)
          d.addEventListener('toggle', () => { if (d.open && sceneActive && sceneActive.asavoir) sceneActive.asavoir(n); });
          cadre.append(d);
        }
      }
    }
    finMission.hidden = !(it && !it.bonus && it.num === total);
    // un seul bouton principal pour avancer
    const derniere = i >= items.length - 1;
    btnSuiv.textContent = (derniere ? T('bouton.suivant') : T('bouton.qsuivante')) + ' ▶';
    btnSuiv.style.visibility = derniere && num === etapes.length ? 'hidden' : '';
    btnPrec.style.visibility = i === 0 && num === 1 ? 'hidden' : '';
    defile.scrollTop = 0;
    // la scène peut repartir de zéro à chaque question (étape du vent)
    if (sceneActive && sceneActive.question) sceneActive.question(it && !it.bonus ? it.num : null);
  }
  btnSuiv.addEventListener('click', () => {
    if (iq < items.length - 1) montrer(iq + 1);
    else if (num < etapes.length) location.hash = '#' + id + '/' + (num + 1);
  });
  btnPrec.addEventListener('click', () => {
    if (iq > 0) montrer(iq - 1);
    else if (num > 1) location.hash = '#' + id + '/' + (num - 1) + '/fin';
  });
  montrer(iq);
  const panneau = el('aside', { class: 'panneau' }, defile, nav);

  app.append(barre, el('div', { class: 'contenu etape-' + et.cle.replace('.', '-') }, scene, panneau));
  sceneActive = et.scene({ zone, outils, extra, pied, T, D, el, ...et.opts });
}

function route() {
  const h = location.hash.replace(/^#/, '');
  const [id, n, q] = h.split('/');
  if (MISSIONS[id]) mission(id, +n || 1, q); else accueil();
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
