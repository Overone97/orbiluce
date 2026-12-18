import json, random
random.seed(1977)
names = """Lilou Naël Inaya Timéo Maëlle Sacha Lya Eliott Zoé Rayan Jade Noa Kenzo Aya Milo Lenny Romy Ilyes Capucine Yanis
NovaKid StellarMax LunaPix Orbite94 PixelNinja Kiwi_Star CometeRose Astro_Léo BlueMoon7 Zéphyr Mangoo Pépite Bulle2Lune NinjaLuz
mathis.lpz ines_07 lou.lou tom_dlp jul1e emma.bzh nolan_off camz chloé.m enzo59 sarah_ky hugo.vrt lea_ln adam.r manon_x
Eclair_Gus SuperNoé TornadeLya Capitaine_Z Mystik MissComète Le_Hibou Grizzli Bobby_Ozz Tonnerre RoiDesOrbites Hélix Kaïros
Oriane Basile Céleste Gaspard Nina_Star Victor.v Elsa Mahé Anaïs Robin Lison Aurèle Soline Côme Zélie Arthur.b
Pitchoun Choupi_42 Marmotte Patate_Cosmique Biscotte Tartiflette Croquette Gribouille Moustik Pistache
xXLuxXx Dr_Orbite Mélodie Jasper K4mi Spectre Zénith_FR Nebulix Quasar_Jr Polux Vega_Max Sirius_B""".split()
names = [n for n in dict.fromkeys(names)]
assert len(names) >= 100, len(names)
names = names[:100]
for n in names: assert 1 <= len(n) <= 16, n
random.shuffle(names)
# Compétence : beaucoup de moyens, quelques très bons, quelques débutants
def skill():
    r = random.random()
    return round(min(0.98, max(0.05, random.gauss(0.5, 0.2) if r < 0.85 else random.uniform(0.75, 0.97))), 2)
TIER = [0, 100, 250, 450, 700, 1000, 1400]
echos = []
for i, n in enumerate(names):
    sk = skill()
    pts = int(max(0, random.gauss(sk * 1100 - 150, 140)))
    if sk > 0.93: pts = random.randint(1400, 1650)
    w = int(pts / 22 + random.randint(2, 25)); l = int(w * (1.25 - sk) + random.randint(1, 12))
    lvl = max(1, min(45, int(sk * 30 + random.randint(-4, 12))))
    plays = int(lvl * random.uniform(6, 14))
    best = int(200 + sk * 2600 * random.uniform(0.7, 1.3))
    stars = min(96, int(sk * 80 * random.uniform(0.6, 1.2)))
    echos.append(dict(id=f"ec000000-0000-4000-8000-{i+1:012d}", name=n, skill=sk, pts=pts, w=w, l=l, lvl=lvl, plays=plays, best=best, stars=stars, lit=plays * random.randint(12, 30)))
guilds = [("Les Lucioles", "#ffd27a", "On brille même quand il pleut"), ("Andromède", "#7fc4ff", "Plus haut, plus loin"),
          ("Ciel d'Encre", "#c59bff", "La nuit nous appartient"), ("Les Comètes", "#ff9f6b", "Vite et bien"),
          ("Polaris", "#8dffd8", "Toujours le cap"), ("Aube Dorée", "#ff8fb8", "Chaque étoile compte")]
order = list(range(100)); random.shuffle(order)
gi = {}
pos = 0
for g, size in zip(range(6), [12, 11, 10, 10, 9, 8]):
    mem = order[pos:pos + size]; pos += size
    mem.sort(key=lambda k: -echos[k]['lvl'])
    for r, k in enumerate(mem): gi[k] = (g, 2 if r == 0 else 1 if r <= 2 else 0)
