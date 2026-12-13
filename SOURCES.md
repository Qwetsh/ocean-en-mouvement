# Sources des données de « Océan en mouvement »

Chaque valeur attribuée à un lieu réel est listée ici, avec sa source. Vérifications faites le
13/12/2026. Les fichiers de données sont dans le dossier `donnees/`, les scripts qui les ont
fabriqués dans `outils/`.

## Température de l'eau de mer (cartes)

- **Source** : NOAA Optimum Interpolation SST V2, moyennes mensuelles 1991-2020, grille de 1°
  (NOAA PSL, Boulder, Colorado, États-Unis). Domaine public.
  Page : https://psl.noaa.gov/data/gridded/data.noaa.oisst.v2.html
- **Référence** : Reynolds, R. W., et al., 2002, « An Improved In Situ and Satellite SST Analysis
  for Climate », *Journal of Climate*.
- **Fichiers** : `donnees/sst_m01.bin` (janvier), `sst_m02.bin` (février), `sst_m08.bin` (août),
  `sst_m09.bin` (septembre), fabriqués par `outils/convertir_oisst.py` avec le masque terre-mer
  de la NOAA (`lsmask.nc`).
- **Valeurs lues dans la grille et citées dans l'application** :
  - au large de Brest (case 48,5° N, 5,5° O), janvier : 11,3 °C ;
  - golfe du Saint-Laurent (case 47,5° N, 62,5° O), janvier : 0,2 °C ;
  - au large des Antilles (case 15,5° N, 55,5° O), septembre : 28,7 °C ;
  - sur l'équateur (case 0,5° N, 30,5° O), septembre : 26,7 °C ;
  - au large de la Bretagne (case 47,5° N, 8,5° O), septembre : 17,7 °C (c'est la valeur affichée
    par l'application, qui utilise la carte de septembre ; en août, la même case est à environ 18 °C).

## Côtes et continents

- **Source** : Natural Earth, terres au 1:50 000 000 (domaine public), dans le paquet
  `world-atlas` 2.0.2 (licence ISC, Mike Bostock).
- **Fichier** : `donnees/terres.json`, fabriqué par `outils/convertir_cotes.js`.

## Brest et Québec

| | Brest-Guipavas | Québec / Jean-Lesage |
|---|---|---|
| Latitude de la station | 48,45° N (48°27'13") | 46,80° N (46°48'00") |
| Température moyenne de janvier (1991-2020) | **7,1 °C** | **−11,9 °C** |

- Brest : Météo-France, fiche climatologique 29075001, « Statistiques 1991-2020 et records ».
  https://donneespubliques.meteofrance.fr/FichesClim/FICHECLIM_29075001.pdf
- Québec : Environnement et Changement climatique Canada, normales climatiques canadiennes
  1991-2020, station QUEBEC/JEAN LESAGE INTL A (7016294). Série composite : station 7016294 de 1991
  à 1995, puis 701S001 de 1996 à 2020.
  https://climate.weather.gc.ca/climate_normals/results_1991_2020_e.html?searchType=stnName_1991&txtStationName_1991=quebec&searchMethod=contains&txtCentralLatMin=0&txtCentralLatSec=0&txtCentralLongMin=0&txtCentralLongSec=0&climate_id=7016294&dispBack=1
- Le trajet du Gulf Stream et les flèches des vents d'ouest sont **dessinés à la main, de façon
  simplifiée** : ce ne sont pas des données. L'application le dit.

## Ouragan Florence (2018)

- **Trajet et vents** : HURDAT2, Centre national des ouragans (NHC, NOAA), fichier
  `hurdat2-1851-2025-092326.txt`, cyclone AL062018, 79 points toutes les 6 heures (heures en temps
  universel). https://www.nhc.noaa.gov/data/hurdat/
  Fichier : `donnees/florence.json`, fabriqué par `outils/convertir_florence.py`.
  Vent maximal soutenu sur une minute, converti des nœuds en km/h (× 1,852, arrondi).
- **Valeurs clés** (vérifiées dans HURDAT2 et dans le rapport du NHC) :
  - pic : 130 nœuds (241 km/h), 937 hPa, le 11/09 à 18 h TU ;
  - arrivée sur la côte près de Wrightsville Beach (Caroline du Nord) le 14/09 vers 11 h 15 TU,
    80 nœuds (148 km/h), 956 hPa ;
  - le 16/09 à 18 h TU : 30 nœuds (56 km/h), dépression tropicale, dans les terres.
- **Rapport du NHC** : Stewart, S. R. et Berg, R., « Tropical Cyclone Report, Hurricane Florence
  (AL062018) », 2019. https://www.nhc.noaa.gov/data/tcr/AL062018_Florence.pdf
  - Faiblissement en mer après le pic (page 3, relu le 13/12/2026) : l'eau chaude restait au-dessus
    de 29,5 °C mais devenait peu épaisse le long du trajet, ce qui favorisait la remontée d'eau froide
    et le mélange ; Florence a faibli « probablement » à cause de cette remontée d'eau froide et du
    début d'un cycle de remplacement du mur de l'œil. Le bonus garde ce « probablement ».
    (Le plan parlait de « vents d'altitude » : c'était à corriger, et le texte de l'application a
    été écrit d'après le rapport.)
  - Les dégâts sont surtout venus des inondations d'eau douce (pluies de plus de 760 mm).
- **Photo** : NASA, image iss056e162207, prise depuis la Station spatiale internationale le
  12/09/2018 (caméra extérieure de la station). Image de la NASA, non protégée par le droit
  d'auteur aux États-Unis ; crédit « NASA ».
  https://www.nasa.gov/image-article/hurricane-florence/

## Règles de la simulation des cyclones

- **Seuil de naissance** : 26 °C dans l'application (valeur arrondie pour l'élève). Les sources
  donnent 26,5 °C sur une cinquantaine de mètres (FAQ de la NOAA AOML, non ouverte : extrait
  seulement) ou 27 °C sur environ 46 m (NOAA JetStream, vérifié) :
  https://www.noaa.gov/jetstream/tropical/tropical-cyclone-introduction
- **Distance à l'équateur** : au moins 5° de latitude (NOAA JetStream : au moins 480 km de
  l'équateur ; force de Coriolis trop faible près de l'équateur).
- **Force maximale selon la température de l'eau** : DeMaria, M. et Kaplan, J., 1994, « Sea
  surface temperature and the maximum intensity of Atlantic tropical cyclones », *Journal of
  Climate*. V = 28,2 + 55,8 × exp(0,1813 × (T − 30)) en m/s. Coefficients vérifiés dans la reprise
  de Whitney et Hobgood (1997), *Journal of Climate* 10, p. 2922 (l'article d'origine n'a pas pu
  être ouvert).
- **Affaiblissement sur terre** : Kaplan, J. et DeMaria, M., 1995, *Journal of Applied
  Meteorology* : V(t) = Vb + (R × V0 − Vb) × exp(−α t), avec R = 0,9, Vb = 26,7 nœuds,
  α = 0,095 par heure. Coefficients vérifiés dans Kaplan et DeMaria (2001), qui rappellent le
  modèle de 1995. Avec Florence (148 km/h à l'arrivée), la formule donne environ 50 km/h deux jours
  plus tard ; HURDAT2 donne 56 km/h.
- **Catégories** (échelle de Saffir-Simpson, NHC) : tempête tropicale de 63 à 118 km/h ;
  catégorie 1 de 119 à 153 ; 2 de 154 à 177 ; 3 de 178 à 208 ; 4 de 209 à 251 ; 5 à partir de
  252 km/h. https://www.nhc.noaa.gov/aboutsshws.php
- **Trajet** : simplifié (vers l'ouest sous les tropiques, puis vers le nord-est). Ce n'est pas
  une prévision.
- **Ce qui est ignoré** : vents d'altitude, humidité de l'air, profondeur de l'eau chaude.
  L'application le dit à l'élève.

## Bonus « océans plus chauds »

- La mer est réchauffée partout de la même valeur, et le seuil de naissance monte d'autant : sinon
  la simulation ferait naître plus de cyclones, ce que les scientifiques ne prévoient pas. Idée :
  le seuil de la convection tropicale suit la température moyenne des tropiques (Johnson et Xie,
  2010, *Nature Geoscience* 3, p. 842-845, « Changes in the sea surface temperature threshold for
  tropical convection », https://www.nature.com/articles/ngeo1008 : le seuil et la température
  moyenne des tropiques montent ensemble, d'environ 0,1 °C par décennie depuis 30 ans, et les
  modèles prévoient que cela continue ; résumé et communiqué de l'université d'Hawaï lus, article
  complet non ouvert).
- **GIEC, 6e rapport, groupe 1 (2021)** :
  - résumé pour les décideurs, B.2.4 : la part des cyclones intenses (catégories 4 et 5) et la
    force des plus intenses augmentent avec le réchauffement (confiance élevée) ;
  - pluies des cyclones en hausse (confiance élevée) ;
  - chapitre 11 : le nombre total de cyclones devrait diminuer ou rester stable (confiance
    moyenne).
  https://www.ipcc.ch/report/ar6/wg1/downloads/report/IPCC_AR6_WGI_SPM.pdf
  https://www.ipcc.ch/report/ar6/wg1/downloads/report/IPCC_AR6_WGI_Chapter11.pdf
- **Force des cyclones avec le réchauffement (bonus)** : Knutson et al. (2020), « Tropical Cyclones
  and Climate Change Assessment: Part II », *Bulletin of the American Meteorological Society*
  101(3), E303-E322 : vent maximal des cyclones en hausse d'environ 5 % (de 1 à 10 % selon les
  études) pour 2 °C de réchauffement, part des catégories 4 et 5 en hausse d'environ 13 %.
  La simulation applique donc environ 2,5 % de vent en plus par degré, en plus de la hausse du
  seuil. Chiffres lus dans le résumé de l'article et sur climate.gov, article complet non relu.
  https://dspace.mit.edu/handle/1721.1/124705
  https://www.climate.gov/news-features/understanding-climate/climate-change-probably-increasing-intensity-tropical-cyclones

## Le bac virtuel

- Calcul : approximation de Boussinesq, tourbillon et fonction de courant, grille de 200 × 80 (ou
  plus petite si l'ordinateur est lent), loi de densité de l'eau de Tanaka et al. (2001), eau
  salée : + 0,76 kg/m³ par gramme de sel par kilogramme. Détail : `js/bac-moteur.js`.
- Vérification : vitesse du front quand on retire la cloison (eau à 40 °C dans de l'eau à 20 °C),
  4,1 à 4,2 cm/s calculés pour 4,2 cm/s prévus par la théorie (0,5 × racine(g' H)). Essai :
  `node outils/essai_bac.js cloison40`.
- Simplifications dites à l'élève : calcul en deux dimensions, « verser vite » imité, frottement
  contre les parois avant et arrière ajouté, eau plus visqueuse à l'étape du vent pour que la
  circulation reste lisible.

## Autres valeurs citées

- Eau profonde : « environ 4 °C en moyenne » sous 200 m (NOAA Ocean Exploration).
  https://oceanexplorer.noaa.gov/ocean-fact/temp-vary/
- Gulf Stream : courant de surface poussé par les vents ; environ 6,4 km/h en moyenne, environ
  9 km/h au plus vite (NOAA Ocean Service). https://oceanservice.noaa.gov/facts/gulfstreamspeed.html
