"""Lit les retours des joueurs (avis, bugs, idées, aide) et les écrit dans avis.json, sans aucun auteur.
Dépôt public : rien du contenu n'est affiché, et le fichier est chiffré avant de quitter la machine."""
import json, os, re, sys, time, urllib.error, urllib.request
TOKEN = "".join(os.environ.get("DISCORD_BOT_TOKEN", "").split()).strip("\"'`").removeprefix("Bot")
VOULUS = ("avis-du-jour", "bugs", "idées", "aide", "discussion")

def api(path):
    for _ in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request("https://discord.com/api/v10" + path, headers={
                    "Authorization": "Bot " + TOKEN, "User-Agent": "DiscordBot (https://discord.com, 1.0)"}), timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429: time.sleep(float(e.headers.get("Retry-After", 2)) + .3); continue
            if e.code >= 500: time.sleep(2); continue
            raise
    raise RuntimeError("trop d'essais")

net = lambda s: re.sub(r"<[@#][!&]?\d+>|https?://\S+", "[…]", s or "")

def messages(c):
    l, av = [], ""
    while len(l) < 1000:
        p = api(f"/channels/{c}/messages?limit=100{av}"); l += p
        if len(p) < 100: break
        av = f"&before={p[-1]['id']}"
    return [{"date": m["timestamp"][:10], "texte": net(m.get("content")), "pieces": len(m.get("attachments", [])),
             "reactions": sum(r["count"] for r in m.get("reactions", []))}
            for m in reversed(l) if not m["author"].get("bot") and m["type"] in (0, 19)]

def main():
    g = api("/users/@me/guilds")[0]["id"]; out = {}
    salons = api(f"/guilds/{g}/channels"); actifs = api(f"/guilds/{g}/threads/active")["threads"]
    for v in VOULUS:
        for c in (c for c in salons if c["name"].endswith("・" + v)):
            if c["type"] == 15:
                fils = [t for t in actifs if t["parent_id"] == c["id"]] + api(f"/channels/{c['id']}/threads/archived/public?limit=100")["threads"]
                out[v] = [{"titre": net(t["name"]), "messages": messages(t["id"])} for t in fils]
            else: out[v] = messages(c["id"])
    plat = [m for l in out.values() for x in l for m in (x["messages"] if "titre" in x else [x])]
    print("salons lus :", len(out), "| messages :", len(plat), "| vides :", sum(not m["texte"] and not m["pieces"] for m in plat))
    json.dump(out, open("avis.json", "w"), ensure_ascii=False)

try: main()
except Exception as e: sys.exit(f"::error::Lecture ratée : {type(e).__name__} {getattr(e, 'code', '')}")