runs = json.load(open('/tmp/echo-runs.json'))
q = lambda s: "'" + s.replace("'", "''") + "'"
out = []
out.append("-- Échos du Chœur : 100 joueurs animés par le jeu, signalés par un insigne sur leur profil.\n-- Généré par tools/echos-gen.py (parties réelles jouées par un bot : tools/echo-runs.mjs).")
out.append("select set_config('orbiluce.rpc', '1', true);")
out.append("""alter table public.profiles add column if not exists is_echo boolean not null default false;
create or replace function public.guard_guild_cols() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('orbiluce.rpc', true), '') <> '1' then
    if tg_op = 'INSERT' then
      new.guild_id := null; new.guild_role := 0; new.week_lit := 0; new.week_key := 0; new.joined_at := null;
      new.duel_pts := 0; new.duel_w := 0; new.duel_l := 0; new.is_echo := false;
    else
      new.guild_id := old.guild_id; new.guild_role := old.guild_role; new.week_lit := old.week_lit;
      new.week_key := old.week_key; new.joined_at := old.joined_at;
      new.duel_pts := old.duel_pts; new.duel_w := old.duel_w; new.duel_l := old.duel_l; new.is_echo := old.is_echo;
    end if;
  end if;
  return new;
end $$;
create table if not exists public.echo_meta (id uuid primary key references auth.users(id) on delete cascade, skill real not null);
alter table public.echo_meta enable row level security;
create table if not exists public.echo_runs (id serial primary key, seed bigint not null, score int not null, ghost jsonb not null);
alter table public.echo_runs enable row level security;
create table if not exists public.echo_log (k text primary key, at timestamptz not null default now());
alter table public.echo_log enable row level security;""")
for e in echos:
    out.append(f"insert into auth.users (instance_id, id, aud, role, is_anonymous, created_at, updated_at) values ('00000000-0000-0000-0000-000000000000', '{e['id']}', 'authenticated', 'authenticated', true, now() - interval '{random.randint(1, 20)} days', now()) on conflict (id) do nothing;")
out.append("insert into public.profiles (id, name, level, duel_pts, duel_w, duel_l, best, adv_stars, lit_total, plays, last_seen, is_echo) values")
out.append(",\n".join(f"({q(e['id'])}, {q(e['name'])}, {e['lvl']}, {e['pts']}, {e['w']}, {e['l']}, {e['best']}, {e['stars']}, {e['lit']}, {e['plays']}, now() - interval '{random.randint(5, 3000)} minutes', true)" for e in echos))
out.append("on conflict (id) do update set is_echo = true;")
out.append("insert into public.echo_meta (id, skill) values " + ", ".join(f"({q(e['id'])}, {e['skill']})" for e in echos) + " on conflict (id) do nothing;")
for g, (gn, col, motto) in enumerate(guilds):
    chef = [k for k, v in gi.items() if v == (g, 2)][0]
    out.append(f"insert into public.guilds (name, color, motto, created_by) values ({q(gn)}, {q(col)}, {q(motto)}, {q(echos[chef]['id'])}) on conflict (name) do nothing;")
    for k, (gg, role) in gi.items():
        if gg != g: continue
        out.append(f"update public.profiles set guild_id = (select id from public.guilds where name = {q(gn)}), guild_role = {role}, joined_at = now() - interval '{random.randint(1, 15)} days' where id = {q(echos[k]['id'])} and guild_id is null;")
out.append("insert into public.echo_runs (seed, score, ghost) select * from (values")
out.append(",\n".join(f"({r['seed']}, {r['score']}, {q(json.dumps(r['ghost'], separators=(',', ':')))}::jsonb)" for r in runs))
out.append(") v where not exists (select 1 from public.echo_runs);")
open('/tmp/gen/006_head.sql', 'w').write("\n".join(out) + "\n")
print(len(echos), 'échos;', sum(1 for e in echos if e['pts'] >= 1400), 'Étoiles stellaires;', 'tiers', [sum(1 for e in echos if TIER[t] <= e['pts'] < (TIER[t+1] if t < 6 else 9e9)) for t in range(7)])
print(sorted(e['name'] for e in echos)[:15])
