# PatternStudio

[Retour à l’accueil du projet](README.md) · [Site en anglais et captures d’écran](https://maxdrlove.github.io/PatternStudio/)

PatternStudio est un espace de travail Windows pour le patronage et les ateliers
de couture. Tracez et graduez vos patrons, préparez la coupe et produisez des
planches imprimables et des dossiers techniques. Un fichier `.patproj` réunit
patrons, matières, notes d'essayage et stock, sans compte ni serveur.

L'interface démarre **en anglais**. Le français, l'espagnol et l'allemand sont
inclus : choisir **Français** dans la liste **Language** du studio. Les libellés
de ce guide correspondent à ce mode.
L'interface et les conseils de la galerie sont traduits ; les noms, notes et
données du document conservent leur langue. Enregistrer pour conserver le choix.

| Étape | Fonctions |
| --- | --- |
| **Patronage et essayage** | Tracer ou générer un patron, contrôler les coutures et les cotes, graduer avec des barèmes personnalisés et comparer l'ajustement sur des mannequins 3D. |
| **Préparation de la production** | Suivre les échéances et la validation du prototype, comparer les rouleaux et enregistrer les sorties de stock. |
| **Livrables** | Imprimer à l'échelle, exporter vers les outils compatibles SVG, DXF et HP-GL, et publier une révision figée du dossier technique. |

## Démarrer dans Visual Studio 2026

Installer **Développement Desktop en C++** (MSVC v145), le SDK Windows
10.0.26100.0, Windows App Runtime 1.7 x64, WebView2 Runtime et Node.js
avec npm (22.12 ou plus récent recommandé). Ouvrir [PatternStudio.slnx](PatternStudio.slnx), autoriser
la restauration NuGet, sélectionner **Debug | x64** ou **Release | x64**, puis
appuyer sur **F5**. La solution compile l'hôte Windows et assemble le studio JavaScript.

Depuis PowerShell, à la racine. Le script détecte Visual Studio avec `vswhere`
et accepte une version Insiders si aucune installation stable compatible n'est trouvée :

```powershell
$config = 'Release'  # ou Debug
.\tools\MSBuild.ps1 .\PatternStudio.slnx /restore /p:Configuration=$config /p:Platform=x64
& ".\build\ui\$config\PatternStudio.exe"
```

[MSBuild](ui/PatternStudio.vcxproj) restaure les dépendances npm verrouillées
à la première compilation ou après modification du manifeste, puis construit
le module local avec esbuild. Conserver le répertoire `studio`, les licences
et les bibliothèques livrées à côté de l'exécutable. Une fois la compilation
terminée, Node.js ne sert qu'aux outils, aux tests et à l'export en lot.

Le [studio local](ui/studio) gère la géométrie, le patronage, la gradation, la coupe,
l'essayage et les [fichiers `.patproj`](ui/studio/projectCore.js). L'[hôte WinUI](ui/MainWindow.xaml.cpp)
fournit les dialogues de fichiers, l'enregistrement atomique et l'impression Windows.
Les anciens projets v1 sans section `studio` restent compatibles. L'hôte accepte
les fichiers projet UTF-8 jusqu'à 128 Mio. Le tracé sur image
et l'étalonnage à deux points sont conservés ; l'ancienne API de contours OpenCV
n'était pas utilisée par le studio.

### Créer un installateur ou un ZIP portable Windows

Exécuter `.\tools\Build-Release.ps1` dans PowerShell 7.2 ou plus récent. Le
[script](tools/Build-Release.ps1) compile en Release x64 et écrit le ZIP et
sa somme SHA-256 dans `build\release`, sans dépendre de fichiers de publication.
Extraire le ZIP au complet, puis lancer `PatternStudio.exe`. Les prérequis
sont rappelés dans [`Getting-Started.txt`](tools/Getting-Started.txt).

Avec [Inno Setup 6](https://jrsoftware.org/isinfo.php), utiliser
`.\tools\Build-Release.ps1 -Installer` pour générer aussi `*-setup.exe` et sa
somme SHA-256 dans le même dossier. L'installateur non signé installe l'application
pour l'utilisateur Windows courant, crée un raccourci dans le menu Démarrer
et permet la désinstallation depuis les Paramètres Windows. Les composants
Microsoft indiqués dans le guide de démarrage restent nécessaires.

## Essayer la garde-robe

Dans le **Tableau de bord**, cliquer sur **Exemples de saison** à côté de
**Voir le patron**.
**Ouvrir une copie** ajoute un modèle sans écraser le projet courant.
**Ajouter les 37 projets** les copie tous dans **Gestion d’atelier → Projets**.
**Annuler** retire l'import en une opération. Appliquer les changements puis
enregistrer l'atelier dans un fichier personnel. Le filtre de la galerie cherche
dans les noms des vêtements, constructions et collections ; le vider réaffiche
toutes les cartes.

| Collection | Projets modifiables |
| --- | --- |
| Printemps | Chemise en popeline, jupe trapèze, veste légère, pantalon droit, débardeur en jersey |
| Été | T-shirt, short de marche, maillot de bain une pièce, robe d'été, haut d'entraînement |
| Automne | Jean indigo, chandail à capuchon, veste d'atelier, culotte extensible, legging |
| Hiver | Manteau long, tuque côtelée, écharpe double épaisseur, chandail à col rond, pantalon de pyjama |
| Fin de semaine | T-shirt ample à poche, chandail ample à capuchon, jean fuselé |
| Villégiature | Haut en lin sans manches, jupe midi, chemise à col ouvert et manches courtes |
| Mouvement | Legging capri, haut d’entraînement à manches longues, short extensible |
| Habillée | Robe de soirée évasée, veste courte, longue écharpe, robe de cocktail à encolure carrée, pantalon de soirée ajusté, jupe habillée mi-mollet, chemise à pied de col, manteau long de soirée |

Pour imprimer un grand patron sur plusieurs feuilles, choisir **Plan assemblé**
ou **Par pièce**, puis le papier (par exemple A4 ou Lettre) et l'échelle 100 %.
**Vue d’ensemble** affiche les feuilles dans leur position d’assemblage ; cliquer
sur une vignette ouvre sa feuille. Assembler par ligne et colonne en alignant les
croix. **Ignorer les feuilles vides** laisse les emplacements vides dans la vue
sans décaler les feuilles restantes.

Le [projet autonome](examples/SeasonalWardrobe.patproj) contient huit collections,
dix tissus et trois tailles de démonstration. Les mesures sont **fictives et estimées**.
Pour la tuque, mesurer puis saisir le **Tour de tête** dans **Mensurations**
et enregistrer avant le tracé : le profil par défaut utilise une estimation.
Toute mesure modifiée dans **Mannequin 3D** est marquée comme mesurée.
Travailler sur une copie : la
commande `node .\ui\studio\tools\wardrobe.mjs` régénère le fichier public.

## Premier projet et sauvegarde

1. Sans projet ouvert, le studio démarre sur le **Tableau de bord** avec un
   **T-shirt en jersey** de démonstration. **Couture** affiche le guide
   d'assemblage et **Coupe** propose un placement déjà calculé pour un
   vêtement, sur un jersey d'exemple de 160 cm de large. Vérifier les mesures
   et le tissu réel avant de couper. Le tableau de bord affiche un aperçu
   des pièces visibles, l'état du projet et les productions à venir avec leurs blocages.
   Les indicateurs cliquables ouvrent les projets, le planning, la production
   ou l'inventaire. Les cartes d'outils regroupent les pages par étape, et
   l'agenda affiche les prochaines tâches et les essayages du profil actif.
   **Voir le patron** ouvre le tracé 2D. Les panneaux d'options sont ouverts
   par défaut et se replient en cliquant sur leur titre. Les préférences et
   les commandes de fichier et d'édition sont regroupées dans la barre du haut.
   Dans **Projet**, cliquer sur une carte de pièce pour la sélectionner dans
   l'aperçu et afficher ses mesures de segments. Les raccourcis latéraux
   donnent accès aux calques, aux formats d'échange et à la bibliothèque.
2. Dans **Tailles**, choisir le référentiel puis utiliser les boutons de taille
   pour comparer les écarts avec le modèle actif avant d'appliquer une taille.
   La table reste consultable par recherche et par type de mesure (**Corps**
   ou **Vêtement fini**). Les correspondances ne s'affichent que si le
   catalogue contient une conversion explicite.
   Dans **Mensurations**, choisir un modèle et rechercher ses mesures dans
   les fiches illustrées, ouvertes par défaut. Les écarts se mettent à jour
   sans effacer la saisie lors d'un changement du profil de comparaison.
   Les raccourcis donnent accès à la fiche client et aux mesures supplémentaires,
   que l'on peut prévisualiser avant de cliquer sur **Enregistrer les mensurations**.
   Dans **Patron 2D**, sélectionner une pièce au-dessus du dessin ou ouvrir
   directement les réglages de construction, de position ou de marquage.
   Examiner l'aperçu avant de cliquer sur **Générer le patron**. La génération
   remplace le tracé actif ; utiliser **Annuler** ou travailler sur une copie.
   Dans **Matières**, rechercher un tissu dans la bibliothèque de cartes,
   puis modifier ses propriétés dans les groupes ouverts de l'inspecteur.
   Chaque carte montre une texture illustrée (photo importée ou texture générée
   d’après la structure et la couleur). La **Bibliothèque de tissus** s’ouvre
   sur des tuiles de catégories illustrées : **Mes tissus** puis 88 étoffes
   réparties en tissés, tissés à motifs (vichy, tartan, pied-de-poule, rayures,
   pois, seersucker, jacquard…), mailles, voiles transparents, velours et
   feutres, dentelles et filets, cuirs et techniques, doublures, ameublement,
   sport et extérieur, cérémonie et costumes, denim et vêtements de travail.
   Cette dernière catégorie comprend notamment le denim brut, selvedge,
   extensible et délavé, ainsi que des toiles de travail. La recherche parcourt vos
   tissus et toutes les catégories. Choisir une étoffe ouvre ses **Variantes** :
   couleurs (nuancier ou couleur personnalisée), motifs et armures compatibles
   avec l’étoffe. Le cuir, le vinyle ou le feutre, par exemple, n’offrent que des couleurs ;
   le matelassé se choisit comme un tissu distinct. Pour passer du jersey à l’interlock
   ou du denim au satin, choisissez une autre référence. En changeant de catégorie,
   choisissez une nouvelle étoffe pour afficher ses variantes. Comme pour les fils, la
   variante se charge dans le formulaire de l’inspecteur (« Exemple du
   catalogue ») : ajustez nom et valeurs, puis
   **Ajouter comme nouveau tissu** crée et active le tissu avec sa texture. Les
   valeurs du catalogue sont indicatives et doivent être remplacées par celles
   du fournisseur. Les tissus de **Mes tissus**, créés dans le formulaire ou
   ajoutés depuis le catalogue, génèrent aussi des variantes. Choisir une
   couleur, un style ou une armure affiche un aperçu sans toucher au tissu
   d’origine. **Utiliser ce tissu** enregistre la variante comme une nouvelle
   fiche et l’applique au projet. La texture générée est une illustration :
   vérifiez les données fournisseur, notamment si l’armure change.
   **Conversion des métrages
   (yards)** convertit yards et mètres en direct et donne la table de 1/8 à
   10 yards en pouces, centimètres et mètres (1 yard = 91,44 cm).
   Les fils ont leur propre onglet **Fils**.
   Dans **Stylisme**, ouvrez **Encre** dans la barre du croquis pour afficher
   la palette, choisir une des quatre épaisseurs ou saisir une valeur précise.
3. Vérifier **Contrôle**, puis choisir **Gradation**, **Essayage** ou **Coupe**.
   Dans **Mannequin 3D**, les réglages de pose et de mensurations sont ouverts
   par défaut. La recherche filtre les champs sans effacer la saisie.
   Dans **Essayage**, basculer entre les cartes de matière, de déformation, de
   tension ou de contact. Le rapport résume les résultats estimés de chaque vue.
   Dans **Contrôle**, la synthèse distingue les coutures compatibles, les
   écarts hors tolérance et les pièces présentant une alerte de géométrie.
   Après le contrôle des crans par taille, les schémas sont ouverts par défaut.
   Dans **Gradation**, cocher les tailles et dimensions puis les superposer.
   Cliquer sur une carte de résultat pour isoler sa taille et voir l’état des coutures.
   Dans **Coupe**, les raccourcis indiquent l’état de la préparation, du placement,
   du suivi et de l’impression. Les contraintes du tissu et les schémas des crans
   restent accessibles dans l’inspecteur.
   Dans **Confection**, chaque opération est indiquée comme prête, terminée ou
   bloquée. Le bouton **Outils de confection** mène aux comparaisons de bords,
   aux essais sur chute et aux réglages de finition sans masquer les opérations.
   Dans **Dossier technique**, les cartes mènent aux annotations, fournitures,
   étapes et révisions de production. Les PDF et le CSV sont accessibles depuis
   la vue d’ensemble. Dans **Gestion d’atelier**, les indicateurs du planning
   ouvrent les projets, collections ou stocks ; une carte de stock mène à son
   formulaire de mouvement. Dans **Révisions**, choisir un instantané par sa
   carte, afficher ou masquer le tracé précédent, puis consulter les commentaires
   épinglés ou restaurer la version si le rôle l’autorise.
   Le mode **Débutant** simplifie les outils et masque la gradation, la coupe
   et le dossier technique. Les modes **Atelier** et **Industriel** les
   affichent tous les deux. L’application Windows démarre maximisée ;
   restaurer la fenêtre permet de la redimensionner. Les thèmes **Clair**,
   **Sombre**, **Lin** et **Sauge** du studio ne changent pas les sorties papier.
   La navigation est regroupée par étape. Faire glisser le séparateur
   de l'inspecteur pour le redimensionner, ou le sélectionner et utiliser les
   flèches du clavier. Le choix de langue est indépendant de l'unité.
4. **Ctrl+S** enregistre le fichier `.patproj`, **Ctrl+Maj+S** enregistre une copie
   et **Ctrl+O** ouvre un autre fichier.

**Enregistrer le projet** écrit directement dans le fichier ouvert. Le premier
enregistrement, **Enregistrer le projet sous** et l'ouverture passent par les
dialogues Windows. Un `*` dans le titre indique des modifications non enregistrées.
Si le fichier a changé sur le disque, le studio conserve les modifications et
propose d'enregistrer une copie plutôt que de l'écraser.

**Appliquer au patron** garde un état en mémoire, sans écrire sur le disque.
**Annuler les modifications** revient au dernier état appliqué ou enregistré.
Ouvrir un autre fichier avec des modifications non enregistrées demande confirmation.
Fermer propose **Enregistrer et fermer**, **Abandonner les modifications** ou
**Annuler**. Le JSON `.patproj` version 1 conserve le document actif à la racine ; les
données supplémentaires sont sous `studio` (schéma 1). Un ancien
projet sans cet objet peut être ouvert et enrichi. Le fichier peut contenir des
mensurations, des photos et des notes privées : ne pas le distribuer comme patron.

## Patronage 2D et cotes

| Bouton | Utilisation |
| --- | --- |
| V / A | Déplacer la pièce entière / déplacer un point bleu ou une poignée de Bézier orange. |
| P | Dessiner un polygone ; recliquer près du premier point pour fermer. |
| B | Tracer au crayon dans le studio ; le contour se ferme au relâchement. |
| C | Tirer le losange d'un segment droit pour le courber ; ajuster ensuite les poignées orange. |
| E | Cliquer près d'une couture, régler `−` / `+`, puis **Appliquer la marge**. |
| N / M | Ajouter un cran / tirer une règle entre deux points. |
| D | Placer une pince en trois clics dans l'éditeur 2D. |
| S | Choisir la pièce et l'écartement au bas, **Ajouter un évasement**, puis générer. |
| Paramétrique / Édition libre | Ouvrir le constructeur / manipuler les nœuds et poignées de Bézier. |

Un déplacement validé s'annule en une fois. Dans **Patron 2D**, **Échap**
annule le glissement ou le polygone en cours. **Alt** suspend l'accrochage ;
le crayon suit le geste sans grille.

Dans **Patron 2D**, **Rectangle** crée une pièce à partir de deux coins opposés. Les commandes de
zoom, de déplacement et de recentrage ne modifient pas le patron.
**Outils de marquage** regroupe le droit-fil, les plis, les coutures, les lignes de
construction, les points de perçage et les pinces.

**Afficher les mesures → Options** contrôle les flèches à deux extrémités par
segment, largeur × hauteur, périmètre (`P`), marges (`M`) et sélection uniquement.
Les longueurs suivent les courbes et le segment de fermeture, hors marges.
Si les étiquettes risquent de se chevaucher, sélectionner la pièce, consulter
l'inspecteur ou la liste **Segments**, ou zoomer. Ces cotes d'écran ne sont
pas des traits de coupe. Les options et l'unité sont enregistrées.

Dans **Taille du vêtement**, les boutons XS à XXL sont des **estimations
PatternStudio v1**. Régler aussi poitrine, taille, hanches, dos, bras et tour
de bras. Sélectionner directement **mm**, **cm** ou **po** dans l'inspecteur ou
l'en-tête du studio, sans redimensionner le patron. Pas corporels : 0,5 cm,
¼ po ou 5 mm ; marges : 1 mm ou 1/16 po.
L'aisance native ajoute 0, 4 ou 10 cm aux tours de poitrine, taille et hanches.
Une formule qui pilote l'aisance se modifie dans le constructeur.

**Redimensionner** change réellement le tracé et réorganise les pièces ;
**Réinitialiser** annule la saisie en attente. La molette et **Tout afficher**
ne changent que la vue. Sur l'ancienne robe à corset, la hauteur des panneaux de jupe,
la surjupe, les liens et les marges restent fixes. Une construction avancée
est recalculée avec ses formules. Les retouches de finition, notamment une
marge et ses crans calculés, conservent la recette. Un changement libre du
contour peut la remplacer par un tracé évalué et détacher les références aux
segments modifiés. Vérifier alors les assemblages et refaire le placement.

## Barèmes, mesures et clients

**Tailles** permet de créer un barème depuis le modèle actif, de modifier le
catalogue JSON et d'importer des barèmes CSV. Familles reconnues : `ISO 8559-1`,
`ISO 8559-2`, `EN 13402`, `ASTM`, `North America`, `Europe`, `Asia`, `Manufacturer`
et `Custom`. Ce sont des familles de classement, **pas des tables officielles
fournies ni une certification**. Conserver la source, l'édition, la région, la
population et la méthode de mesure. Les statuts sont `estimated` (estimation),
`custom` (personnalisé) et `licensed` (licence déclarée). Ce dernier exige une
référence `license` ; le logiciel ne vérifie ni les droits ni l'authenticité.

Seules les valeurs `body` modifient le corps ; `garment` décrit le vêtement
fini. Un `M` n'est jamais converti en un autre `M` par défaut. Chaque entrée
de `conversions` précise `from` et `to` (chacun avec `id`, `version`, `label`),
sa propre source, version et provenance. Le sens inverse exige une autre entrée.

Exemple **fictif et personnalisé** de catalogue, sans valeurs normatives :

```json
{
  "schema": 1,
  "standards": [{
    "id": "atelier-exemple-v1",
    "family": "Custom",
    "name": "Barème de démonstration",
    "region": "Local",
    "population": "Exemple adulte",
    "unit": "cm",
    "source": "Exemple utilisateur",
    "version": "1",
    "status": "custom",
    "primary": ["bust", "waist", "hip"],
    "definitions": [
      {"key": "bust", "name": "Poitrine", "method": "Méthode utilisateur"},
      {"key": "waist", "name": "Taille", "method": "Méthode utilisateur"},
      {"key": "hip", "name": "Hanches", "method": "Méthode utilisateur"}
    ],
    "rows": [{
      "label": "Exemple",
      "body": {"bust": 90, "waist": 72, "hip": 96},
      "garment": {"bust": 94, "waist": 76, "hip": 100}
    }]
  }],
  "conversions": []
}
```

Le plus simple est d'exporter un exemple puis de le compléter. En-tête du
barème CSV (virgule, décimales avec point, un référentiel et une version par fichier) :

```csv
id,family,name,region,population,unit,source,version,status,license,primary,key,measurement,method,guide,label,kind,value
```

`primary` sépare les clés par `|`. Répéter les métadonnées sur chaque ligne.
Pour une définition seule, laisser `label,kind,value` vides ; pour une mesure,
indiquer une taille, `body` ou `garment` et une valeur dans l'unité du barème
(`cm`, `mm`, `in`). Les conversions restent dans le catalogue JSON. Le
dictionnaire réutilisable utilise un CSV distinct :

```csv
key,name,method,guide
```

**Mensurations** propose 19 mesures avec guides illustrés, les catégories
adulte, enfant ou libre, l'affectation, les bibliothèques et la comparaison de
profils. Ajouter des clés personnelles comme `arm_length_left` et
`arm_length_right`. Les compléments initiaux sont estimés. La fiche client
conserve notes, photos et rendez-vous. Le calendrier ICS utilise l'heure locale,
vérifie les conflits du profil et omet noms, photos et notes. Dupliquer un
profil ne copie pas sa fiche client. L'export de bibliothèque l'exclut par
défaut mais contient encore les noms de profils et les mensurations.

## Patronage, construction et gradation

Dans **Patron 2D**, choisir parmi 45 blocs de départ estimatifs, en plus du
patron libre : chemises, blouses, polos, débardeurs, tuniques, pulls, cardigans,
pantalons, shorts, jupes, robes, chemises de nuit, vestes, blazers, manteaux,
imperméables, parkas, peignoirs, culottes, soutiens-gorge, vêtements de sport,
jeans, leggings, chandails à capuchon, maillots, shorts de bain, bodies,
combinaisons, pyjamas, salopettes, tabliers, gilets, capes, sacs, tuques et
écharpes, ainsi qu'un pantalon de jogging, une jupe froncée, une jupe
portefeuille et un short de nuit.
**Base sur mesure** crée un corsage sans manches ni aisance.
Les combinaisons, barboteuses et pyjamas ont des coutures de taille appariées
et des crans de montage devant et dos.
Les nouveaux patrons de combinaison et de barboteuse ont un milieu dos
en deux pièces prévu pour une fermeture à ajuster sur une toile.
Dans **Coupe** ou **Validation**, le contrôle des crans affiche l'écart sur
le patron de base et les tailles gradées en millimètres. Dépliez une ligne
pour voir les bords concernés. En présence d'embu, vérifiez les crans
manuellement.
Le jogging, le short de nuit et la jupe froncée ont une coulisse qui passe sur les hanches.
Ajustez l'élastique sur la personne et laissez une ouverture pour l'insérer.
Utilisez un bord-côte extensible pour les poignets de cheville du jogging.
Le tablier comprend un tour de cou, des liens avec lignes de pli et une poche
plaquée avec repères de placement. La jupe portefeuille a deux devants qui se
recouvrent et une ceinture continue à nouer. Le repère court de la ceinture
indique le passage du lien intérieur : vérifiez sa position et le recouvrement
sur une toile avant de finir l'ouverture.
Dans **Patron 2D → Retouches d’essayage**, augmentez ou réduisez le
recouvrement des devants à la taille ou la profondeur de fourche du short
de nuit. Le short garde la même ouverture de taille et, si la longueur est
automatique, la même longueur d’entrejambe. L’aperçu se met à jour avant la
génération ; les crans de montage des côtés de la jupe et des entrejambes du
short sont recalculés à chaque taille. Vérifiez le résultat sur une toile.
L'éditeur peut afficher une grille et des règles dans l'unité active ; la pièce
sélectionnée est mise en évidence et une légende distingue coupe, piqûre et pli.
Ces aides visuelles ne modifient ni la géométrie du patron ni l'échelle
d'impression.

- **Guidé** : ajustement, encolure, col, manche, poignet, poche, bas et coupe
  selon le vêtement. Les options d'aisance sont ajusté, semi-ajusté, ample
  et extensible.
- **Paramétrique** : contrôler dimensions, marges, ourlet et proportions.
  La hauteur de tête de manche est ajustée à la longueur courbe de
  l'emmanchure ; les entrejambes du pantalon et du short sont ajustées
  séparément à la même longueur de couture. Les dimensions impossibles sont signalées.
- **Formules** : saisir un programme JSON ou utiliser l'assistant. Les valeurs
  du profil sont stockées en cm, mais la géométrie, les formules et les
  déplacements techniques sont en **mm**, les angles en degrés. Les expressions
  acceptent `+ - * /`, parenthèses, `min`, `max`, `abs`, `sqrt` et `round`,
  pas de JavaScript arbitraire.

Exemple pour un T-shirt : longueur calculée à partir du dos, aisance à partir
de la taille, évasement du dos autour du pli.

```json
{
  "aliases": {"dos": "back_length"},
  "increments": {"ajout": 55},
  "variables": {"longueur": "dos * 1.6"},
  "parameters": {"length": "longueur", "ease": "waist / 20"},
  "operations": [{"kind": "spread", "piece": "back", "amount": "ajout"}]
}
```

Dans l’assistant de formules, choisir une pièce, renseigner l’angle et son
pivot local en mm, puis **Ajouter la rotation autour du pivot** pour insérer
l’opération sans éditer le JSON. La rotation porte sur toute la pièce et ses
repères, pas sur le transfert d’une pince. Les autres opérations sont `rotate`
(`degrees`, pivot facultatif), `mirror`, `scale` (`x`, `y`) et `crop` (`y`).
Un recadrage refuse les coutures indexées ou repères qui deviendraient
ambigus. Contrôler l'aperçu puis **Générer le patron**.
Dans **Bases et gabarits de l’atelier**, conserver soit la construction soit
uniquement le tracé évalué, et, si nécessaire, interdire les exports. Les
gabarits peuvent être exportés et réimportés en fichiers JSON
`.patternblock.json` ; à l’import, le format, la taille et la construction
sont vérifiés avant l’ajout à la bibliothèque.

### Tracé et contrôle

- **Outils de tracé et accrochage** : polygone, ellipse, nœuds, poignées,
  pince/plissé (3 points), droit-fil et lignes de pli, coupe, piqûre ou
  construction (2 points), perçage. `Alt` suspend l'accrochage. L'inspecteur
  accepte `M`, `L`, `Q`, `C`, `Z` ; la création JSON accepte aussi un arc
  `["A", centreX, centreY, angle]`. Rotation, miroir, alignement et groupes
  utilisent les pièces sélectionnées ou leurs identifiants.
- **Calque de référence** : BMP, JPEG, PNG, SVG, TIFF (première page) ou WebP.
  Renseigner la distance connue, choisir **Étalonner le fond** et cliquer sur
  deux points. Régler l'opacité et verrouiller la position. C'est un support
  de traçage, pas une vectorisation automatique.
- Les indices techniques commencent à 0. Exemple de contrainte :
  `[{"from":0,"to":1,"kind":"distance","value":120}]`.
  Autres types : `horizontal`, `vertical`, `angle`. Les dépendances circulaires
  et les contraintes en conflit sont rejetées.
- **Couture, ourlet, droit-fil et matière** : choisir un bord ou tous les bords,
  le coin (onglet, biseau, carré, pointe, retour au pli), le droit-fil à
  1, 2 ou 4 sens et le rôle (principal, doublure, thermocollant).
  Les crans plat, fente, V et coche acceptent des formules : `edge / 2`
  pour la position, `max(2, seam / 3)` pour la profondeur.
- **Contrôle** : vérifier contours fermés, intersections, marges, droit-fil
  et assemblages. Exemple : `[{"a":["front",1],"b":["back",1],"ease":0,"tolerance":2,"reverse":false}]`.
  Les suggestions de couture et d'inversion sont géométriques : vérifier le
  sens et les longueurs avant **Contrôler et enregistrer**.

### Gradation et points de mesure (POM)

Choisir le **Barème**, les libellés (y compris numériques ou étendus), les
dimensions à faire varier et les déplacements par taille. Exemple :
`[{"label":"XL","piece":"front","index":1,"dx":4,"dy":0}]`. Pour un repère
non paramétrique, remplacer `index` par `mark` et éventuellement `scale`.
Les étiquettes acceptent `{size}`. **Superposer les tailles** recalcule chaque
taille, vérifie orientation et coutures, et enregistre les règles avec le
barème. Changer de barème n'applique pas les anciennes règles aux nouveaux libellés.
Isoler une taille pour créer un projet indépendant, ou exporter les POM en CSV.
Le tableau distingue le corps, la cible avec aisance et les dimensions du tracé
hors marges. Les POM du vêtement ne sont affichés que si le contour et les
repères correspondent encore à un bloc généré vérifié. Les pièces importées ou
retouchées gardent leurs dimensions génériques, sans points de vêtement devinés.
Un patron importé sans mensurations liées ne reprend pas celles du client actif,
même si le libellé est identique.
Dans **Gradation → Mesures personnalisées**, nommez une cote puis choisissez sa
pièce et son segment ; sa longueur suit les points d’ancrage du segment pour
chaque taille et figure dans le tableau et le CSV POM. Si une retouche supprime
un ancrage, la cote est signalée comme obsolète et n’est pas devinée.

## Atelier, matières et collections

**Gestion d’atelier** centralise les tâches, responsables, échéances, projets,
collections et moodboards. Un projet créé devient actif et reçoit une copie
des profils. Les projets d'un même fichier ont leurs propres patrons, profils,
réglages 3D et documents, mais partagent les tissus et **un seul stock**.
Ouvrir un autre projet ne nécessite pas un second fichier.

- Le **Tableau de bord**, affiché au démarrage, présente le projet actif,
  les échéances, les blocages, les tâches restantes et les alertes de stock.
  Dans **Gestion d’atelier → Fiche de lancement**, renseignez le responsable,
  validez le prototype physique et créez les lots par tissu et coloris avec
  leurs quantités pour le patron de base ou par taille gradée.
- Dans **Coupe → Coupe de production**, comparez les rouleaux selon leur laize
  utile et leur métrage non réservé, ou répartissez les quantités d'une taille
  entre plusieurs rouleaux. Les réservations et sorties réelles suivent chaque
  rouleau, sans déduire le stock physique avant la sortie. Enregistrez le métrage
  prélevé et les chutes réutilisables,
  puis utilisez **Enregistrer la sortie de stock du lot** pour déduire le métrage
  et libérer la réservation. Les chutes sont consignées sans créer de stock.
- Dans **Dossier technique → Annotations du dessin**, ajoutez des repères
  numérotés de couture, finition ou mesure. Après validation du prototype, la
  **Révision de production** fige les quantités, les estimations de coupe, la
  nomenclature, les dessins et les mesures avec une tolérance de longueur en
  millimètres. Toute divergence reste visible sans modifier la révision publiée.
  Imprimez ou archivez le PDF si vous voulez garder une révision avant de la
  remplacer : le projet conserve la dernière révision publiée.
- **Matières** : coton, polyester, lin, laine, soie, denim, cuir, mélanges
  élasthanne, nylon, viscose, lyocell, acrylique, chanvre, tissus techniques
  ou personnalisés. Choisir séparément la structure (popeline, sergé,
  jersey, maille côtelée, etc.) et renseigner la composition,
  le grammage, la laize, l'épaisseur, la densité, les directions, extensions
  et retraits chaîne/trame, la flexion, le cisaillement, la friction et le
  tombé. Compléter couleur, texture, rapports, prix au mètre et fournisseur.
  La teinte écran, le code de teinte fournisseur, la référence, le lot de
  teinture et la finition sont renseignés séparément. Le test manuel d’extension
  mémorise la jauge, la charge, la durée, les longueurs chargée et récupérée,
  puis calcule l’extension chaîne/trame. Il s’agit d’observations fournies par
  l’utilisateur, pas d’un protocole normalisé ni d’une certification.
  Les exemples ne remplacent pas les essais matière.
- **Stock** : créer des articles en mètres, kg ou pièces entières, avec
  emplacement et seuil d'alerte. Lier les rouleaux aux matières en mètres.
  Après optimisation, **Préparer la sortie de coupe** remplit le formulaire ;
  **seul Enregistrer le mouvement débite le stock**. Les sorties sans stock
  suffisant sont refusées. L'historique indique le projet et le motif. Après
  avoir enregistré une sortie de coupe, mesurez la longueur et la largeur d’une
  chute réutilisable et enregistrez-la pour le tissu concerné ; elle apparaîtra
  comme rouleau étroit dans les comparaisons et plans de coupe suivants.
- **Moodboard** : cartes de projet ou de collection, notes, couleurs, photos,
  étiquettes, tri, filtre et réordonnancement. L'import HTTPS explicite contacte
  le serveur choisi, qui doit autoriser CORS. Les aperçus WebP sont intégrés
  au fichier. **Moodboard à côté** permet de les consulter pendant le tracé.
  Depuis une collection, créer un catalogue imprimable avec sa saison, sa
  direction artistique, choisir et réordonner les projets, modifier la couverture
  et inclure les dessins de patrons, matières, coloris, tailles et inspirations.
- **Stylisme** : silhouettes schématiques et importées, plume, crayon, pinceau,
  symboles de col, manche, poche, fermeture et couture. Exporter le croquis SVG
  ou l'épingler. **Présenter** utilise les cartes filtrées, avec cadrage,
  plein écran si disponible, JPG, diapositives PDF et PPTX à images intégrées.

## Mannequin, essayage et finitions

**Mannequin 3D** construit un buste de couture neutre à partir de 20 mesures.
Choisir une forme de départ (femme, homme, adolescente, adolescent, fille,
garçon, bébé), un type de corps et une stature (petite, moyenne, grande). Les
femmes offrent moyenne, mince, grande taille, athlétique, sablier, poire
(triangle), triangle inversé, rectangle et pomme (ovale) ; les hommes les mêmes
sans sablier ; les adolescents moyenne, mince, grande taille et athlétique ;
les enfants et bébés moyenne, mince et grande taille. Les silhouettes adultes
respectent les règles buste/taille/hanches de la méthode FFIT (Female Figure
Identification Technique), l'écart poitrine-taille (« drop ») des tailleurs pour
les hommes (moyen ≈ 15 cm, athlétique ≥ 20 cm, corpulent ≤ 6 cm) et les seuils
OMS du rapport taille/hanches (pomme ≥ 0,85 femmes, ≥ 0,90 hommes). Les
statures moyennes sont 166 cm (femme) et 178 cm (homme), ±10 cm pour petite et
grande ; le bébé va d'environ 68 à 80 cm avec un tour de tête de 43 à 47 cm.
Les enfants ne reprennent le type adulte que partiellement. Morphologie et
stature agissent séparément : une stature plus grande allonge surtout les
jambes et le buste, une grande taille augmente les tours sans changer la
hauteur. Les 102 préréglages sont des blocs **estimatifs** (source
PatternStudio v3), pas des barèmes officiels,
enquêtes ni courbes de croissance : mesurer la personne avant la coupe.
Le mannequin bébé a une tête plus ronde qui représente environ un quart de sa
stature, un cou moins apparent et des membres proportionnellement plus courts.
**Mètre ruban** affiche des repères à l'écran sur le maillage réel ; leurs
valeurs sont calculées sur les polygones rendus et égalent les mesures saisies.
**Mettre à jour et essayer** réutilise le profil attribué ; **Enregistrer et
comparer** garde une copie sans données client et essaie le même patron, sans
le modifier, côte à côte. Modifier les proportions et la pose, puis
**Mettre à jour le mannequin** pour recalculer le patron. Vues face, dos, profil et perspective ; glisser pour tourner,
clic droit pour déplacer, molette pour zoomer.

Les imports OBJ, FBX, glTF et GLB restent **statiques**. Fournir un maillage
triangulé autonome, sans squelette, instances ni morphes (250 000 sommets
maximum). Par défaut, 1 unité glTF/GLB = 1 m ; OBJ/FBX = 1 mm. Corriger le
facteur `mm / unité source` si nécessaire. Export de scène en OBJ, glTF, GLB
ou USDZ ; pas d'export FBX. Un maillage importé requiert un solveur compatible
pour l'essayage, ou un retour au mannequin paramétrique.

**Essayage** déplie les pièces coupées au pli, crée les paires en miroir et les
copies multiples, assemble les bords par longueur d'arc et pose le tissu contre
le torse, la tête, les bras, les jambes et les pieds mesurés. Le drapé local se
calcule en arrière-plan ; quitter la vue annule le calcul en cours. Un résultat
récent est réutilisé si les paramètres n'ont pas changé. **Coutures** permet
d'associer les bords graphiquement (flèches de sens, longueurs,
tolérance). Le panneau compare le corps, la cible et les dimensions réelles du
patron sur la ligne de couture (poitrine, taille, hanches, manche, entrejambe,
bande de bonnet). Dans **Placement et tombé**, sélectionner le maillage
**Détaillé**, puis **Mettre à jour l’essayage**, pour échantillonner plus finement
les courbes et les coutures et augmenter le nombre de triangles du tissu.
Le calcul prend plus de temps et ne change pas le patron 2D.
Les cartes d'allongement, de tension relative et de contact
sont des **estimations** d'un modèle quasi statique à ressorts, pas des
pressions en pascals ni une simulation textile calibrée. Un hachage spatial
sépare les sommets de tissu proches et non voisins, puis signale les paires
d'auto-contact restantes ; ce n'est pas une détection continue des collisions
entre triangles. Un contact rouge (traversée du mannequin ou auto-contact
échantillonné) ou un allongement au-delà d'environ 100 % signale qu'il faut
vérifier le patron, l'extensibilité ou le placement. Les poses assises et la
pression ne sont pas simulées. Dans **Comparer les profils**, choisir une version enregistrée pour
comparer les retouches avant/après sur le même mannequin, le même tissu et les
mêmes réglages, avec caméras synchronisées et différence du pic d’allongement.
Le rapport reste une estimation ; toujours coudre une toile.

**Palettes de couleurs** : chaque champ couleur (matière, coloris, finitions,
moodboard, encre du croquis) propose des nuanciers Neutres, Denim et indigo,
Tons terre, Pastels, Tons joyaux, Vifs et sport, Vêtements de travail et les
couleurs nommées CSS du W3C, ainsi qu'un champ `#RRGGBB` exact. Ce sont des
aperçus écran sRGB, pas des références Pantone, RAL ni autres nuanciers sous
licence : valider avec un échantillon de tissu réel. Choisir une pastille sur
une couleur de coloris liée la détache du tissu.

Tracer sur un panneau 3D projette le repère sur la pièce 2D. Les surpiqûres,
boutons, boutonnières, passepoils, glissières réglables, rubans, tranches et
parages sont visuels. Des coloris peuvent hériter du tissu ou modifier leur
matière, teinte, finitions et délavage. La matière de coupe reste celle de
**Matières**. Rotation 360°, marche schématique, vues clés de session et JPG
2560 px sont disponibles dans **Rendu et animation**. Choisir également un
éclairage studio équilibré, doux, chaud ou dramatique pour l'aperçu ; ce réglage
ne modifie ni le patron, ni la matière exportée.

Dans **Stylisme**, choisissez **Face**, **Dos**, **Profil gauche** ou **Profil
droit** au-dessus de la feuille. Chaque vue a ses propres tracés, calques,
silhouette et cadrage de travail. Un ancien croquis reste dans **Face**.
Choisir une silhouette intégrée l’applique aux quatre vues, miniatures
comprises ; une image importée reste propre à sa vue. Les silhouettes intégrées sont
anatomiques dans les quatre vues (environ 8 têtes pour l’adulte, 5,8 pour
l’enfant) et sont classées en **Silhouettes de base** (femme, homme, enfant,
silhouette ample), **Morphotypes (fitness)** — ectomorphe fin et long,
mésomorphe athlétique, endomorphe arrondi — et **Formes de corps** :
rectangle, poire, triangle inversé, pomme, sablier et cuillère. Ce sont des
gabarits de dessin, pas des mesures ni un diagnostic morphologique. La **Planche 4 vues** réunit les
quatre dessins côte à côte et permet de les exporter dans un seul SVG.
Les tracés ne sont pas projetés automatiquement d’une vue à une autre.

Les boutons **Encre** et **Bibliothèque de croquis**
ouvrent des panneaux repliables dans la barre. Choisissez **Vêtements**,
**Détails** ou **Formes** ; la bibliothèque se referme à la sélection d’un
motif et les réglages de taille et d’angle restent accessibles. Commencez par un
T-shirt, une chemise, une robe, une jupe, un pantalon ou une veste, puis ajoutez
par exemple une capuche, une poche ou une boutonnière. Les aperçus et les nouveaux
motifs suivent la vue active : dessins de dos, profils gauche et droit en miroir,
formes de base et symboles neutres inchangés. Changer de vue ne modifie aucun
motif déjà posé. Cliquez sur la feuille pour placer le motif à la taille et à
l’angle choisis, glissez pour le redimensionner à la pose, ou utilisez
**Insérer le motif sélectionné**.
Pour déplacer un élément déjà posé, sélectionnez **Déplacer un élément**,
puis glissez son tracé ; maintenez **Maj** pour suivre un seul axe. Ces
éléments de croquis ne modifient pas le patron.

La barre au-dessus du croquis règle l'instrument, l'encre, l'épaisseur et le
calque de dessin. L'inspecteur regroupe aussi la silhouette et les calques.
Avec la **Plume**, cliquez pour poser des points d’ancrage et glissez pour
créer des courbes. Cliquez sur le premier point pour fermer la forme, ou
terminez le tracé ouvert avec **Entrée**. **Échap** annule le tracé en cours.
Utilisez **Modifier les points** pour déplacer les ancrages et leurs poignées
après la pose. Le **Crayon** et le **Pinceau** restent des outils à main levée.
Dans **Encre**, leur opacité se règle séparément ; la **Plume** a aussi la sienne.
Choisissez un **Style de trait** — continu, tirets, pointillés ou surpiqûre —
pour la Plume, le Crayon et le Pinceau. Sur la feuille, le curseur montre la
pointe à l’épaisseur réelle (zoom compris), dans la couleur et l’opacité
choisies, avec un échantillon du style de trait. Activez **Trait droit**
ou maintenez **Maj** au début du geste pour tracer un segment. Avec la
**Gomme**, réglez le rayon et balayez plusieurs tracés ; un seul **Annuler**
rétablit le geste entier. Les calques verrouillés ne sont pas effacés.
Zoomez pour travailler les détails, choisissez **Déplacer** pour parcourir
le croquis agrandi et **Ajuster le croquis** pour revenir au cadrage initial.
L'export SVG et l'épinglage au moodboard gardent le cadrage de la feuille
entière. La gomme cible le tracé du symbole, pas seulement son point d'insertion.

## Coupe, impression et dossier technique

Dans **Coupe**, suivez les étapes **Préparer → Optimiser → Vérifier → Imprimer**.
Réglez le placement dans **Options du plan de coupe**, puis cliquez sur
**Optimiser**. Le calcul se fait en arrière-plan avec progression
et annulation, sans bloquer l'éditeur. Au-dessus du tracé, le plan affiche le
métrage, les chutes et le coût estimés, ainsi que la laize utilisée après retrait
des lisières et prise en compte du pli. Enregistrez les retraits gauche et droit ;
marquez les défauts directement sur le tracé (ou supprimez-les dans la liste).
Ces zones persistantes bloquent le nesting et apparaissent à l'impression. Une
modification des restrictions invalide le plan jusqu'à une nouvelle optimisation.
**Zoom**, **Ajuster le plan** et le glissement d'une zone vide facilitent
l'inspection ; cliquer sur une pièce la sélectionne sans la déplacer. Cliquez
sur une pièce du tracé ou choisissez-la
dans **Ajuster le placement** pour la déplacer, la pivoter ou la verrouiller.
La gradation s'effectue aussi en arrière-plan et ses
résultats sont réutilisés tant que les paramètres n'ont pas changé. Le nesting
utilise la laize après retrait, les marges,
quantités, tailles, sens du tissu, plis, miroirs, droit-fil et espacement. Les
rotations fixes, demi-tours, pas de 90°/15° et orientations des axes du contour restent
subordonnées à ces contraintes. Pour rayures, bandes ou carreaux, régler les
rapports dans **Matières** ; le premier point du repère `match` sert d'ancre,
sinon le coin de l'enveloppe. Déplacer ou verrouiller une pièce, conserver
des variantes et comparer métrage, coût et chutes estimées. Limite : 500
pièces. Le placement vérifie les contours réels pour détecter les
chevauchements et respecter l'espacement demandé. La recherche de positions
candidates est heuristique et ne garantit pas un nesting globalement optimal.
La **Fiche de préparation avant coupe** liste les pièces par taille, quantité,
instruction, pli ou miroir et droit-fil, même sans plan actif. Les contrôles de
production sont enregistrés avec le projet et la fiche s'imprime ; toute
modification du patron, de la matière ou du placement impose de les revérifier.
Le **Suivi de coupe** enregistre les quantités coupées et à recouper, avec une
note par taille et par pièce. Le reste utilisable et l'état « prêt pour
assemblage » sont calculés et imprimables, sans modifier le stock.
Imprimez aussi des étiquettes A4 par taille, avec une option pour ne reprendre
que les lots à recouper.

**Imprimer** est commun aux deux éditeurs. Choisir le patron complet (y compris
les calques masqués), les calques visibles, la pièce sélectionnée ou les pièces
cochées. **Plan assemblé** conserve les positions ; **Par pièce** démarre
chaque pièce sur une nouvelle feuille.
Dans l’aperçu, **Vue d’ensemble** montre les positions relatives des feuilles ;
cliquer sur une vignette simplifiée ouvre la feuille correspondante. Le tracé
complet est généré pour la feuille affichée et lors de l'impression.

- Lettre US par défaut (8,5 × 11 po), A4 à A0, Légal, Tabloïd, traceurs 24 × 36 ou 36 × 48 po ; portrait,
  paysage, rotation du patron, marges papier, recouvrement et filigrane.
- Activer séparément les marges de couture, repères et noms. Choisir couleur,
  monochrome, miniature (5 à moins de 100 %) ou projection (100 %, grille de 50 mm).
- **Imprimer / PDF** ouvre le dialogue Windows pour les imprimantes locales et
  réseau installées, y compris Microsoft Print to PDF. Sélectionner le même
  papier et la même orientation, puis choisir **100 %**, sans ajustement, marges ajoutées
  ni en-têtes dans le pilote. Imprimer d'abord la page test, mesurer le carré
  de **50 × 50 mm** et la règle de **100 mm**, puis aligner les croix de recouvrement.
- Enregistrer des profils d'impression (papier, orientation, marges et repères) ;
  les profils Lettre US, A3 et traceur 36 × 48 po sont modifiables. Le contrôle
  préalable vérifie le plan et l'échelle ; seul le pilote confirme les marges
  imprimables et les papiers pris en charge.
  Ajouter un plan d'assemblage imprimable, omettre les feuilles vides sans
  renuméroter les autres, ou sélectionner des feuilles à réimprimer en conservant
  leurs numéros d'origine.
- Le **Pack PDF atelier** regroupe la couverture, la liste de coupe, le tissu et
  les réglages de machine choisis, le guide de confection disponible, les notes
  d'essayage et les feuilles du patron à taille réelle. Vérifier la page étalon
  et imprimer le patron à 100 %.

Dans **Projet → Découpe, projection et échange industriel**, le **Projecteur
calibré** affiche le patron en plein écran. Mesurez sa règle de contrôle de
100 mm avec une règle physique et saisissez la longueur réelle pour ajuster
l’échelle de projection ; la calibration est conservée localement.

Le **Dossier technique** rassemble le dessin à plat, la vue 3D jointe manuellement,
la nomenclature (BOM) et son CSV, les POM, surfaces en mm²/cm²/in², longueurs des
segments, consignes d'entretien, notes et gamme de montage illustrée avec liens
HTTPS. Actualiser la capture après une modification. Les sorties réelles du
stock ne s'additionnent pas aux besoins estimés. Imprimer le dossier ou le guide
des tailles seul en PDF. **Devis client PDF** reprend le coût matière et main
d’œuvre disponibles ainsi que la marge indicative, puis permet de régler le
prix proposé, la quantité, la devise et la validité. Le devis n’affiche pas les
coûts internes ; taxes et livraison restent exclues sauf mention explicite.
Dans la nomenclature, choisir **Fil**, **Élastique**, **Fermeture à glissière**,
**Bouton**, **Doublure** ou **Thermocollant**, puis remplir les détails de la
fourniture. Pour le fil, préciser son type, son titre (p. ex. Tex 30), son usage
et sa teinte ; **Reprendre la couleur du tissu** copie la teinte écran sans
modifier le code fournisseur. Ces informations figurent dans le PDF et le CSV.
**Exporter le brouillon de traçabilité du produit** crée aussi un JSON contenant
la référence du projet, la matière sélectionnée, les fournitures, l'entretien et
les étapes assemblées ; les coûts et données clients sont exclus. Ce schéma
informatif n'est pas un passeport numérique réglementaire ni une preuve de
conformité.

**Confection** propose des gammes imprimables pour les t-shirts en jersey, les
combinaisons, barboteuses, shorts de nuit et jupes portefeuille générés. Les
guides illustrent les bords réellement générés, ordonnent les opérations et
contrôlent les coutures reliées. La barre de progression compte les opérations
cochées ; **Accéder à la prochaine opération** place le focus sur la première
encore à faire, sans la cocher à votre place. Le sommaire de l’inspecteur permet
d’accéder directement à n’importe quelle étape. Celui du short calcule une longueur de coupe
d’élastique à partir du tour confortable après assemblage, du chevauchement de
jonction et de l’étirement maximal testé ; vérifiez la longueur et le confort
sur la personne avant de fermer la coulisse.
**Comparer les bords à assembler** affiche leur écart, l’orientation et l’état
des crans sans modifier les raccords enregistrés. **Imprimer les gabarits de
couture à taille réelle** inclut les repères et un carré étalon de 50 × 50 mm ;
imprimez à 100 % et mesurez-le. La fiche de comparaison sur chute conserve,
par tissu, deux réglages d’aiguille, de fil, de point, de tension et de
repassage, la taille choisie et le résultat observé. L’onglet **Fils**, placé à
côté de **Matières**, présente chaque profil sous forme de bobine illustrée à sa
couleur, avec un badge qui le situe par rapport au tissu sélectionné (« Dans la plage »,
« Plus fin », « Plus épais », « Usage spécifique ») et la plage de départ en Tex.
Recherchez un fil parmi 36 profils d’exemple répartis en couture générale,
surjeteuse/recouvreuse, fils décoratifs, extensibles et fils spéciaux. Les
19 types comprennent notamment soie, coton quilting, nylon lié, métallisé,
invisible, canette, bâti, bouton, ciré et conducteur. Des profils illustrent
l’assemblage, la surpiqûre cuivrée ou écrue et le reprisage du jean, ainsi que
la couture de toiles épaisses, de doublures et de vêtements de sport. Filtrez par catégorie ou
type, puis partez d’un exemple ou ajoutez une fiche partagée dans l’atelier avec
le type de fil, son titre en Tex, l’aiguille, le fournisseur, la référence et la
couleur ; le nuancier de 80 bobines, rangé en sept familles de couleurs, remplit le
champ et affiche le code hexadécimal. Enregistrez le profil pour appliquer la
nouvelle couleur au projet. Le guide **Types
de fils** rappelle l’usage de chaque famille. Dans **Confection → Contrôle qualité du fil et de la couture**,
choisissez un profil pour chaque échantillon et appliquez-le pour reprendre le
fil et son aiguille si elle est renseignée. La plage indicative s’appuie sur le
grammage et l’extensibilité du tissu sélectionné. Un changement de réglage ou de taille
remet le résultat de l’échantillon à « Non testé ». Testez le tissu réel et suivez
les notices des fabricants : la fiche ne certifie pas la solidité de la couture.

Le **Tissu sélectionné** est commun à **Matières**, à la coupe et à l’**Essayage 3D**.
Dans le catalogue, **Utiliser ce tissu** enregistre et applique la variante affichée ;
ouvrir une vignette seule ne modifie pas le projet. Le tissu ou la variante en
aperçu et la couleur choisie dans le nuancier des fils s’affichent directement
dans l’**Essayage 3D**, dans la vue **Matière**. **Afficher le tissu sélectionné**
et **Afficher le fil sélectionné** quittent ces aperçus et réaffichent les
choix du projet. Enregistrez le profil de fil pour appliquer la couleur.
Le changer réinitialise les placements de coupe de ce projet et la variante de couleur
affichée. Le **Fil sélectionné** est enregistré dans le projet :
sa couleur apparaît sur les coutures assemblées, les surpiqûres et les
boutonnières en 3D et sert de couleur initiale aux nouveaux blocs de broderie.
Un changement de tissu ou de fil remet l’Essayage 3D sur la vue **Matière**,
qui montre ces couleurs plutôt que la carte de diagnostic. Le fil reste proposé pour les nouveaux essais
sur chute sans modifier les résultats déjà enregistrés.

Celle de la combinaison ordonne les
opérations, vérifie les coutures reliées, leur aisance et leur tolérance, et
conserve les réglages de machine, de point et d’aiguille avec les étapes cochées.
Le guide du T-shirt suppose un jersey extensible ; tester les réglages sur une
chute et ajouter une bande d’encolure séparée si nécessaire. Sa fiche de
prototype compare les mesures de l’échantillon aux POM fiables de la taille
courante, enregistre une tolérance par mesure et les contrôles visuels, puis
imprime un rapport. Définir les tolérances selon la spécification du produit ;
cette fiche ne vaut pas approbation de production.
La **Bibliothèque de finitions selon le tissu** suggère une couture, une aiguille,
un fil et un point à tester selon l'élasticité, la structure et le grammage ;
modifier et enregistrer le choix par tissu, puis le vérifier sur une chute.
La **Confection** présente également un guide interactif réutilisable issu de la
**Gamme de montage** du dossier technique, avec illustrations, liens HTTPS,
ordre des opérations et progression sauvegardée pour tout patron.
Conserver les retouches de toile et notes d'essayage par pièce et itération ;
elles peuvent être ajoutées au pack atelier.

## Broderie et surjeteuse

- **Broderie** : l’atelier occupe toute la largeur. Les outils de dessin restent
  centrés au-dessus du cadre ; le zoom, les repères et la lecture des points
  sont en dessous. Le panneau des blocs, des réglages du cadre, de la photo de
  référence et des exports est à droite sur grand écran, sous le cadre sur
  écran étroit. La **Bibliothèque de points de broderie** et les **Bordures
  décoratives** occupent la colonne de gauche, avec deux listes défilantes.
  Sur écran étroit, elles passent sous l’atelier. La bibliothèque
  montre les points générés par douze préréglages de point avant, de satin et
  de tatami. Choisissez un préréglage avant de
  tracer le prochain bloc ou de poser une étampe. Le préréglage actif est
  indiqué près des commandes du cadre ; la couleur se règle dans la bibliothèque.
  La section **Bordures
  décoratives** présente 22 motifs illustrés en bandes, dont des points droits
  parallèles, des zigzags doubles, des festons et des guirlandes. Réglez la longueur,
  la hauteur et le nombre de répétitions,
  puis cliquez sur un motif pour insérer un tracé en point avant au centre du
  cadre. Le bloc prend la couleur de fil en cours ; il reste modifiable et
  figure dans l’aperçu, le projet et les exports.
  Le **Crayon** affiche une grille à pas réglable en millimètres : cliquez ou
  glissez pour ajouter des cases, ou partez d’une case du bloc actif pour
  l’effacer. Le **Pinceau** couvre plusieurs cases selon son diamètre et sa
  pointe (ronde, carrée, losange). Le curseur du crayon et du pinceau affiche
  les cases réellement couvertes ; le pinceau commence à une case.
  Son opacité règle la densité des points,
  pas la transparence du fil. L’**Étampe** ouvre une fenêtre avec les motifs
  illustrés. Réglez la taille, choisissez un motif, puis placez-le d’un clic
  dans le cadre. Les cases et les étampes
  sont enregistrées avec le projet et converties en points à l’export DST.
  Dans les bordures à plusieurs rangées, chaque rangée est un bloc distinct :
  la machine se déplace entre elles sans piquer une ligne de liaison.
  Tracez dans le cadre en millimètres ou saisissez les coordonnées. Les blocs
  se sélectionnent dans le cadre ou dans la
  liste : déplacez-les par glissement, dupliquez-les ou ajustez leur rotation,
  leur échelle et leurs réglages (point avant, satin ou tatami). Les blocs sur
  grille se déplacent par cases entières. Zoomez, affichez
  la grille et les sauts de fil, puis parcourez la séquence des points avec le
  curseur. La photo de référence est un fond temporaire d’aide au tracé ;
  elle n’est ni numérisée automatiquement ni incluse dans les exports.
- **Sur le vêtement** : choisissez **Poser la broderie sur le vêtement** depuis
  l’éditeur. Dans l’**Essayage 3D**, réglez l’échelle et la rotation, puis cliquez
  à l’intérieur de la pièce voulue. Les points et les couleurs du motif suivent
  le drapé dans la vue **Matière** et s’incluent dans l’export 3D. Le placement
  est enregistré par copie de pièce et suit les modifications du motif.
  Il ne redimensionne pas le fichier machine DST.
- **Vers la machine à broder** : exportez un fichier **Tajima `.dst`** et
  l’ordre des fils en CSV. Le DST contient les mouvements, les points et les
  changements de fil, mais ni les couleurs exactes ni des instructions de
  coupe de fil garanties sur tous les modèles. Sur une machine compatible DST,
  confirmez le cadre, vérifiez l’orientation et la zone de broderie dans
  l’aperçu de la machine, puis testez sur une chute avec le stabilisateur
  prévu. Le motif reste modifiable dans le projet ou via son export JSON.
- **Surjeteuse** : choisissez dans la bibliothèque illustrée un roulotté à 2 ou 3 fils, un surfilage ou un
  flatlock à 3 fils, un assemblage à 4 fils ou un point de sécurité à 5 fils.
  Chaque vignette affiche la longueur et la largeur du point par défaut.
  Réglez la longueur, la largeur, le différentiel et les tensions indépendantes,
  puis renseignez le modèle, le tissu et l’aiguille. Enregistrez la
  configuration dans le projet, partagez-la en JSON, ou exportez le gabarit
  d’essai SVG à imprimer à 100 % (repère de 50 mm). Le schéma est indicatif :
  reportez manuellement les réglages sur une machine compatible. Le JSON et
  le SVG ne pilotent pas la surjeteuse.

## Échanges et automatisation

Dans **Projet → Découpe, projection et échange industriel**, examiner le profil,
l'unité source, la taille, les dimensions, les calques et les avertissements avant
de remplacer le patron. **Abandonner l’import** ne modifie pas le tracé.

| Format | Portée |
| --- | --- |
| SVG | Métadonnées PatternStudio, calques nommés par pièce et taille, lettrage monoline et projection/RA avec grille. L’import générique accepte aussi les formes fermées `path`, `rect`, `circle`, `ellipse` et `polygon` : les contours sont échantillonnés en segments modifiables. Une `viewBox` est requise ; les dimensions physiques (mm, cm, po, pt, pc ou px) déterminent l’échelle. Seuls les contours fermés sont importés ; les tracés ouverts et les modifications visuelles de SVG génériques ne sont pas interprétés. Pour une image externe, utiliser le calque de référence. |
| DXF | Échange ASCII 2D en mm, `BLOCK`/`INSERT`, polylignes et repères. Lecture de `$INSUNITS` en pouces, mm, cm ou m. Courbes discrétisées. Les profils AAMA et ASTM sont des **sous-ensembles configurables non certifiés** ; pas de fichiers `.rul`, de blocs imbriqués, d'arcs par bulge ni de géométrie 3D. |
| HP-GL / PLT | Coordonnées absolues, 40 unités/mm (pas de 0,025 mm). Lecture limitée à `IN`, `PA`, `SP`, `PU`, `PD` et aux commentaires PatternStudio. Désactiver `CO` pour les anciens traceurs, avec perte d'identifiants et de texte au retour. |

Correspondances DXF par défaut : `CUT`/1, `NOTCHES`/4, `FOLD`/6, `GRAINLINE`/7,
`MARKS`/8, `STITCH`/11 et `LABELS`/15. Les plumes PLT 1 à 7 correspondent
respectivement à la coupe, piqûre, droit-fil, crans, repères, lettrage et grille.
Les métadonnées complémentaires DXF/PLT peuvent être supprimées par un logiciel
tiers. Une coupe importée distincte de la piqûre est une enveloppe fixe. Avant
de changer son contour ou ses points de gradation, redéfinir les marges dans
**Patron 2D** ; cette opération remplace l'enveloppe de la pièce.

Les exports du studio comprennent `PatternStudio.svg`, `PatternStudio_Letter.pdf`
et `PatternStudio.dxf`. Le SVG contient le patron, les repères évalués, la taille
déclarée et le filigrane, sans les formules ni la fiche client. Pour les marges
et repères avancés, préférer **Imprimer** et l'export DXF de **Projet**.

### Ligne de commande et API

Après compilation, depuis la racine, avec un projet enregistré et un dossier
de sortie neuf :

```powershell
node .\ui\studio\batch.js .\PatternStudio.patproj .\sortie 'svg,dxf,plt,pdf,csv' all A0
```

Arguments : source, destination, formats séparés par des virgules (`svg`,
`pdf`, `plt`, `dxf`, `aama`, `astm`, `csv`), tailles (`base`, `all` ou
`'S,M,L'`), papier (`A4` par défaut ; `Plot24` ou `Plot36` pour les traceurs),
puis éventuellement `projection`. Les tailles multiples nécessitent une
gradation enregistrée. Un fichier par format et taille, un CSV POM commun ;
un fichier existant n'est pas écrasé. SVG et PDF requièrent Microsoft Edge.
Les anciens profils sont migrés à l'export sans modifier le projet source.

L'API ES module [exportBatch](ui/studio/batch.js) accepte le projet JSON déjà
chargé et renvoie les chemins créés. Omettre `sizes` pour la base :

```js
import {exportBatch} from './ui/studio/batch.js';
const files = await exportBatch(project, 'sortie', {
  sizes: 'all', outputs: ['svg', 'pdf', 'csv'], paper: 'Plot36', projection: true
});
```

## Révisions et services facultatifs

**Révisions** conserve huit instantanés par projet : protection automatique à
la première modification de conception de la session avancée, versions nommées,
comparaison en pointillés roses et sauvegarde avant restauration. Restaurer
préserve les fiches client actuelles, les tissus et le stock, mais invalide le
placement. Les commentaires sont épinglés aux coordonnées locales des pièces 2D.
La frise affiche la version actuelle puis chaque instantané avec sa miniature,
sa date relative et son type (sauvegarde de session ou instantané). Le panneau
de comparaison compte les modifications, les colore (ajout en vert, suppression
en rouge, modification en ambre) et propose **Restaurer la version**. Une
légende explique le tracé actuel, le tracé précédent et les épingles ; chaque
commentaire forme une carte numérotée avec **Résoudre**. Dans **Accès et rôles**,
des cartes résument les droits de chaque rôle et permettent d’en changer.
**Récupérer une pièce d’une version** ajoute une copie décalée de la pièce choisie
dans le modèle actuel, sans restaurer ni remplacer le projet entier.

Les rôles locaux sont des restrictions de travail, **pas une authentification
ni un mécanisme de protection du fichier**. `view` consulte, `comment` ajoute
des remarques, `factory` gère aussi tâches, stock, placement et sorties autorisées,
`edit` permet la conception. Une base restreinte interdit les exports. Un projet
géré sans adaptateur d'équipe reste en lecture seule.

Les services externes ne sont pas fournis. Intégrer un adaptateur de confiance
au module local avant la réception du projet avec
[registerProvider](ui/studio/providers.js) `(capability, handler)`. La fonction
retournée désenregistre l'adaptateur. Les contrats sont les suivants :

| Capacité | Entrée → résultat |
| --- | --- |
| `permissions` | `{projectId}` → rôle synchrone ; l'identité et l'autorisation distante relèvent du fournisseur. |
| `mannequin` | Profil sans `client` → objet Three.js en mm, synchrone. |
| `cloth` | `{model, pieces, seams, fabric, settings}` sans fiche client → `{group, source, contacts, restrictive, peak}` synchrone. Documenter le domaine de validité du solveur. |
| `sketchToPattern` | `{svg}` → patron avec pièces exploitables en mm. |
| `texture`, `embroidery`, `render` | `{svg}` → image WebP intégrée pour le moodboard. |
| `industrialImport`, `industrialExport` | `{source, profile, map}` → données de prévisualisation ; `{profile, map, metadata, pieces, markings}` → texte DXF. Profils AAMA/ASTM seulement. |
| `sync` | `{projectId, revision, svg, comments}` → `{revision}` ; ne synchronise pas le fichier client. |
| `publish` | `{projectId, title, svg, kind, sizes}` → `{listing}` ; `kind` vaut `graded` ou `made-to-measure`. |

L'application fonctionne localement sans service d'IA, hébergement, boutique,
fournisseur d'identité ni solveur externe. Vérifier les données transmises,
les consentements et les licences avant d'activer un adaptateur.
L’[accueil du projet](README.md#intelligence-artificielle) distingue l’assistance
de GitHub Copilot au développement des fonctions réellement présentes dans l’application.

## Confidentialité et licences

Aucune licence n'a été choisie pour le code source de PatternStudio. Le rendre
public ne donne pas le droit de le réutiliser ou de le redistribuer ; choisir
et ajouter une licence avant de présenter le dépôt comme open source.

**Projet → Confidentialité et licences** donne accès à l'[avis de confidentialité](ui/studio/Privacy.language-fr-FR.txt)
et aux notices embarquées. Les fichiers `.patproj` peuvent contenir les clients,
photos, projets inactifs et anciennes révisions. Garder les données réelles hors
du dépôt, même avec les exclusions de [Git](.gitignore). La garde-robe fournie
est un exemple généré, sans données client.

## Vérification

Après avoir construit la configuration voulue, depuis la racine, avec Edge et
PowerShell 7.4 ou ultérieur pour les tests d'intégration :

```powershell
$config = 'Debug'  # répéter avec Release
Push-Location .\ui\studio
npm run test:fast
npm test
npm run test:browser
Pop-Location
.\ui\studio\tests\native.ps1 -Configuration $config
```

`npm run test:fast` ignore le long scénario d’intégration de la garde-robe
saisonnière pour accélérer les vérifications locales ; `npm test` conserve la
suite métier complète.

Les tests métier couvrent unités, provenance, géométrie, formules, gradation,
coutures, coupe, stock, versions, 3D et échanges. Les scénarios Edge vérifient
l'interface, les PDF, les conversions et le véritable export en lot. Le script
natif utilise une instance isolée et un profil WebView2 temporaire pour vérifier
l'annulation, l'enregistrement direct ou sous un autre nom, la protection contre
les modifications externes et l'ouverture d'anciens fichiers. Dans VS Code,
les tâches **PatternStudio: test JavaScript core**, **PatternStudio: test workspace in Edge**
et **PatternStudio: build WinUI app** lancent les vérifications et la compilation locales.
Exécuter les compilations séparément : elles partagent le répertoire de
construction web.

**Avant fabrication** : vérifier les unités, marges, droit-fil, coutures, sens,
tailles et quantités sur un échantillon, contrôler physiquement l'impression et
réaliser une toile. Les blocs de départ, le placement et l'essayage local ne
constituent ni une validation de production ni une garantie d'ajustement.
