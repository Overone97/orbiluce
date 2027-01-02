# Textes et salons du Discord de Bamboo Brigade. {nom} devient un lien vers le salon.
JEU = "https://overone97.github.io/panda-boum/"

# clé, nom, type (texte, annonce, forum, vocal), accès (lecture, libre, prive), sujet
CATEGORIES = [
    ("📌 BIENVENUE", [
        ("bienvenue", "👋・bienvenue", "texte", "lecture", "Commence ici."),
        ("reglement", "📜・règlement", "texte", "lecture", "Les règles du serveur, courtes et simples."),
        ("annonces", "📣・annonces", "annonce", "lecture", "Les mises à jour et les nouvelles du jeu."),
        ("tester", "🎮・comment-tester", "texte", "lecture", "Installer le jeu et bien le tester, pas à pas."),
    ]),
    ("🐼 LA BRIGADE", [
        ("discussion", "💬・discussion", "texte", "libre", "On parle du jeu et de tout le reste."),
        ("presentation", "🙋・présente-toi", "texte", "libre", "Ton pseudo dans le jeu et ton téléphone."),
        ("captures", "📸・captures", "texte", "libre", "Tes plus belles images et vidéos du jeu."),
        ("amis", "🤝・amis-et-guildes", "texte", "libre", "Trouve des amis et une guilde pour jouer ensemble."),
    ]),
    ("🔧 LE LABO", [
        ("bugs", "🐞・bugs", "forum", "libre", "Un bug = une publication. Cherche d'abord s'il est déjà signalé. Écris : ce que tu faisais, ce qui s'est passé, ton téléphone, et une capture si possible."),
        ("idees", "💡・idées", "forum", "libre", "Une idée = une publication. Explique ce que tu changerais et pourquoi. Mets un 👍 sur les idées que tu aimes."),
        ("avis", "⭐・avis-du-jour", "texte", "libre", "Ton ressenti après avoir joué, même en une phrase."),
        ("aide", "❓・aide", "texte", "libre", "Tu es bloqué ? Pose ta question ici."),
    ]),
    ("🔊 VOCAL", [
        ("vocal", "🔊 La bambouseraie", "vocal", "libre", None),
    ]),
    ("🔒 ÉQUIPE", [
        ("equipe", "🔒・équipe", "texte", "prive", "Réservé au créateur et aux modérateurs."),
    ]),
]

ETIQUETTES = {
    "bugs": [("iPhone", "📱"), ("Android", "🤖"), ("PC", "💻"), ("Bloquant", "🚨"), ("Affichage", "🎨"), ("Corrigé", "✅")],
    "idees": [("Combat", "⚔️"), ("Armes", "🎋"), ("Skins", "🎩"), ("Équilibre", "⚖️"), ("Confort", "🛋️"), ("Acceptée", "✅")],
}

