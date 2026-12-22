# PatternStudio

**Du patron à l’atelier : concevez, essayez et préparez vos vêtements dans une application Windows.**

[Site en anglais et captures d’écran](https://maxdrlove.github.io/PatternStudio/) · [Guide en français](README.fr.md) · [Intelligence artificielle](#intelligence-artificielle)

PatternStudio réunit le patronage, l’essayage et la préparation de la production. Les patrons, matières, notes et stocks sont sauvegardés dans un fichier `.patproj`. L’application fonctionne localement, sans compte ni serveur requis.

| Espace | Ce que vous pouvez faire |
| --- | --- |
| **Patronage** | Tracer un patron 2D, vérifier les coutures et les cotes, graduer les pièces, imprimer à l’échelle et exporter en SVG, DXF ou HP-GL. |
| **Matières et essayage** | Choisir le tissu et le fil, préparer des variantes compatibles, comparer l’ajustement sur un mannequin 3D et visualiser la broderie sur un vêtement. |
| **Broderie et surjeteuse** | Dessiner sur grille, utiliser des étampes et des bordures, puis exporter la broderie au format Tajima DST. La surjeteuse produit des fiches de réglage et des gabarits d’essai, pas un programme machine. |
| **Atelier** | Préparer la coupe, suivre les stocks et les prototypes, puis produire un dossier technique. |

## Démarrage rapide

1. **Si un ZIP Windows x64 est disponible dans les Releases GitHub**, extrayez-le en entier et lancez `PatternStudio.exe`. Gardez le dossier `studio` et les DLL à côté de l’exécutable. Voir les [prérequis du ZIP](tools/Getting-Started.txt).
2. Dans **Language**, choisissez **Français**. L’anglais, l’espagnol et l’allemand sont aussi disponibles.
3. Dans le **Tableau de bord**, ouvrez **Exemples de saison → Ouvrir une copie** pour travailler sur un exemple sans écraser votre projet.

### Compiler depuis les sources

Installez Visual Studio 2026 avec **Développement Desktop en C++** (MSVC v145), le SDK Windows 10.0.26100.0, Windows App Runtime 1.7 x64, WebView2 Runtime et Node.js avec npm (22.12 ou plus récent recommandé). Ouvrez [PatternStudio.slnx](PatternStudio.slnx) et lancez **Release | x64**, ou utilisez PowerShell depuis la racine :

```powershell
.\tools\MSBuild.ps1 .\PatternStudio.slnx /restore /p:Configuration=Release /p:Platform=x64
& .\build\ui\Release\PatternStudio.exe
```

Le [guide détaillé](README.fr.md) couvre aussi le ZIP portable, les tests et les flux de travail de l’atelier.

## Intelligence artificielle

GitHub Copilot a aidé au développement et à la documentation. Cela ne signifie pas que PatternStudio envoie les projets à une IA : **aucun service d’IA externe n’est activé dans la version fournie**. Des adaptateurs facultatifs peuvent être ajoutés séparément ; leurs traitements et leurs règles de confidentialité dépendent du fournisseur. Voir l’[avis de confidentialité](ui/studio/Privacy.language-fr-FR.txt).

## Publier la page d’accueil GitHub

La page [GitHub Pages](docs/index.html) est dans `docs`. Dans le dépôt GitHub choisi, ouvrez **Settings → Pages**, sélectionnez **Deploy from a branch**, puis choisissez la branche de publication et le dossier **`/docs`**. GitHub indique l’adresse du site une fois le déploiement terminé. La publication du site ne nécessite pas de rendre publics les projets `.patproj` ni les données clients.

**Licence :** aucune licence de réutilisation n’a été déclarée pour le code de PatternStudio. Un dépôt consultable publiquement n’est pas pour autant open source ; les dépendances conservent leurs propres licences.
