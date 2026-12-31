-- Les deux parties ne se mélangent jamais, côté serveur aussi.
-- Une partie normale ne porte jamais la clé d'une saison ; une partie de saison n'a ni skin, ni niveau de compte
create or replace function public.panda_save_garde() returns trigger language plpgsql set search_path = public as $$
begin if new.data ? 'sk' then raise exception 'sauvegarde' using errcode = '22023'; end if; return new; end $$;
create or replace function public.panda_season_garde() returns trigger language plpgsql set search_path = public as $$
begin
  if panda_int(new.data, 'cx', 1000000) > 0 or (jsonb_typeof(new.data -> 'skins') = 'array' and jsonb_array_length(new.data -> 'skins') > 1) then raise exception 'sauvegarde' using errcode = '22023'; end if;
  return new;
end $$;
revoke all on function public.panda_save_garde(), public.panda_season_garde() from public, anon, authenticated;
-- Ce qui est faussé, compté dans le journal (des nombres seulement), puis remis au départ. Les parties normales ne sont pas touchées
do $$ declare a int; b int; c int; d int;
begin
  select count(*), coalesce(max(stage), 0), count(*) filter (where faux) into a, c, d from panda_season_runs;
  select count(*) into b from panda_saves where data ? 'sk';
  raise notice 'parties de saison : %, étape la plus haute : %, douteuses : %, parties normales avec une clé de saison : %', a, c, d, b;
  delete from panda_season_runs where data ->> 'sk' is distinct from k or panda_int(data, 'cx', 1000000) > 0 or (jsonb_typeof(data -> 'skins') = 'array' and jsonb_array_length(data -> 'skins') > 1);
  get diagnostics b = row_count; raise notice 'parties de saison mélangées, remises au départ : %', b;
end $$;
drop trigger if exists panda_save_garde on public.panda_saves;
create trigger panda_save_garde before insert or update of data on public.panda_saves for each row execute function public.panda_save_garde();
drop trigger if exists panda_season_garde on public.panda_season_runs;
create trigger panda_season_garde before insert or update of data on public.panda_season_runs for each row execute function public.panda_season_garde();