MESSAGES = {
"bienvenue": """# 🐼 Bienvenue dans la Bamboo Brigade !

Merci d'être là ! Voici *Bamboo Brigade : Idle Panda*, un jeu où une bande de pandas gourmands dévore des bambous géants, fusionne des armes de plus en plus folles et affronte des boss.

Le jeu n'est pas encore sorti officiellement. Ton avis aide à décider de ce qu'il va devenir.

**Pour commencer, dans l'ordre :**
1️⃣ Lis le {reglement}, c'est rapide.
2️⃣ Installe le jeu avec {tester}.
3️⃣ Dis bonjour dans {presentation}, avec ton pseudo dans le jeu.
4️⃣ Joue, puis raconte-nous dans {avis}.

📚 **Pour aller plus loin :** {g_debuter}, {g_armes} et {g_modes}.
🏰 **Nouveau, le Duel de châteaux :** affronte les autres joueurs. Tout est dans {g_duel}.
🏆 **La Saison du Phénix est en cours :** tout est expliqué dans {g_saison}.
🎬 **Nos vidéos** sont dans {videos}.

🎁 **Pour te remercier :** les joueurs qui ont le rôle 🐼 **Testeur alpha** reçoivent le **Pass Premium à vie** à la sortie du jeu.

▶️ **Jouer :** """ + JEU,

"reglement": """# 📜 Règlement

En restant sur le serveur, tu acceptes ces règles.

**1. Respecte tout le monde.** Pas d'insultes, de harcèlement ni de menaces.
**2. Aucune haine.** Ni sur l'origine, la religion, le genre, l'orientation ou un handicap.
**3. Rien de choquant.** Pas de contenu sexuel, violent ou illégal.
**4. Protège ta vie privée et celle des autres.** Pas d'adresse, de numéro ni de photo de quelqu'un sans son accord. Personne de l'équipe ne te demandera jamais ton mot de passe.
**5. Pas de pub ni de spam.** Pas de liens vers d'autres serveurs, ni d'arnaques, ni de vente de comptes.
**6. Critique le jeu, pas les gens.** Dire « ce niveau est nul, voilà pourquoi » nous aide beaucoup.
**7. Une faille ou une triche ?** Signale-la dans {bugs} au lieu d'en profiter.
**8. Chaque chose à sa place.** Les bugs dans {bugs}, les idées dans {idees}, le reste dans {discussion}.
**9. Âge minimum : 13 ans,** ou plus si Discord le demande dans ton pays.

**Si une règle n'est pas respectée :** un avertissement, puis une exclusion temporaire, puis un bannissement. Un cas grave peut mener directement au bannissement.

Un souci avec quelqu'un ? Écris en privé à un membre de l'équipe.
Les [règles de Discord](https://discord.com/guidelines) s'appliquent aussi.""",

"annonces": """# 📣 C'est ici que tout s'annonce

Chaque mise à jour importante du jeu est présentée dans ce salon. La plus récente est tout en bas.

🔔 Pour ne rien rater, touche le nom du salon, puis **Notifications**, et choisis **Tous les messages**.""",

"tester": """# 🎮 Comment tester le jeu

**1. Ouvre le jeu :** """ + JEU + """

**2. Installe-le comme une appli**
📱 **iPhone :** ouvre le lien dans **Safari**, touche **Partager**, puis **Sur l'écran d'accueil**.
🤖 **Android :** ouvre le lien dans **Chrome**, touche le menu **⋮**, puis **Ajouter à l'écran d'accueil**.
💻 **PC :** joue directement dans ton navigateur.

**3. Connecte-toi, c'est important**
Ouvre le jeu depuis sa nouvelle icône, va dans **Réglages** et connecte-toi avec **Google** ou **Discord**. Ta partie est alors sauvegardée en ligne, et si tu es Testeur alpha, on pourra te reconnaître à la sortie pour ton Pass Premium.

**4. Joue normalement**
Quelques minutes, plusieurs fois par jour, c'est parfait.

**Ce qui nous intéresse le plus :**
• Un moment où tu n'as pas compris quoi faire
• Un moment où tu t'es ennuyé, ou au contraire amusé
• Un passage trop facile ou trop dur
• Un bug, un ralentissement, un texte coupé, un téléphone qui chauffe

👉 Les bugs vont dans {bugs}, les idées dans {idees}, et ton ressenti dans {avis}.""",

"discussion": """# 💬 Salut la Brigade !

Ici, on parle librement du jeu et de tout le reste.
Pour un bug, va plutôt dans {bugs}. Pour une idée, dans {idees}. Comme ça, rien ne se perd.""",

"presentation": """# 🙋 Présente-toi !

Copie ce modèle et remplis-le :
```
Pseudo dans le jeu :
Mon téléphone (ou PC) :
Mes jeux préférés :
Mon panda préféré :
```
Si tu es Testeur alpha, ton pseudo dans le jeu nous sert à te reconnaître à la sortie. **N'écris ni ton nom complet ni ton adresse e-mail.**""",

"captures": """# 📸 Montre ton jeu !

Une fusion de folie, un boss battu, un panda bien habillé ? Partage tes images et tes vidéos ici.
Un affichage bizarre ? Mets-le plutôt dans {bugs}.""",

"amis": """# 🤝 Amis et guildes

Un ami peut te prêter son panda leader et jouer un duel avec toi. Partage ton **pseudo du jeu** ou ton **code ami** ici pour en trouver.

**Pour ajouter un ami :** ouvre **Menu**, puis **Amis**, et touche **Ajouter un ami**.
• **Avec son pseudo,** écrit en entier : il reçoit une demande, et vous êtes amis dès qu'il l'accepte. Il doit avoir choisi un pseudo.
• **Avec son code :** vous êtes amis tout de suite.

Tu peux aussi toucher un joueur du classement dans le jeu (la **coupe** en haut à gauche, ou **Menu**, puis **Amis**) : son profil s'ouvre, avec le bouton **Ajouter en ami**. Tu peux avoir 50 amis.
Quand un ami ou ta guilde t'écrit, une **bulle** apparaît à droite de l'écran de jeu. Touche-la pour ouvrir la conversation.
Tu as créé une guilde, ou tu en cherches une ? Dis-le ici aussi.""",

"avis": """# ⭐ Ton avis du jour

Après avoir joué, réponds en quelques mots :
```
Mon étape :
J'ai aimé :
J'ai moins aimé :
Note sur 10 :
```
Sois franc, même si c'est négatif. C'est ce qui nous aide le plus.""",

"aide": """# ❓ Besoin d'aide ?

Pose ta question ici, il n'y a pas de question bête.
Dis-nous ton téléphone et ajoute une capture si tu peux.
Pour installer le jeu, regarde d'abord {tester}.""",
}

