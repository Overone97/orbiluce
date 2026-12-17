# Orbiluce

> Rallume le ciel, une orbite à la fois.

Orbiluce est un jeu d'arcade à une touche, sur navigateur et mobile (PWA). Le joueur incarne **Luce**, une petite étincelle en orbite autour d'une étoile. Un appui la lance tout droit, et elle doit attraper l'étoile éteinte suivante pour la rallumer. En montant, il trace sa propre constellation.

Version 0.2 · prototype jouable produit en une session de 3 heures.

## Jouer

Version en ligne : https://overone97.github.io/orbiluce/ (installable sur l'écran d'accueil, jouable hors-ligne).

Le dossier `docs/` contient le build publié par GitHub Pages. Après une modification : `npm run build && rm -rf docs/* && cp -r dist/. docs/ && touch docs/.nojekyll`.

## Lancer le jeu en local

```bash
npm run build      # génère dist/ (index.html autonome + PWA)
npm start          # sert dist/ sur http://localhost:8080
```

Aucune dépendance à installer pour jouer : `dist/index.html` est un fichier autonome. Les seuls appels réseau sont la police Fredoka (Google Fonts, avec repli système hors-ligne).

Outils de test (Playwright + Chrome) :

```bash
npm run icons      # régénère les icônes PWA
npm run smoke      # parcours desktop + iPhone 13 + Pixel 7 émulés, erreurs console
npm run visual     # captures de toutes les zones et écrans, sauvegarde, clavier
npm run pwa        # service worker + rechargement hors-ligne
npm run balance    # 3 profils de bots × 40 parties simulées (Infini)
node tools/advsim.mjs   # taux de réussite de chaque niveau d'Aventure
node tools/v2shots.mjs  # captures des écrans v0.2
```

## Règles

