-- Tableau de bord du fondateur : schéma « fondateur », visible seulement depuis le tableau de bord Supabase
-- (il n'est pas exposé à l'API du jeu). Les messages privés ne sont jamais affichés, seulement comptés.
create schema if not exists fondateur;
revoke all on schema fondateur from public, anon, authenticated;

create or replace view fondateur.joueurs as
select
  case when p.is_echo then '🤖 Écho' else '👤 Vrai joueur' end as type,
  p.name as pseudo,
  case when greatest(p.last_seen, p.updated_at) > now() - interval '10 minutes' then '🟢 en ligne'
       when greatest(p.last_seen, p.updated_at) > now() - interval '1 day' then 'aujourd''hui'
       when greatest(p.last_seen, p.updated_at) > now() - interval '7 days' then 'cette semaine'
       else 'inactif' end as presence,
  to_char(greatest(p.last_seen, p.updated_at) at time zone 'Europe/Brussels', 'DD/MM HH24:MI') as derniere_activite,
  case when p.is_echo then 'Écho' when exists (select 1 from auth.identities i where i.user_id = p.id and i.provider = 'google') then 'Google' else 'Invité' end as compte,
  p.level as niveau,
  (array['Bronze', 'Argent', 'Or', 'Platine', 'Diamant', 'Maître', 'Étoile stellaire'])[public.duel_tier(p.duel_pts) + 1] as rang_duel,
  p.duel_pts as points_duel, p.duel_w as duels_gagnes, p.duel_l as duels_perdus,
  p.best as record_infini, p.plays as parties,
  g.name as guilde,
  to_char(u.created_at at time zone 'Europe/Brussels', 'DD/MM/YYYY') as inscrit_le
from public.profiles p
left join public.guilds g on g.id = p.guild_id
left join auth.users u on u.id = p.id
order by p.is_echo, greatest(p.last_seen, p.updated_at) desc nulls last;

create or replace view fondateur.vrais_joueurs as
select * from fondateur.joueurs where type = '👤 Vrai joueur';

create or replace view fondateur.resume as
with r as (select p.*, greatest(p.last_seen, p.updated_at) as act from public.profiles p where not p.is_echo),
     today as (select (date_trunc('day', now() at time zone 'Europe/Brussels') at time zone 'Europe/Brussels') as t)
select
  (select count(*) from r where act > now() - interval '10 minutes') as en_ligne_maintenant,
  (select count(*) from r, today where act >= today.t) as actifs_aujourdhui,
  (select count(*) from r where act > now() - interval '7 days') as actifs_7_jours,
  (select count(*) from r) as vrais_joueurs_total,
  (select count(*) from r, today where exists (select 1 from auth.users u where u.id = r.id and u.created_at >= today.t)) as nouveaux_aujourdhui,
  (select count(*) from r where exists (select 1 from auth.identities i where i.user_id = r.id and i.provider = 'google')) as comptes_google,
  (select count(*) from public.profiles where is_echo) as echos,
  (select count(*) from public.duels x, today where x.created_at >= today.t and not exists (select 1 from public.profiles p where p.id = x.challenger and p.is_echo)) as defis_lances_aujourdhui,
  (select count(*) from public.scores s, today where s.day = to_char(now() at time zone 'Europe/Brussels', 'YYYYMMDD')::int and not exists (select 1 from public.profiles p where p.id = s.user_id and p.is_echo)) as joueurs_defi_du_jour,
  (select count(*) from public.messages m, today where m.created_at >= today.t and not exists (select 1 from public.profiles p where p.id = m.user_id and p.is_echo)) as messages_guilde_aujourdhui,
  (select count(*) from public.dms d, today where d.created_at >= today.t and not exists (select 1 from public.profiles p where p.id = d.sender and p.is_echo)) as messages_prives_aujourdhui,
  (select count(*) from public.friends where status = 'ok') as amities;

create or replace view fondateur.par_jour as
with days as (select generate_series(0, 29) as n),
     d as (select ((now() at time zone 'Europe/Brussels')::date - n) as jour from days)
select to_char(d.jour, 'DD/MM/YYYY') as jour,
  (select count(*) from auth.users u join public.profiles p on p.id = u.id where not p.is_echo and (u.created_at at time zone 'Europe/Brussels')::date = d.jour) as nouveaux_joueurs,
  (select count(*) from public.scores s join public.profiles p on p.id = s.user_id where not p.is_echo and s.day = to_char(d.jour, 'YYYYMMDD')::int) as joueurs_defi_du_jour,
  (select count(*) from public.duels x join public.profiles p on p.id = x.challenger where not p.is_echo and (x.created_at at time zone 'Europe/Brussels')::date = d.jour) as defis_lances,
  (select count(*) from public.messages m join public.profiles p on p.id = m.user_id where not p.is_echo and (m.created_at at time zone 'Europe/Brussels')::date = d.jour) as messages_guilde
from d order by d.jour desc;

create or replace view fondateur.guildes as
select g.name as guilde,
  (select count(*) from public.profiles p where p.guild_id = g.id and not p.is_echo) as vrais_membres,
  (select count(*) from public.profiles p where p.guild_id = g.id and p.is_echo) as echos,
  (select p.name || case when p.is_echo then ' (Écho)' else '' end from public.profiles p where p.guild_id = g.id and p.guild_role = 2 limit 1) as etoile_polaire,
  coalesce((select s.lit from public.guild_stats s where s.guild_id = g.id and s.week = to_char(now() at time zone 'Europe/Brussels', 'IYYY')::int * 100 + to_char(now() at time zone 'Europe/Brussels', 'IW')::int), 0) as etoiles_cette_semaine,
  g.motto as devise
from public.guilds g order by vrais_membres desc, etoiles_cette_semaine desc;

-- Modération : derniers messages de guilde écrits par de vrais joueurs (les messages privés restent privés)
create or replace view fondateur.messages_guilde as
select to_char(m.created_at at time zone 'Europe/Brussels', 'DD/MM HH24:MI') as quand, g.name as guilde, m.name as auteur, m.body as message
from public.messages m join public.guilds g on g.id = m.guild_id join public.profiles p on p.id = m.user_id
where not p.is_echo order by m.created_at desc limit 200;

revoke all on all tables in schema fondateur from public, anon, authenticated;
