"""Construit le Discord de Bamboo Brigade avec un bot officiel. Peut être relancé sans rien doubler.
Le jeton vient du secret DISCORD_BOT_TOKEN. Le lien d'invitation n'est jamais écrit dans le journal (dépôt public)."""
import base64, datetime, hashlib, json, os, pathlib, sys, time, urllib.error, urllib.request, zoneinfo
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import textes as T

API = os.environ.get("DISCORD_API", "https://discord.com/api/v10")
TOKEN = "".join(os.environ.get("DISCORD_BOT_TOKEN", "").split()).strip("\"'`").removeprefix("Bot")
APP = "1587753477717622886"   # identifiant public de l'application Pousse

def forme(t):
    """Dit quel genre de valeur a été collé, sans jamais la montrer."""
    p = t.split(".")
    if len(p) == 3:
        try: i = base64.urlsafe_b64decode(p[0] + "=" * (-len(p[0]) % 4)).decode()
        except Exception: i = ""
        return "jeton de Pousse, mais périmé ou incomplet" if i == APP else "jeton d'une autre application ou abîmé"
    if t.isdigit(): return "un identifiant, pas un jeton"
    if len(t) == 64 and all(c in "0123456789abcdef" for c in t.lower()): return "la clé publique, pas le jeton"
    if len(t) == 32: return "probablement le Client Secret, pas le jeton"
    return "pas un jeton de bot (il doit contenir deux points)"
RATES = []
ICI = pathlib.Path(__file__).parent

class Erreur(Exception): pass