- **Appui** (toucher, clic, Espace ou ↑) : Luce quitte son orbite par la tangente.
- Entrer dans le **cercle pointillé** d'une étoile éteinte la rallume (+10 × combo) et met Luce en orbite.
- **Parfait** : arriver en visant le cœur (le petit cercle intérieur). Le combo monte jusqu'à ×12. Un tir imparfait le remet à ×1.
- Une étoile **s'épuise** pendant que Luce tourne autour (jauge circulaire). À zéro, elle s'éteint et éjecte Luce au hasard.
- On perd en sortant du ciel (côtés ou bas de l'écran) ou en touchant un **trou noir**.
- La **poussière d'étoile** (losanges) se ramasse en chemin. C'est la monnaie de l'Atelier.

### Zones (le décor et les règles évoluent avec l'altitude)

| Zone | À partir de | Nouveautés |
|---|---|---|
| Crépuscule | étoile 0 | étoiles fixes, grands cercles (apprentissage) |
| Nébuleuse | 18 | étoiles mobiles, petites étoiles ×2 |
| Aurore | 40 | cercles pulsants, premiers trous noirs |
| Abysse | 68 | trous noirs fréquents |
| Cœur stellaire | 100 | tout mélangé, vitesse maximale |

Les étoiles d'or (toutes les 11 étoiles) valent ×3 et +10 poussières.

## Modes de jeu (v0.2)

- **Aventure** : 4 mondes (Crépuscule, Nébuleuse, Aurore, Abysse) de 8 niveaux, chacun avec son atmosphère (étoiles filantes, scintillements, voiles d'aurore, cendres). Le but est d'atteindre l'Étoile mère. Une étoile pour le niveau réussi, deux avec 50 % de Parfaits, trois avec 80 %. Les obstacles se durcissent : étoiles mobiles, éclats (rochers qui traversent le ciel), trous noirs.
- **Infini** : la montée sans fin à travers les 5 zones, avec un record personnel.
- **Défi du jour** : le même ciel pour tous, avec des paliers Bronze (150), Argent (400), Or (900) et Diamant (1800). Chaque palier est récompensé une fois par jour, et le Diamant débloque l'apparence Couronne. Le classement est partagé entre les joueurs du lien claude.ai (pseudo + meilleur score du jour), avec un repli local ailleurs.
- **Profil** : pseudo modifiable, niveau de compte (XP gagnée à chaque partie), titres (Étincelle → Supernova), récompenses à chaque niveau et apparences aux niveaux 3 et 6.

## Méta-progression

- **Missions** : 3 actives, à paliers croissants (étoiles, Parfaits d'affilée, score, zone, poussière, étoiles d'or, parties).
- **Atelier** : 12 apparences de Luce (achat, niveau de compte, palier Diamant, fin de l'Aventure) et 3 améliorations plafonnées (Aimant, Souffle, Second éclat).
- **Constellation du jour** : graine = date locale, donc le même ciel pour tout le monde ce jour-là. Meilleur score du jour et bouton « Copier mon score » pour le partage.
- **Sauvegarde** : `localStorage` (clé `orbiluce.save.v1`), versionnée, tolérante aux pannes. Aucune donnée ne quitte l'appareil.

## Architecture

```
src/
  index.html        structure des écrans (HUD, titre, fin, pause, atelier, missions, réglages)
  style.css         direction artistique de l'interface
  js/01-core.js     constantes, maths, RNG déterministe (mulberry32)
  js/02-data.js     zones, apparences, améliorations, sauvegarde
  js/03-audio.js    sons et musique générative en WebAudio (aucun fichier audio)
  js/04-world.js    génération procédurale du ciel (étoiles, poussière, trous noirs)
  js/05-fx.js       particules, ondes de choc, textes flottants
  js/06-render.js   rendu Canvas 2D (parallaxe, halos, constellation, Luce)
  js/07-game.js     simulation : orbite, envol, capture, combo, mort, fin de partie
  js/08-meta.js     missions et atelier
  js/09-ui.js       interface DOM
  js/10-main.js     entrées, boucle (pas fixe ≤ 1/120 s), service worker
public/             manifeste PWA, service worker, icônes
tools/              build + tests automatisés
dist/               build livrable (généré)
```

Choix techniques : Canvas 2D + JavaScript sans moteur ni dépendance d'exécution. Le jeu fait environ 73 Ko et se charge instantanément, ce qui compte sur mobile et pour les portails web (Poki, CrazyGames). La simulation est séparée du rendu et le monde est déterministe, ce qui permet les défis quotidiens, les tests par bots et plus tard des classements. Pour publier sur les stores, le même build peut être emballé avec Capacitor (Android/iOS) sans réécriture.

## Ressources et licences

Aucun asset externe. Tous les visuels sont dessinés par le code (Canvas), toute la musique et tous les sons sont synthétisés (WebAudio), les icônes sont générées par `tools/icons.mjs`. Seule ressource tierce : la police **Fredoka** (SIL Open Font License 1.1), chargée depuis Google Fonts.

## En ligne (v0.4)

Comptes invités (Supabase, connexion anonyme), code de récupération, sauvegarde cloud,
classement mondial du Défi du jour, duels en différé contre un fantôme, Constellations
(guildes) avec événement hebdomadaire et chat en direct. Google en option.

- Le jeu en ligne s'active seulement si `docs/online-config.json` existe :
  `{"url":"https://<projet>.supabase.co","key":"<clé anon/publishable>","google":false}`.
  Sans ce fichier, tout reste local comme avant.
- Schéma et règles d'accès (RLS) : `supabase/schema.sql`, à exécuter une fois dans le SQL Editor.
- Le joueur choisit « Jouer en ligne » ou « Rester hors ligne ». Politique : `confidentialite.html`.
- Test sans serveur : `node tools/online-mock.mjs` (faux Supabase en mémoire, deux joueurs).
- supabase-js 2.119.2 (MIT) est embarqué dans `public/vendor/`.

## Histoire (v0.5)

Le ciel chantait autrefois : mille étoiles, le Chœur. Puis vint la Nuit sans chant. Aïa, la dernière
Étoile mère, envoie sa dernière étincelle, Luce, rallumer ses sœurs. Prologue, 4 chapitres (un par monde),
épilogue, et 32 souvenirs d'étoiles à retrouver dans l'Aventure, à relire dans le Journal de Luce.
Textes : `src/js/025-lore.js`. Test : `node tools/lore.mjs`.
