# Océan en mouvement

Application de SVT pour la 5e (séquence 2, activité 3, « Les masses d'eau en mouvement »).
Deux missions, jouées en salle informatique :

- **Courants** : un bac d'eau virtuel calculé (verser un gobelet, la glace et le vent), puis
  l'hiver à Brest et à Québec ; en bonus, la cloison qu'on retire ;
- **Cyclones** : la carte des températures de l'océan, la naissance d'un cyclone, le vrai trajet
  de l'ouragan Florence (2018) ; en bonus, des océans plus chauds.

Chaque mission : trois étapes, six questions (une à la fois), puis un onglet « Bonus ».

Adresse : https://qwetsh.github.io/ocean-en-mouvement/

Aucun compte, aucune donnée d'élève, rien n'est enregistré. Tout est chargé à l'ouverture de la
page : pendant la séance, l'application ne demande plus rien à internet.

## Les fichiers

| Fichier | Ce qu'il contient |
|---|---|
| `contenu/textes.txt` | **Tous les textes** : consignes, questions, boutons. Il se retouche directement (le mode d'emploi est en tête du fichier). |
| `SOURCES.md` | Les sources de chaque valeur attribuée à un lieu réel (aussi visible sur la page « Sources des données »). |
| `donnees/` | Températures de l'océan (NOAA), côtes, trajet de Florence, valeurs de Brest et Québec. |
| `js/bac-moteur.js` | Le calcul du bac (la physique). |
| `vitesse.html` | La page de test de vitesse, à ouvrir sur un PC du collège. |
| `outils/` | Les scripts qui ont fabriqué les données, et les essais du calcul. |

## Mettre à jour le site

Après une retouche, avant de publier :

```
python -I outils/version.py
git add -A
git commit -m "ce qui a changé"
git push
```

`version.py` change le numéro de version des fichiers, pour que les navigateurs prennent la
nouvelle version. GitHub Pages met environ une minute à se mettre à jour.

## Version de secours hors ligne

```
python -I outils/hors_ligne.py
```

fabrique `hors-ligne/ocean-en-mouvement-hors-ligne.html` : un seul fichier (scripts, styles,
textes, données et photo inclus) qui marche ouvert par double-clic, sans internet ni serveur.
À refaire après chaque retouche, puis à recopier sur la clé USB. Ce fichier n'est pas publié.

## Essais du calcul

```
node outils/essai_bac.js cloison40
```

compare la vitesse du front d'eau chaude à la théorie et écrit une image dans `outils/essais/`.

## Ordinateur lent

La grille du bac est choisie à la première ouverture, d'après une mesure rapide. Si ensuite le
calcul ne suit plus le temps réel pendant environ 4 secondes, l'application le signale et passe à
une grille plus grosse au prochain « Recommencer ». Le chronomètre compte toujours le temps du bac :
les mesures restent justes, même au ralenti. Pour voir ce comportement sur un ordinateur rapide,
ajouter `?lent=60` à l'adresse (chaque pas de calcul est alors freiné de 60 ms).
