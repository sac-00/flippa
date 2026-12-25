# FLIPPA // Deep Space

Jeu de flipper jouable dans le navigateur, sur PC et mobile (iPhone / iPad).
Style : **low-poly spatial 2.5D premium** inspiré StarCraft / N64 / PS1 — projection perspective avec hauteur (murs extrudés, bumpers cylindriques, tablier de cabinet), **éclairage type PBR** (lumière clé chaude + fill bleu, spéculaire, Fresnel/rim, matériaux acier/plastique/chrome/caoutchouc), **ombres douces directionnelles** (penumbra en couches, offset proportionnel à la hauteur) et **occlusion ambiante** aux pieds des murs. Facettes plates, palette acier/ambre/teal, rendu basse résolution pixelisé, planète à anneaux et station orbitale en fond. Zéro néon, zéro synthwave, esprit jeu console rétro.

## Seeds / layouts procéduraux

La répartition des éléments (bumpers, posts, spinner, hauteur des cibles) est **générée par seed** à chaque partie :
- Nouvelle seed aléatoire à chaque partie, affichée sur le tablier et les écrans titre/game over
- Pour rejouer un layout précis : ajouter `?seed=12345` dans l'URL (force la seed pour toutes les parties)
- Contraintes garanties par le générateur : 5 à 7 bumpers, gaps ≥ 20 px entre éléments (bille = 18 px), dégagement du spinner, des cibles, des slings et de la lane — validé sur 200 seeds par les tests
- Murs, flippers, slingshots et tirette restent structurels (identiques sur tous les layouts)

## Jouer

Le jeu est déployé sur GitHub Pages : **https://sac-00.github.io/flippa/**

Ou en local : servir le dossier racine en statique (par exemple `python3 -m http.server`) puis ouvrir `index.html`. Aucune dépendance, aucun build.

## Règles

- 1 plateau, 5 billes en réserve. Faire le meilleur score possible.
- Le jeu devient plus difficile au fil du score et du temps (gravité, bumpers, vitesse) : 10 niveaux.
- Tous les 20 000 points (puis à chaque palier croissant) : **MULTIBILL** — les billes **en jeu** doublent (1 → 2 → 4, max x6). La réserve n'est jamais multipliée. À max, bonus de 5000 x niveau.
- Pendant un multibill, une bille drainée n'épuise pas la réserve : seule la dernière bille compte. Une bille qui retombe dans la lane est relancée automatiquement.
- Banques de cibles **O-R-B** (gauche) et **T-E-R** (droite) : les compléter déclenche un **JACKPOT** (5000 x niveau) et des animations.
- **5 à 7 bumpers** selon la seed (réacteurs orbitaux low-poly), slingshots, spinner : points et effets à chaque impact.
- Bille sauvegardée pendant 8 secondes après chaque lancement.
- Record sauvegardé localement (localStorage).

## Contrôles

| Action | PC | Mobile |
|---|---|---|
| Patin gauche | `←`, `A`, `Q`, `Z` | bouton ◀ |
| Patin droit | `→`, `L`, `M` | bouton ▶ |
| Tirette (analogique) | `Espace` (maintenir puis relâcher) | glisser vers le bas sur la tirette puis relâcher |
| Pause | `P` ou `Entrée` | bouton ❚❚ |
| Son | `S` | bouton ♪ |

La tirette est analogique : plus on la tire longtemps/fort, plus le lancement est puissant. Un lancement trop faible fait retomber la bille sur la tirette.

## Développement

```
node tools/sim-test.mjs       # tests headless : physique, flippers, tirette, gate, soak 180 s, 40 seeds validées
node tools/render-table.mjs 7 # aperçu top-down du layout seed 7 -> tools/table-preview.png
node tools/render-25d.mjs 42  # aperçu 2.5D du layout seed 42 -> tools/table-25d-preview.png
```

Structure :

- `js/table.js` — géométrie du plateau + générateur procédural par seed (murs structurels, bumpers/posts/spinner/cibles générés avec contraintes)
- `js/physics.js` — physique 2D custom (bille, segments, capsules de flippers, impulsions)
- `js/audio.js` — musique chiptune et SFX (WebAudio, synthesisée, aucun asset)
- `js/game.js` — boucle de jeu, multibill, rendu canvas 2.5D low-poly (projection perspective `proj()`, extrusions, ombres, dithering, basse résolution), entrées tactiles/clavier, scoring
- `tools/` — tests et preview de géométrie (Node, sans dépendances)
