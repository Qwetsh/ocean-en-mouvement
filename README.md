# Océan en mouvement

Application de SVT pour la 5e (séquence 2, activité 3, « Les masses d'eau en mouvement »).
Deux missions, jouées en salle informatique :

- **Courants** : un bac d'eau virtuel calculé (verser un gobelet, retirer une cloison, faire
  souffler le vent sur l'eau), puis l'hiver à Brest et à Québec ;
- **Cyclones** : la carte des températures de l'océan, la naissance d'un cyclone, le vrai trajet
  de l'ouragan Florence (2018), et un bonus sur le réchauffement.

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

## Essais du calcul

```
node outils/essai_bac.js cloison40
```

compare la vitesse du front d'eau chaude à la théorie et écrit une image dans `outils/essais/`.
