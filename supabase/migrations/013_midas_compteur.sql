-- Midas Brawl : compteur anonyme des parties (accord d'Alan le 23/12/2026).
-- Seulement des totaux par jour, mini-jeu et contexte (seul, amis, en ligne) :
-- aucune ligne par joueur ni par partie, aucun identifiant, aucune heure.
create table if not exists public.midas_compteur (
  jour date not null,
  jeu text not null check (jeu ~ '^[a-z0-9]{2,20}$'),
  contexte text not null check (contexte in ('seul', 'amis', 'enligne')),
  evenement text not null check (evenement in ('lancee', 'finie', 'passee', 'quittee', 'recommencee', 'choisie', 'combat', 'enchaine')),
  n int not null default 0,
  primary key (jour, jeu, contexte, evenement)
);
alter table public.midas_compteur enable row level security;
revoke all on public.midas_compteur from public, anon, authenticated;

-- Ajoute 1 au total du jour pour chaque mini-jeu cité. Bornes contre les abus :
-- 25 mini-jeux par appel, 80 mini-jeux différents par jour. L'appelant n'est jamais noté.
create or replace function public.midas_compter(p_evenement text, p_jeux text[], p_contexte text) returns void
language plpgsql security definer set search_path = public as $$
declare d date := midas_today();
begin
  if coalesce(cardinality(p_jeux), 0) not between 1 and 25 then raise exception 'jeux'; end if;
  insert into midas_compteur as c (jour, jeu, contexte, evenement, n)
    select d, j, p_contexte, p_evenement, 1 from (select distinct unnest(p_jeux) as j) x
    where exists (select 1 from midas_compteur o where o.jour = d and o.jeu = x.j)
       or (select count(distinct o.jeu) from midas_compteur o where o.jour = d) < 80
    order by j -- même ordre pour tous : pas d'interblocage
  on conflict (jour, jeu, contexte, evenement) do update set n = least(c.n + 1, 1000000000);
end $$;
revoke all on function public.midas_compter(text, text[], text) from public;
grant execute on function public.midas_compter(text, text[], text) to anon, authenticated;

-- Tableau du fondateur : un mini-jeu par ligne, sur les 30 derniers jours.
-- « abandonnees » = quittées, passées, ou page fermée avant la fin.
create schema if not exists fondateur;
create or replace view fondateur.midas_minijeux as
with noms (jeu, nom) as (values
  ('balai', 'Balai du Roi'), ('balles', 'Balles Rebondissantes'), ('banquise', 'Banquise d''Or'), ('bombes', 'Labyrinthe à Bombes'),
  ('caisses', 'Caisses en Folie'), ('cavale', 'La Grande Cavale'), ('coffres', 'Gardiens du Coffre'), ('compte', 'Compte les Trésors'),
  ('course', 'Course du Trésor'), ('dalles', 'Dalles d''Or'), ('encheres', 'Enchères de Midas'), ('grimpe', 'Mât de Cocagne'),
  ('memoire', 'Mémoire du Roi'), ('patate', 'Patate Dorée'), ('peinture', 'Peinture Dorée'), ('pluie', 'Pluie de Pièces'),
  ('pomme', 'Pomme Maudite'), ('poules', 'Poules d''Or'), ('reflexe', 'Réflexe Doré'), ('ring', 'Ring Tournant'),
  ('sculpture', 'Sculpture Vivante'), ('taupes', 'Tape-Taupes'), ('tondeuse', 'Tondeuse Royale'), ('traineau', 'Traîneau au Bord'),
  ('trone', 'Trône du Roi')),
t as (
  select jeu,
    coalesce(sum(n) filter (where evenement = 'lancee'), 0) as lancees,
    coalesce(sum(n) filter (where evenement = 'finie'), 0) as finies,
    coalesce(sum(n) filter (where evenement = 'passee'), 0) as passees,
    coalesce(sum(n) filter (where evenement = 'quittee'), 0) as quittees,
    coalesce(sum(n) filter (where evenement = 'recommencee'), 0) as recommencees,
    coalesce(sum(n) filter (where evenement = 'choisie'), 0) as choisies,
    coalesce(sum(n) filter (where evenement = 'combat'), 0) as combats,
    coalesce(sum(n) filter (where evenement = 'enchaine'), 0) as enchaines,
    coalesce(sum(n) filter (where evenement = 'lancee' and contexte = 'seul'), 0) as seul,
    coalesce(sum(n) filter (where evenement = 'lancee' and contexte = 'amis'), 0) as amis,
    coalesce(sum(n) filter (where evenement = 'lancee' and contexte = 'enligne'), 0) as enligne
  from public.midas_compteur where jour > public.midas_today() - 30 group by jeu)
select coalesce(noms.nom, t.jeu) as mini_jeu,
  t.lancees as manches_lancees,
  t.finies as manches_finies,
  greatest(t.lancees - t.finies - t.recommencees, 0) as abandonnees,
  round(100.0 * greatest(t.lancees - t.finies - t.recommencees, 0) / nullif(t.lancees, 0)) as pourcent_abandon,
  t.choisies as choisi_expres,
  t.recommencees as manches_recommencees,
  round(100.0 * t.enchaines / nullif(t.combats, 0)) as pourcent_combat_enchaine,
  t.quittees as dont_quittees, t.passees as dont_passees,
  greatest(t.lancees - t.finies - t.recommencees - t.quittees - t.passees, 0) as dont_page_fermee,
  t.seul as jouees_seul, t.amis as jouees_entre_amis, t.enligne as jouees_en_ligne
from t left join noms on noms.jeu = t.jeu
order by t.lancees desc, mini_jeu;

create or replace view fondateur.midas_parties_par_jour as
select to_char(jour, 'DD/MM/YYYY') as date,
  coalesce(sum(n) filter (where evenement = 'lancee'), 0) as manches_lancees,
  coalesce(sum(n) filter (where evenement = 'finie'), 0) as manches_finies,
  coalesce(sum(n) filter (where evenement = 'quittee'), 0) as manches_quittees,
  count(distinct jeu) as mini_jeux_differents
from public.midas_compteur group by jour order by jour desc;
revoke all on fondateur.midas_minijeux, fondateur.midas_parties_par_jour from public, anon, authenticated;
