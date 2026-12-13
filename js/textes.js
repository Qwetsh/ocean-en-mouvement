// Lecture du fichier contenu/textes.txt et mise en forme simple.

export function lireTextes(source) {
  const textes = {};
  let cle = null, lignes = [];
  const fin = () => {
    if (cle) {
      while (lignes.length && !lignes[lignes.length - 1].trim()) lignes.pop();
      while (lignes.length && !lignes[0].trim()) lignes.shift();
      textes[cle] = lignes.join('\n');
    }
  };
  for (const brute of source.replace(/\r/g, '').split('\n')) {
    if (brute.startsWith('#')) continue;
    const m = brute.match(/^\[([^\]]+)\]\s*$/);
    if (m) { fin(); cle = m[1].trim(); lignes = []; continue; }
    if (cle) lignes.push(brute);
  }
  fin();
  return textes;
}

function echapper(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function enLigne(s) {
  return echapper(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

// Texte -> HTML : paragraphes, puces « - », gras **...**
export function enHTML(texte) {
  if (!texte) return '';
  const blocs = [];
  let puces = null;
  for (const ligne of texte.split('\n')) {
    const l = ligne.trim();
    if (!l) { puces = null; continue; }
    if (l.startsWith('- ')) {
      if (!puces) { puces = []; blocs.push(puces); }
      puces.push(enLigne(l.slice(2)));
    } else {
      puces = null;
      blocs.push(enLigne(l));
    }
  }
  return blocs.map(b => Array.isArray(b) ? '<ul>' + b.map(x => '<li>' + x + '</li>').join('') + '</ul>' : '<p>' + b + '</p>').join('');
}

export function remplacer(texte, valeurs) {
  return (texte || '').replace(/\{(\w+)\}/g, (_, k) => (k in valeurs ? valeurs[k] : '{' + k + '}'));
}
