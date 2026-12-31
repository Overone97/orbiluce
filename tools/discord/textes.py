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

Chaque mise à jour du jeu sera présentée dans ce salon : les nouveautés, les bugs corrigés et les idées de la Brigade qui ont été ajoutées.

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

Partage ton **code ami** ici pour jouer avec les autres : un ami peut te prêter son panda leader.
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