def api(m, path, body=None, typ="application/json"):
    for _ in range(8):
        req = urllib.request.Request(API + path, method=m,
            data=None if body is None else body if isinstance(body, bytes) else json.dumps(body).encode(),
            headers={"Authorization": "Bot " + TOKEN, "Content-Type": typ,
                     "User-Agent": "DiscordBot (https://discord.com, 1.0)"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                d = r.read(); return json.loads(d) if d else None
        except urllib.error.HTTPError as e:
            d = e.read().decode(errors="replace")
            if e.code == 429:
                time.sleep(float(json.loads(d).get("retry_after", 2)) + .3); continue
            if e.code >= 500: time.sleep(2); continue
            raise Erreur(f"{m} {path.split('?')[0]} : {e.code} {d[:500]}")
    raise Erreur(f"{m} {path} : trop d'essais")

def envoi(m, path, body, image=None):
    """Message avec une image jointe (formulaire multipart), ou simple message."""
    if not image: return api(m, path, body)
    lim = "----pousse" + os.urandom(8).hex()
    body = {**body, "attachments": [{"id": 0, "filename": image[0]}]}
    d = (f'--{lim}\r\nContent-Disposition: form-data; name="payload_json"\r\nContent-Type: application/json\r\n\r\n{json.dumps(body)}\r\n'
         f'--{lim}\r\nContent-Disposition: form-data; name="files[0]"; filename="{image[0]}"\r\nContent-Type: {'video/mp4' if image[0].endswith('.mp4') else 'image/jpeg'}\r\n\r\n').encode() + image[1] + f"\r\n--{lim}--\r\n".encode()
    return api(m, path, d, "multipart/form-data; boundary=" + lim)

def essai(nom, f):
    """Étape de confort : un échec est signalé sans arrêter le reste."""
    try: r = f(); print("ok     ", nom); return r
    except Erreur as e: RATES.append(nom); print("RATÉ   ", nom, "|", e); return None

def bits(*n): return str(sum(1 << i for i in n))
VOIR, ECRIRE, HIST, REAGIR, LIENS, FICHIERS = 10, 11, 16, 6, 14, 15
FILS, FILS_PUB = 38, 35
MEMBRE = bits(VOIR, ECRIRE, HIST, REAGIR, LIENS, FICHIERS, FILS, FILS_PUB, 18, 20, 21, 25, 26, 31, 37, 9, 46, 49)
MODO = bits(1, 2, 13, 27, 34, 40, 51, 7, 22, 24)

def controle(G, ids, bot):
    """Relit le vrai serveur et dit ce qu'un visiteur y trouverait."""
    g = api("GET", f"/guilds/{G}"); ch = api("GET", f"/guilds/{G}/channels")
    rs = {r["id"]: r for r in api("GET", f"/guilds/{G}/roles")}
    al = api("GET", f"/guilds/{G}/members/{g['owner_id']}")
    print("ok      contrôle : propriétaire =", "un humain" if g["owner_id"] != bot else "LE BOT",
          "| rôles :", ", ".join(rs[r]["name"] for r in al["roles"]))
    for cat in sorted((c for c in ch if c["type"] == 4), key=lambda c: c["position"]):
        for c in sorted((c for c in ch if c.get("parent_id") == cat["id"]), key=lambda c: (c["type"] == 2, c["position"])):
            d = next((int(o["deny"]) for o in c["permission_overwrites"] if o["id"] == G), 0)
            print("ok     ", cat["name"], "/", c["name"], "| type", c["type"], "|", "caché" if d >> VOIR & 1 else "lecture seule" if d >> ECRIRE & 1 else "ouvert")
    print("ok      hors catégorie :", [c["name"] for c in ch if c["type"] != 4 and not c.get("parent_id")])
    i = [x for x in api("GET", f"/guilds/{G}/invites") if x.get("max_age") == 0]
    print("ok      invitations sans fin :", len(i), "| rôles donnés :", [r.get("name") for x in i for r in x.get("roles", [])])
    ob = api("GET", f"/guilds/{G}/onboarding")
    print("ok      rôles donnés à l'arrivée :", sorted({rs[r]["name"] for q in ob["prompts"] for o in q["options"] for r in o["role_ids"]}))
    print("ok      questions actives :", ob["enabled"], "| règlement :", g["rules_channel_id"] == ids["reglement"], "| image :", bool(g["icon"]))

def main():
    if not TOKEN: sys.exit("::error::Le secret DISCORD_BOT_TOKEN manque.")
    try: moi = api("GET", "/users/@me")
    except Erreur as e: sys.exit(f"::error::Jeton refusé : {forme(TOKEN)}. {e}")
    print("ok      jeton accepté", flush=True)
    for _ in range(int(os.environ.get("ATTENTE", "150"))):   # laisse le temps d'inviter le bot (25 min)
        guildes = api("GET", "/users/@me/guilds")
        if guildes: break
        time.sleep(10)
    if len(guildes) != 1: sys.exit(f"::error::Le bot doit être dans un seul serveur, il est dans {len(guildes)}.")
    G = guildes[0]["id"]; g = api("GET", f"/guilds/{G}")

    # Rôles
    api("PATCH", f"/guilds/{G}/roles/{G}", {"permissions": MEMBRE})
    roles = {r["name"]: r["id"] for r in api("GET", f"/guilds/{G}/roles")}
    def role(nom, couleur, perms="0", separe=False):
        if nom not in roles:
            roles[nom] = api("POST", f"/guilds/{G}/roles", {"name": nom, "color": couleur, "permissions": perms, "hoist": separe})["id"]
        return roles[nom]
    r_crea = role("👑 Créateur", 0xF5B921, bits(3), True)
    r_modo = role("🛡️ Modérateur", 0x3D8BFF, MODO, True)
    r_test = role("🐼 Testeur alpha", 0x3FB56B, separe=True)
    r_ios, r_and, r_pc = role("📱 iPhone", 0x9AA5B1), role("🤖 Android", 0x8BC34A), role("💻 PC", 0x7E6BD6)
    api("PUT", f"/guilds/{G}/members/{g['owner_id']}/roles/{r_crea}")
    print("ok      rôles, propriétaire admin")

    # Salons
    exist = api("GET", f"/guilds/{G}/channels")
    avant = [c for c in exist]
    ids = {}
    def droits(acces):
        if acces == "prive":
            return [{"id": G, "type": 0, "deny": bits(VOIR), "allow": "0"}, {"id": r_modo, "type": 0, "allow": bits(VOIR), "deny": "0"}]
        if acces == "lecture":
            return [{"id": G, "type": 0, "deny": bits(ECRIRE, FILS_PUB, FILS), "allow": "0"}]
        return []
    def salon(nom, typ, parent=None, acces="libre", sujet=None, extra=None):
        for c in exist:
            if c["name"] == nom and c.get("parent_id") == parent: return c["id"]
        b = {"name": nom, "type": typ, "permission_overwrites": droits(acces)}
        if parent: b["parent_id"] = parent
        if sujet: b["topic"] = sujet
        c = api("POST", f"/guilds/{G}/channels", {**b, **(extra or {})}); exist.append(c); return c["id"]
    cats = [(salon(n, 4, acces="prive" if "ÉQUIPE" in n else "libre"), l) for n, l in T.CATEGORIES]
    def pose(types):
        for cat, liste in cats:
            for cle, nom, typ, acces, sujet in liste:
                if typ in types:
                    ex = {"available_tags": [{"name": a, "emoji_name": e} for a, e in T.ETIQUETTES[cle]],
                          "default_reaction_emoji": {"emoji_name": "👍"}} if typ == "forum" else None
                    n = {"texte": 0, "vocal": 2, "annonce": 5, "forum": 15}[typ]
                    ids[cle] = salon(nom, n, cat, acces, sujet, ex)
    pose(("texte", "vocal"))

    # Mode communauté : page de règlement officielle, annonces, forums
    def communaute():
        api("PATCH", f"/guilds/{G}", {"features": sorted(set(g["features"]) | {"COMMUNITY"}), "verification_level": max(1, g["verification_level"]),
            "explicit_content_filter": 2, "default_message_notifications": 1, "preferred_locale": "fr",
            "rules_channel_id": ids["reglement"], "public_updates_channel_id": ids["equipe"]})
    essai("mode communauté", communaute)
    for t in ("annonce", "forum"):
        if essai(f"salons {t}", lambda: pose((t,)) or True) is None:
            for cat, liste in cats:   # repli : salon texte ordinaire
                for cle, nom, typ, acces, sujet in liste:
                    if typ == t: ids[cle] = salon(nom, 0, cat, acces, sujet)
    # Même ordre que dans textes.py
    essai("ordre des salons", lambda: api("PATCH", f"/guilds/{G}/channels",
        [{"id": c, "position": i} for i, (c, _) in enumerate(cats)] +
        [{"id": ids[l[0]], "position": i} for _, li in cats for i, l in enumerate(li)]))
    print("ok      salons :", len(ids))

    # Nom et image
    icone = pathlib.Path(__file__).with_name("icone.png")
    essai("nom et image", lambda: api("PATCH", f"/guilds/{G}", {"name": "Bamboo Brigade",
        "icon": "data:image/png;base64," + base64.b64encode(icone.read_bytes()).decode()}))

    # Textes
    types = {c["id"]: c["type"] for c in api("GET", f"/guilds/{G}/channels")}
    liens = {k: f"<#{v}>" for k, v in ids.items()}
    def remplir(s, **p):
        for k, v in {**liens, **p}.items(): s = s.replace("{" + k + "}", v)
        assert len(s) <= 2000, "texte trop long"
        return s
    def message(cle, s):
        c = ids[cle]; b = {"content": s, "allowed_mentions": {"parse": []}, "flags": 4}
        for m in api("GET", f"/channels/{c}/messages?limit=100"):
            if m["author"]["id"] == moi["id"] and m["type"] == 0:
                return api("PATCH", f"/channels/{c}/messages/{m['id']}", b)
        m = api("POST", f"/channels/{c}/messages", b)
        essai(f"épingle {cle}", lambda: api("PUT", f"/channels/{c}/messages/pins/{m['id']}"))
        return m
    def suite(cle, blocs):
        """Une suite de messages dans l'ordre : corrige ceux qui existent, ajoute les nouveaux. Un ancien message n'est jamais effacé."""
        c = ids[cle]
        la = sorted((m for m in api("GET", f"/channels/{c}/messages?limit=100") if m["author"]["id"] == moi["id"] and m["type"] == 0), key=lambda m: int(m["id"]))
        n = 0; heure = datetime.datetime.now(zoneinfo.ZoneInfo("Europe/Brussels")).hour
        for i, (b, img) in enumerate(blocs):
            b = {"allowed_mentions": {"parse": []}, **b}; im = None
            if img:
                nom, ext = img.split(".") if "." in img else (img, "jpg")   # une image, ou un petit film « nom.mp4 »
                d = (ICI / "img" / f"{nom}.{ext}").read_bytes(); im = (f"{nom}-{hashlib.sha1(d).hexdigest()[:8]}.{ext}", d)
            if i < len(la):
                v = la[i]; meme = not im and not v.get("attachments") or im and [a["filename"] for a in v.get("attachments", [])] == [im[0]]
                e = [(x.get("title"), x.get("description")) for x in v.get("embeds", [])]
                if meme and v["content"] == b.get("content", "") and ("embeds" not in b or e == [(x["title"], x["description"]) for x in b["embeds"]]): continue
                envoi("PATCH", f"/channels/{c}/messages/{v['id']}", b if im or not v.get("attachments") else {**b, "attachments": []}, None if meme else im)
            else: envoi("POST", f"/channels/{c}/messages", {**b, "flags": b.get("flags", 0) | (0 if cle == "annonces" and 8 <= heure < 22 else 4096)}, im)   # 4096 : sans notification, sauf une nouvelle annonce en journée (heure belge)
            n += 1
        print("ok      suite", cle, ":", len(blocs), "messages,", n, "écrits")
    for cle, s in T.MESSAGES.items():
        if cle != "annonces": message(cle, remplir(s))
    for cle, l in T.GUIDES.items(): suite(cle, [({"content": remplir(s), **({} if cle == "videos" else {"flags": 4})}, img) for s, img in l])
    jour = lambda d: "/".join(reversed(d.split("-")))
    suite("annonces", [({"content": remplir(T.MESSAGES["annonces"])}, None)] + [({"content": "", "embeds": [{
        "title": f"{m['emoji']} {m['titre']}", "description": remplir(m["texte"]), "color": 0x3FB56B,
        "footer": {"text": f"Version {m['v']} · {jour(m['date'])}"}}]}, m.get("image")) for m in T.MAJ])
    actifs = api("GET", f"/guilds/{G}/threads/active")["threads"]
    for cle, (titre, s) in T.FORUMS.items():
        if types[ids[cle]] != 15: message(cle, remplir(s)); continue
        if any(t["parent_id"] == ids[cle] and t["name"] == titre for t in actifs): continue
        t = api("POST", f"/channels/{ids[cle]}/threads", {"name": titre, "auto_archive_duration": 10080,
            "message": {"content": remplir(s), "allowed_mentions": {"parse": []}}})
        essai(f"épingle forum {cle}", lambda: api("PATCH", f"/channels/{t['id']}", {"flags": 2}))
    print("ok      textes")

    # Questions à l'arrivée : seulement le téléphone. Le rôle Testeur vient du lien envoyé par Alan, jamais du lien public du jeu
    def accueil():
        o = api("GET", f"/guilds/{G}/onboarding"); vieux = {x["title"]: x["id"] for q in o.get("prompts", []) for x in q["options"]}
        qid = o["prompts"][0]["id"] if o.get("prompts") else "1"
        opt = [("iPhone", "📱", r_ios), ("Android", "🤖", r_and), ("PC", "💻", r_pc)]
        defaut = [i for k, i in ids.items() if k not in ("equipe", "vocal")]
        api("PUT", f"/guilds/{G}/onboarding", {"enabled": True, "mode": 0, "default_channel_ids": defaut, "prompts": [{
            "id": qid, "type": 0, "title": "Tu joues sur quoi ?", "single_select": False, "required": True, "in_onboarding": True,
            "options": [{"id": vieux.get(n, str(i + 2)), "title": n, "description": "", "emoji_name": e, "channel_ids": [], "role_ids": [r]}
                        for i, (n, e, r) in enumerate(opt)]}]})
        return True
    essai("questions d'arrivée", accueil)
    essai("écran de bienvenue", lambda: api("PATCH", f"/guilds/{G}/welcome-screen", {"enabled": True,
        "description": "Le serveur des premiers testeurs de Bamboo Brigade : Idle Panda.",
        "welcome_channels": [{"channel_id": ids[k], "description": d, "emoji_name": e} for k, d, e in (
            ("reglement", "Lis les règles", "📜"), ("tester", "Installe le jeu", "🎮"),
            ("presentation", "Dis bonjour", "🙋"), ("bugs", "Signale un bug", "🐞"))]}))
    def automod():
        deja = {r["trigger_type"] for r in api("GET", f"/guilds/{G}/auto-moderation/rules")}
        base = {"event_type": 1, "enabled": True, "actions": [{"type": 1}], "exempt_roles": [r_crea, r_modo]}
        for typ, nom, meta in ((4, "Insultes et contenu sexuel", {"presets": [2, 3]}), (3, "Spam", {}), (5, "Trop de mentions", {"mention_total_limit": 6})):
            if typ not in deja: api("POST", f"/guilds/{G}/auto-moderation/rules", {**base, "name": nom, "trigger_type": typ, "trigger_metadata": meta})
    essai("modération automatique", automod)

    # Deux liens : celui des testeurs donne le rôle et reste dans le salon équipe ; celui du jeu est public et ne donne rien
    miens = [i for i in api("GET", f"/guilds/{G}/invites") if i.get("max_age") == 0 and (i.get("inviter") or {}).get("id") == moi["id"]]
    def lien(testeur):
        for i in miens:
            if bool(i.get("roles")) == testeur: return i["code"]
        return api("POST", f"/channels/{ids['bienvenue']}/invites", {"max_age": 0, "max_uses": 0, "unique": True, **({"role_ids": [r_test]} if testeur else {})})["code"]
    public = lien(False)
    message("equipe", remplir(T.EQUIPE, invitation="https://discord.gg/" + lien(True), public="https://discord.gg/" + public))
    print("ok      lien public du jeu : https://discord.gg/" + public)

    # Salons créés d'office par Discord : retirés seulement s'ils sont vides
    for c in sorted(avant, key=lambda c: c["type"] == 4):
        if c["name"].lower() not in ("général", "general", "salons textuels", "salons vocaux", "text channels", "voice channels"): continue
        if c["type"] == 0 and any(m["type"] == 0 for m in api("GET", f"/channels/{c['id']}/messages?limit=20")): continue
        if c["type"] == 4 and any(x.get("parent_id") == c["id"] for x in api("GET", f"/guilds/{G}/channels")): continue
        essai("retrait du salon vide " + c["name"], lambda: api("DELETE", f"/channels/{c['id']}"))
    controle(G, ids, moi["id"])
    print("FINI. Étapes ratées :", ", ".join(RATES) or "aucune")

if __name__ == "__main__":
    try: main()
    except Erreur as e: sys.exit(f"::error::{e}")