FORUMS = {
"bugs": ("📌 Comment signaler un bug", """Copie ce modèle dans une nouvelle publication :
```
Ce que je faisais :
Ce qui s'est passé :
Ce qui aurait dû se passer :
Mon téléphone (ou PC) :
Ça arrive : une fois / souvent / toujours
```
Ajoute une capture ou une vidéo si tu peux, et choisis une étiquette. Un bug déjà signalé ? Réponds dans sa publication : « moi aussi » nous aide."""),
"idees": ("📌 Comment proposer une idée", """Copie ce modèle dans une nouvelle publication :
```
Mon idée :
Ce que ça améliore :
```
Une seule idée par publication. Mets un 👍 sur celles que tu aimes : les plus aimées sont regardées en premier. On lit tout, mais on ne pourra pas tout faire."""),
}

EQUIPE = """# 🔒 Salon de l'équipe

Seuls toi et les modérateurs voyez ce salon.

**🔗 Lien d'invitation pour tes testeurs :**
{invitation}

Il n'expire pas et donne le rôle 🐼 Testeur alpha, celui du Pass Premium promis. Envoie-le seulement à tes testeurs.

**🎮 Lien public, celui du bouton dans le jeu :**
{public}

Il fait entrer tout le monde, sans ce rôle. Pour arrêter un lien : **Paramètres du serveur**, puis **Invitations**.

**Nommer un modérateur :** touche son nom, puis **Rôles**, puis 🛡️ Modérateur."""

# ── Guides, nouvelles et vidéos ──  Chaque salon est une suite de messages : (texte, image du dossier img ou None)
import json as _j, pathlib as _p
_N = _j.loads((_p.Path(__file__).with_name("nouvelles.json")).read_text())

CATEGORIES.insert(1, ("📚 LES GUIDES", [
    ("g_debuter", "🚀・bien-progresser", "texte", "lecture", "Les conseils qui font vraiment avancer."),
    ("g_armes", "🎋・les-armes", "texte", "lecture", "Quelle arme choisir, et pour quoi faire."),
    ("g_modes", "🗺️・modes-de-jeu", "texte", "lecture", "Mine, raids, Pagode, château, Titan : quoi faire et quand."),
    ("g_duel", "🏰・duel-de-chateaux", "texte", "lecture", "Le mode joueur contre joueur : règles, tickets, ligues et conseils."),
    ("g_saison", "🏆・la-saison", "texte", "lecture", "La Saison du Phénix : cartes, route, rival, Grande Roue, rangs et reliques."),
    ("videos", "🎬・vidéos", "texte", "lecture", "Les vidéos sorties sur le jeu."),
]))

