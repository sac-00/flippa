# FLIPPA // Deep Space

> **[▶ JOUER MAINTENANT](https://sac-00.github.io/flippa/)** — directement dans le navigateur, sur PC et mobile (iPhone / iPad).

Jeu de flipper jouable dans le navigateur, sur PC et mobile (iPhone / iPad).
Rendu : **vraie 3D temps réel avec Three.js (WebGL)** — meshes PBR (`MeshStandardMaterial`), shadow maps PCF soft, tone mapping ACES, environment map procédurale pour les reflets chrome de la bille, caméra perspective façon flipper vidéo (Zen Pinball / Pinball FX). Palette acier/ambre/teal, zéro néon, zéro effet "jeu flash".

Fond spatial : **planètes en rotation très lente** (géante gazeuse à anneaux, planète océan, lune cratérisée — textures procédurales), champ de 2400 étoiles, nébuleuses et soleil lointain en sprites additifs subtils.

## Seeds / layouts procéduraux

La répartition des éléments (bumpers, posts, spinners, hauteur des cibles, côté de la banque drop, position du saucer) est **générée par seed** à chaque partie. Les bumpers suivent **6 archétypes de vrais flippers** (choisis par seed, avec léger jitter validé par les contraintes) : **triangle classique** (3), **triangle + ailes** (5), **losange** (4), **rangée 3 + 2** (5), **double triangle** (6), **arc** (5) — symétriques autour de l'axe central comme sur une vraie table :
- Nouvelle seed aléatoire à chaque partie, affichée sur le tablier et les écrans titre/game over
- Pour rejouer un layout précis : ajouter `?seed=12345` dans l'URL (force la seed pour toutes les parties)
- Contraintes garanties par le générateur : gaps ≥ 20 px entre éléments (bille = 18 px), dégagement du spinner, des cibles, des slings et de la lane — validé sur 200 seeds par les tests
- Murs, flippers, slingshots et tirette restent structurels (identiques sur tous les layouts)

## Jouer

Le jeu est déployé sur GitHub Pages : **[https://sac-00.github.io/flippa/](https://sac-00.github.io/flippa/)**

Ou en local : servir le dossier racine en statique (par exemple `python3 -m http.server`) puis ouvrir `index.html`. Aucune dépendance, aucun build.

## Règles

- 1 plateau, 5 billes en réserve. Faire le meilleur score possible.
- Géométrie des patins calibrée comme un vrai flipper : drain central entre les pointes (~1,6× le diamètre de bille), guides d'inlane raccourcis pour éviter tout pincement.
- Le jeu devient plus difficile au fil du score et du temps (gravité, bumpers, vitesse) : 10 niveaux.
- Tous les 20 000 points (puis à chaque palier croissant) : **MULTIBILL** — les billes **en jeu** doublent (1 → 2 → 4, max x6). La réserve n'est jamais multipliée. À max, bonus de 5000 x niveau.
- Pendant un multibill, une bille drainée n'épuise pas la réserve : seule la dernière bille compte. Une bille qui retombe dans la lane est relancée automatiquement.
- Banques de cibles **O-R-B** (gauche) et **T-E-R** (droite) : les compléter rapporte 5000 x niveau et gonfle le jackpot progressif.
- Banque de cibles **drop T-O-P** (côté tiré par seed) : chaque cible abaissée rapporte 750 x niveau ; toutes abaisser rapporte 3000 x niveau et gonfle le jackpot. La banque se relevance toute seule 3 s après.
- **Saucer** (trou capture, position tirée par seed) : la bille y est capturée 1,4 s puis éjectée. Il **ramasse le JACKPOT progressif** affiché dans le HUD : il grossit à chaque bumper (+250), cible allumée (+1000), banque complétée (+2500), cible drop (+500), puis repart à 5000 après collecte.
- **2 spinners traversants** (haut du plateau + entrée de lane droite) : la bille les traverse en les ralentissant légèrement, ils tournent et rapportent des points.
- **3 à 6 bumpers** selon la seed, disposés en patterns de vrai flipper (triangle, losange, rangées…), slingshots : points et effets à chaque impact.
- Bille sauvegardée pendant 8 secondes après chaque lancement.
- **Effets HUD** : score à rouleau animé avec halo pendant le comptage, bump du record, secousse rouge à la perte d'une bille, alerte pulsée à 2 billes ou moins, flash au montage de niveau, jackpot qui pulse d'autant plus vite qu'il est élevé (et flash à la collecte), barre de bonus animée qui s'illumine à 80 % et flashe au multibill, indicateur multibill pulsé.
- La lane de lancement est protégée par un **gate anti-retour** sur toute sa largeur : une bille en jeu ne peut plus y retomber. La puissance de lancement **s'adapte à la gravité du niveau** (un lancement à mi-charge dégage toujours la lane, même au niveau 10). En multibill, une bille qui retombe sur la tirette est relancée automatiquement à pleine puissance ; après 3 tentatives elle est replacée dans le jeu.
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
node tools/scene-test.mjs     # tests de construction de la scène 3D (meshes, refs, espace, planètes)
node tools/hud-test.mjs       # tests des effets HUD (roll-up score, bumps, alertes, jackpot)
node tools/render-table.mjs 7 # aperçu top-down du layout seed 7 -> tools/table-preview.png
node tools/render-25d.mjs 42  # aperçu 2.5D du layout seed 42 -> tools/table-25d-preview.png
```

Structure :

- `js/table.js` — géométrie du plateau + générateur procédural par seed (murs structurels, bumpers/posts/spinner/cibles générés avec contraintes)
- `js/physics.js` — physique 2D custom (bille, segments, capsules de flippers, impulsions)
- `js/audio.js` — musique chiptune et SFX (WebAudio, synthesisée, aucun asset)
- `js/render3d.js` — scène Three.js : table en meshes PBR, lumières + shadow maps, env map, espace avec planètes en rotation lente, synchro physique → meshes, projection monde → écran
- `js/game.js` — boucle de jeu, multibill, entrées tactiles/clavier, scoring, overlay 2D (particules, popups, banners projetés via la caméra 3D)
- `js/vendor/three.module.js` — Three.js r160 vendorisé (MIT, licence incluse)
- `tools/` — tests et previews (Node, sans dépendances)