GUIDES = {
"g_debuter": [("", "b-progresser"),
("""## 🌱 Tes premières heures

**1. Fusionne sans attendre.** Deux armes du même palier en donnent une du palier au-dessus, au moins deux fois plus forte. Prends aussi l'arme gratuite, qui revient toutes les 7 minutes.

**2. Ouvre tes 4 places.** Une arme équipée, c'est un panda de plus. Les places s'ouvrent aux étapes 1-4, 2-4 et 4-1.

**3. Achète vite les premiers skins.** Leur bonus compte **même sans les porter**. Glouton et Chef coûtent 120 jades à deux. Avec le panda de départ, ils complètent la série « Menu du jour » et font **presque doubler tes dégâts**.

**4. Reste actif contre un boss.** Touche les projectiles qu'il lance : ils éclatent et le blessent. Des touchers rapides remplissent la **fringale**, qui multiplie ta cadence par 3 pendant 8 secondes.

**5. Garde le Renfort pour un boss.** En aventure, le panda roux tire aussi fort que toute ta bande pendant 30 secondes. Il revient toutes les 10 minutes, avec 3 venues en réserve au maximum.""", None),
("""## 🧱 Un boss te bloque ?

Essaie dans cet ordre :
1. Dépense ton bambou en améliorations, puis fusionne tes armes et tes plats.
2. Lance les **trois boosts ensemble**. Un seul fait ×2. Quand les trois sont actifs, **chacun fait ×4**. Pour les lancer, touche la **fusée**, à gauche de l'écran.
3. Appelle le **Renfort**.
4. Toujours bloqué ? **Renais.**

## 🔄 Bien utiliser la renaissance

Tu repars de l'étape 1-1, mais tu gardes tes armes, tes skins, ton jade, tes plats et tes compagnons. Les graines gagnées achètent des bonus permanents.

• Renais **à ton étape la plus loin** : tu gagnes moins de graines si tu pars plus tôt.
• **Bats ton record** avant de renaître : chaque étape gagnée depuis ta dernière renaissance donne **+5 %** de graines, jusqu'à +50 %.
• **Vise les paliers :** tous les 10 niveaux achetés dans une ligne, tu gagnes un gros bonus permanent. Dégâts ×2, vitesse ×1,25 ou récolte ×1,5.
• Ces deux bonus ne comptent que dans ta partie normale, pas dans la saison.
• Le **Super Renaître** (graines ×4) est disponible une fois par jour.
• L'**Ultra Renaître** (graines ×10) se gagne en finissant tes missions du jour 5 jours dans la semaine.""", None),
("""## ☀️ Ta routine du jour

☐ Le cadeau du jour, dans **Menu** puis **Cadeaux**
☐ Les plats gratuits, avec le bouton **Équipe** à gauche, onglet **Cuisine** : un toutes les 30 minutes, 5 en réserve au maximum
☐ Les 5 missions, aussi dans **Cadeaux** : 75 jades, 10 sceaux et un coffre
☐ Les 2 descentes à la **mine**, dans **Combats** puis **Mine**, boosts allumés
☐ Les 3 **raids**, dans **Combats** puis **Raid**
☐ Les 3 essais contre le **Titan** avec ta guilde
☐ Les 3 tours de la **Grande Roue** : voir {g_saison}

💡 Dans **Cadeaux**, le bouton **Tout prendre** ramasse missions, passe et fête d'un coup. Et dans **Combats**, tu vois combien d'essais il te reste à la mine et au raid.

**Le bon moment :** la mine paie selon ta force **en entrant**. Joue un peu, améliore ta bande, puis descends. Ne laisse simplement pas passer la journée.

🌿 Tu ne sais pas quoi faire ? Touche **Pousse**, en bas à gauche de l'écran : il te propose l'action la plus utile. Tout est facultatif, joue à ton rythme.""", None),
("""## 💰 Où dépenser quoi

**Jade :** les premiers skins d'abord, puis des armes à fusionner.
**Sceaux :** les étoiles de tes emplacements d'armes. Monte les quatre ensemble, car les premières sont les moins chères et réussissent le plus souvent. Un échec garde ton étoile et ajoute 10 % de chance au prochain essai. En saison, les sceaux viennent des gardiens : voir {g_saison}.
**Ambre :** des compagnons (bouton **Équipe** à gauche, onglet **Copains**), qui te font récolter plus et marcher plus vite.
**Plats :** fusionne toujours deux plats identiques. Le nouveau vaut plus que les deux séparés, et il libère une place.
**Coffres :** des auras, des danses, des cadres et d'autres décorations. Elles n'ajoutent aucune force. Un doublon donne des éclats, qui te laissent choisir la pièce qui te manque. Essaie-les dans **Mon profil**, puis **Décorations**.

## 🪪 Suivre tes progrès

Ouvre **Menu**, puis **Mon profil** : ton niveau, tes étapes en partie normale et en saison, ton équipe et ta collection.

Ton **niveau de compte** ne repart jamais de zéro. Il donne un coffre tous les 5 niveaux, et un cadre ou un titre à la place tous les 20 niveaux. Il n'ajoute aucune force. Tu gagnes de l'XP dans les deux parties :
• Nouveau rang de saison : **+100**
• Mission du jour : **+25**
• Phénix battu : **+20**
• Nouvelle étape : **+15**, ou **+10** dans la saison""", None)],
"g_armes": [("", "b-armes"),
("""## La règle d'or

**Le palier compte plus que le type.** Une arme d'un palier au-dessus bat presque toujours une arme « mieux choisie ». Et aucun type ne gâche ta partie : sur deux semaines de jeu simulées, ton choix change ton avance de moins de deux mondes.

À palier égal, voici ce que chaque arme fait de mieux :""", "armes-tableau"),
("""## 🎯 Les meilleurs choix

**Au début : le Lance-riz.** Contre un boss, tous ses grains touchent la même cible. Il est aussi très bon à la Clairière et au château.
**Contre un boss :** Lance-riz, puis Arbalète à baguettes. Plus tard, Soleil Yang et Croissant Yin.
**À la Clairière :** Lance-riz, puis Fusées d'artifice dès le palier 5.
**Au château :** Lance-riz, puis Tête de dragon ou Croissant Yin.
**Sur le chemin de l'aventure :** le Rayon de jade se défend bien, car il brûle tout sur sa ligne.

## 🧬 Deux armes se transforment

• La **Sarbacane** devient les **Fusées d'artifice** au palier 5.
• Le **Lance-riz** devient la **Tête de dragon** au palier 9.

Miser sur le Lance-riz reste donc un bon plan du début à la fin.""", None),
("""## 🔧 Bien fusionner

• Deux armes du **même palier** suffisent, même de types différents.
• Si elles sont différentes, tu gardes le type de **celle que tu glisses**.
• Découvre les **5 armes d'un palier** pour gagner un bonus de dégâts permanent : +20 % au palier 1, +32 % au palier 2, +51 % au palier 3, et de plus en plus ensuite. Achète donc chaque type au moins une fois.

## ☯️ Yin et Yang

Elles se gagnent à la **Pagode**, aux étages 20 et 40. Elles ne se fusionnent pas : leur palier suit ta meilleure arme. Équipées **ensemble**, elles donnent **+25 % de dégâts à toute la bande**.

## ⚠️ Pense à changer d'arme

**Pagode :** le type indiqué fait des dégâts **×2**. Il change tous les 10 étages.
**Titan :** le type faible du jour fait des dégâts **×1,5**.

*Mesures faites avec le vrai code du jeu, version 0.61. Elles changeront si l'équilibre change.*""", None)],
"g_modes": [("", "b-modes"),
("""## ⚡ Ce qui compte dans chaque mode

**Aventure, Clairière et mine :** tout compte, y compris tes améliorations en bambou et tes boosts.
**Raids, château, Pagode, Titan et boss éveillés :** seule ta **force permanente** compte, donc tes armes, étoiles, skins, plats et graines. N'y gaspille pas tes boosts.
**Duel de châteaux :** rien de tout cela ne compte, la force est égale pour tous. Voir {g_duel}.

## 🟢 Clairière (Combats, puis Clairière)
Nettoie tout en 60 secondes pour gagner du **jade**. Tu peux réessayer autant que tu veux. Si tu échoues, renforce-toi et reviens.

## ⛏️ Mine, 2 fois par jour (Combats, puis Mine)
Casse des cristaux pendant une minute pour gagner du **jade** et du bambou. Plus tu es fort en entrant, plus tu gagnes.

## 🐉 Raids, 3 fois par jour
Bats le dragon pour gagner des **sceaux**. Il revient plus fort à chaque victoire. Quand il charge sa boule, touche-la vite pour la casser : il est sonné et prend plus de dégâts. Sinon, dirige ta bande du doigt pour esquiver. Les missions de la semaine des raids sont dans **Menu**, puis **Cadeaux**.""", None),
("""## 🏰 Chasse, sans limite
Empêche les ennemis de toucher ton château pour gagner de l'**ambre**. Tu reprends toujours à la vague perdue. Un chef arrive toutes les 10 vagues, avec du jade à la clé. Dépense un peu d'ambre pour améliorer la tour, les pièges et le bouclier.

## ⛩️ Pagode, sans limite
Grimpe étage par étage. Tu reprends là où tu t'es arrêté, et tout recommence chaque mois. Vise l'étage **20** pour l'arme Yin et l'étage **40** pour l'arme Yang. Le mode difficile s'ouvre après l'étage 50.

## 🌙 Boss éveillés, dans les Raids
Les boss déjà battus reviennent plus forts, sur 10 niveaux. Chaque niveau gagné donne **+3 % de dégâts pour toujours**.

## 🗿 Titan, 3 essais par jour avec ta guilde
Touche les runes, casse sa boule et change de côté quand il lève la main. Chaque réussite fait monter ton **élan**, jusqu'à doubler tes dégâts. Le Titan reste blessé entre les essais, donc chaque coup aide ta guilde, même si tu débutes.
💡 Pour lui, la rareté du skin **porté** compte : habille tes pandas avec tes plus beaux skins.""", None),
("""## 👾 Les petits dragons du château

**Croque-Pousse** prend son élan, puis fonce.
**Lampion Farceur** zigzague en volant.
**Grêlin** glisse de plus en plus vite, et chaque coup le ralentit.
**Galet Têtu** rentre dans sa carapace quand il est blessé.
**Double-Tison** se sépare en deux quand il tombe.
**Bondichampi** avance par grands bonds.
**Pince-Vague** plonge et devient intouchable un instant.
**Nuagin** soigne ses voisins avec sa clochette. Occupe-toi de lui en premier.
**Roule-Marron** se met en boule et roule très vite.
**Papillotin** a un papier qui encaisse les premiers coups.
**Tic-Tac** file, ralentit, puis remonte son ressort.

Une question ? Pose-la dans {aide}.""", None)],
"g_duel": [("", "b-duel"),
("""## ⚔️ Joueur contre joueur, à force égale

**Où ?** Dans **Combats**, puis **Duel**, dès l'étape **6-3** de ta partie normale.

**Force égale pour tous.** Tes skins, tes étoiles et tes niveaux ne comptent pas. Avancer dans l'aventure t'ouvre d'autres armes et pouvoirs, jamais plus de puissance.

**Le but :** faire tomber le château d'en face avant le tien. Chacun commence avec 5 cœurs. Un duel dure une minute et demie environ, 1 min 50 au maximum.

**Qui est en face ?** En duel classé, c'est la bande d'un autre joueur, conduite par le jeu selon sa façon de jouer. Entre amis, vous jouez **tous les deux en direct** (voir plus bas). Ta bande défend aussi ton château quand on te défie, et tu n'y perds **jamais** de points. Un adversaire marqué « Fictif » est un personnage du jeu.""", "duel-lisible"),
("""## 🎮 Comment jouer

Le bouton **Comment jouer**, sur l'écran du Duel, montre tout en cinq images, puis te guide dans un premier duel.

**Une couleur, une arme.** Le chiffre est le niveau du panda.
🔵 Sarbacane · 🟣 Lance-riz · 🟡 Arbalète · 🟠 Lance-patate · 🟢 Rayon · 🩷 Fusées · 🔴 Dragon

**1. Invoque** des pandas avec tes bambous.
**2. Fusionne** deux pandas du même chiffre : glisse l'un sur l'autre. Même couleur, tu gardes l'arme. Deux couleurs, l'arme est tirée au hasard.
**3. Envoie !** Chaque ennemi battu part attaquer l'autre château. Plus tu le bats loin du tien, plus il repart fort.
**4. Améliore** une arme en la touchant, en bas : tous ses pandas frappent plus fort.
**5. Lance ton pouvoir** avec le bouton rond, quand il brille.
**6. Choisis un atout** parmi trois, au début et après chaque boss.

✨ Un **bambou doré** tombe parfois sur la rivière. Touche-le vite, avant l'autre !

📅 Une règle spéciale change chaque lundi. Elle est affichée sur l'écran du Duel.

Le film montre un duel entier (tourné avant les couleurs et les nouvelles vagues) :""", "duel-film.mp4"),
("""## 🎟️ Les tickets

Un duel classé coûte 1 ticket. Tu en as **5** en réserve, et un nouveau arrive toutes les **2 heures**. Tu en gagnes aussi un par jour dans chacun de ces modes : **Clairière**, **Raid** et **Chasse**.

**Sans ticket :** l'entraînement contre les six maîtres, les duels entre amis et les revanches.

## 🤝 Le duel entre amis, en direct

Vous jouez l'un contre l'autre, chacun sur son téléphone, sans points ni ticket.
**1.** Ouvrez tous les deux la dernière version du jeu, dans votre partie normale. Pour l'avoir, ferme le jeu puis rouvre-le.
**2.** Va dans **Combats**, puis **Duel**, et touche **Défier un ami**.
**3.** Touche **Inviter** à côté d'un ami ou d'un membre de ta guilde. Il touche **Accepter**, et le duel commence.

Ton ami n'est pas là ? Tu peux affronter sa bande, conduite par le jeu.

## 🏆 Les ligues

🎋 **Bambou :** le départ
🪽 **Grue,** 300 points : 100 jades
🐯 **Tigre,** 600 points : le cadre Griffe du tigre
🦁 **Lion,** 900 points : 200 jades et 1 coffre
🔥 **Phénix,** 1 200 points : le titre Phénix des châteaux
🐉 **Dragon,** 1 500 points : 300 jades et le cadre Écailles du dragon

Chaque ligue a son propre château. Une ligue atteinte est gardée jusqu'à la fin du mois. Tu reçois alors de 40 à 350 jades selon ta ligue, et chacun garde la moitié de ses points.

**Chaque jour,** 3 victoires rapportent 40 jades de plus.""", None),
("""## 💡 Six conseils pour gagner

• **Ne garde pas tes bambous.** Dépense-les dès que le bouton Invoquer est vert.
• **Fusionne deux armes pareilles** pour garder celle que tu as améliorée.
• **Frappe tôt.** Un ennemi battu dès son arrivée repart plus fort chez l'autre.
• **Attends le bon moment pour ton pouvoir :** le chemin plein d'ennemis, juste avant ton château.
• **Touche le boss** pour que toute ta bande le vise. Le Rayon est l'arme la plus forte contre lui.
• **Choisis des armes qui se complètent,** par exemple une contre les groupes et une contre les boss.

## 💬 Ton avis

Le mode est tout neuf, et il changera grâce à toi. Raconte tes duels dans {avis}, et signale les bugs dans {bugs}.""", None)],
"g_saison": [("", "b-saison"),
("""## 🏁 Une course où tout le monde repart de zéro

La **Saison du Phénix** dure jusqu'au **31 janvier à minuit**. C'est une partie à part, qui commence à l'étape 1-1 pour tout le monde. Rien de ta partie normale ne t'y aide, et rien ne s'y achète avec de l'argent.

**Elle est facultative.** Si tu avances bien dans ta partie normale, continue ! Le jour où tu bloques, la saison te fait gagner du jade, des coffres et une relique pour ta partie normale, qui t'attend pendant que tes pandas y travaillent.

**Pour entrer :** atteins l'étape **10-1**, puis touche le bouton **Saison**, en haut à droite. Au même endroit, **Partie normale** te ramène. Si tu avais déjà commencé la saison plus tôt, tu la gardes.

**Le bouton ne s'affiche pas ?** Ferme complètement le jeu, puis rouvre-le.

**Pour être classé :** connecte-toi avec Google ou Discord, dans les réglages de ta partie normale, et choisis un pseudo.""", None),
("""## 🃏 Les cartes de pouvoir

À chaque monde fini, choisis **1 carte sur 3**. Prendre la même carte plusieurs fois la renforce, jusqu'au niveau 5. Les mondes déjà finis comptent, et renaître ne te fait perdre aucune carte.

**L'arbre est le même pour tous.** 12 cartes sont proposées une fois tous les 4 mondes, donc on ne peut pas tout prendre. Dans la page Saison, touche **Mon arbre** pour revoir les cartes que tu as laissées. Touche un joueur du classement pour voir les siennes. Elles sont aussi sur son profil, avec le bouton **Son arbre**. Échangez vos conseils dans {discussion} !

💡 **Choisis selon tes armes :**
• **Ricochet :** Sarbacane et Lance-riz
• **Pointe de jade :** Rayon de jade et Arbalète
• **Double explosion :** Lance-patate, Fusées et Tête de dragon
• **Bras de fer** et **Pattes rapides :** utiles avec toutes les armes

## 🔥 La route du Phénix

30 buts dans l'ordre, avec un cadeau connu à chacun. Tout compte depuis le début de ta saison. Certains cadeaux te laissent **reprendre une carte** que tu avais laissée.
Le dernier but, finir le monde 16, donne 500 jades, 1 Ultra Renaître, le cadre **Ailes de feu** et le titre **Cœur de phénix**.""", None),
("""## 👋 Tes amis en saison

Pendant la saison, le **Menu** donne accès à ton profil, tes amis, tes messages, ta guilde et la page Infos. Le **Titan** et le **panda prêté par un ami** restent dans ta partie normale.

## 🥊 Ton rival

Le jeu te montre le joueur juste devant toi, un ami en priorité. Dépasse-le pour gagner **150 jades de saison**, jusqu'à 3 fois par jour. Si personne n'est assez proche, Pousse te sert d'entraîneur, pour 100 jades de saison.

## 📅 La règle de la semaine

Dès le **lundi 4 janvier**, un bonus aide tout le monde dans la saison, et il change chaque lundi :
**4 janvier :** Lance-patate, Fusées et Tête de dragon, dégâts +50 %
**11 janvier :** le bambou rapporte le double
**18 janvier :** Rayon de jade et Arbalète, dégâts +50 %
**25 janvier :** la fringale se remplit deux fois plus vite""", None),
("""## 🎡 La Grande Roue

Dans la saison, elle se trouve derrière le bouton **Défis**.

**1. Gagne tes tours.** Chaque jour, trois défis donnent un tour chacun :
• Battre 3 boss dans la saison
• Couper 300 bambous dans la saison
• Prendre 3 missions dans ta partie normale

**2. Bats le Phénix,** le gardien de la saison. Il est toujours à ta mesure. Si tu perds, tu gardes ton tour, et il revient avec 30 % de vie en moins.

**3. Tourne !** Certains lots vont dans ta partie de saison, les autres dans ta partie normale. Les chances sont affichées dans le jeu. Un tour gagné t'attend, et les tours ne se vendent jamais.

**Les lots grandissent avec ton rang,** et les chances restent les mêmes. Du départ au rang Légende :
• Gros lot de jade : de 1 500 à 3 000
• Coffres : de 1 à 3
• Récolte : de 3 à 6 heures

## ✨ Le Panda Doré

C'est le lot le plus rare : **0,05 %** de chance au départ. Ta chance monte de 0,005 point tous les 3 tours, et tu ne perds jamais ce que tu as accumulé.

Si tu le trouves, il te suit **pour toujours** dans ta partie normale, et aussi dans la saison en cours. Toutes les 6 secondes, son éclair frappe tous les ennemis en vue.

⭐ **Des sceaux pour tes étoiles :** chaque gardien battu donne aussi **10 sceaux**, jusqu'à 3 fois par jour. En saison, ils paient les étoiles de tes armes. Ceux que tu as battus depuis le début de la saison sont payés à ta prochaine entrée.""", None),
("""## 🏅 Les rangs et la relique

Ton rang dépend du monde le plus loin que tu atteins dans la saison. Ses cadeaux arrivent tout de suite dans ta partie normale.

🥉 **Bronze,** monde 3 : 100 jades. Relique **+10 %**
🥈 **Argent,** monde 6 : le cadre Plume de feu. Relique **+20 %**
🥇 **Or,** monde 12 : la tenue Phénix. Relique **+35 %**
💚 **Jade,** monde 20 : 300 jades et 2 coffres. Relique **+50 %**
❤️ **Rubis,** monde 28 : la tenue Phénix bleu. Relique **+75 %**
🐉 **Dragon,** monde 40 : le titre Dragon de la saison. Relique **+100 %**
👑 **Légende,** monde 55 : la tenue Phénix d'or. Relique **+150 %**

**La relique arrive à la fin de la saison.** Elle augmente les dégâts et la récolte de ta partie normale, **pour toujours**. Seul ton meilleur rang de la saison compte, et les reliques des saisons suivantes s'ajouteront.

Les tenues sont pour ton chef et ne donnent aucune force. Pour voir le classement de la saison, touche la **coupe**, en haut à gauche, pendant que tu y joues.""", None),
("""## 🕯️ La flamme

Joue à la saison plusieurs jours pour gagner des cadeaux. Un jour raté n'enlève rien.

**3 jours :** 1 tour de roue
**7 jours :** 1 tour et 150 jades
**14 jours :** 1 tour et 2 coffres
**21 jours :** 1 tour et 300 jades
**28 jours :** 2 tours et 1 Ultra Renaître

## 💡 Bien démarrer

• Fusionne sans attendre : ici aussi, le palier compte plus que le type d'arme. Voir {g_armes}.
• Dès que tu bloques, renais dans la saison. Ton rang garde ton étape la plus loin.
• Prends tes 3 missions dans ta partie normale avant de tourner la roue : c'est le tour le plus facile.

Une question ? Pose-la dans {aide}. Ton rang ? Montre-le dans {captures} !""", None),
("""## 🎩 La boutique de saison

Pendant la saison, touche le bouton **Skins**. Six skins t'y attendent. Ils se paient avec le jade gagné dans la saison, **jamais avec de l'argent**.

• Leurs bonus **s'additionnent**, même si tu ne portes pas le skin. Les six ensemble donnent **+210 %** de dégâts.
• Ils augmentent aussi un peu ta récolte.
• Commence par les moins chers, ils t'aident dès les premiers mondes.

**À la fin de la saison,** un écran montre tout ce qu'elle t'a rapporté. Tu choisis alors **3 de tes skins de saison**, et tu les gardes pour toujours dans ta partie normale, avec leur bonus.

## 🐣 Le renfort du Phénix

Dans la saison, un bébé phénix remplace le panda roux. Il tire aussi fort que toute ta bande pendant 30 secondes, et il revient toutes les 10 minutes. Le bouton **Renfort**, à droite, le met en attente : garde-le pour un boss qui résiste.""", "saison-boutique")],
"videos": [("", "b-videos")] + [((f"**{ {'fr': '🇫🇷 ', 'en': '🇬🇧 '}.get(v['langue'], '🎬 ')}{v['titre']}**\n{v['url']}"), None) for v in reversed(_N["videos"])],
}
MAJ = _N["maj"]   # de la plus ancienne à la plus récente : la dernière se lit en bas du salon
