-- Midas Brawl : filtre des pseudos grossiers, côté serveur.
-- Fichier écrit par tools/filtre-sql.mjs (dépôt midas-brawl) : mêmes règles que le jeu.
-- Un pseudo grossier devient « Aventurier ». Aucune ligne n'est modifiée ici : les
-- noms déjà enregistrés sont filtrés à l'affichage.
create or replace function public.midas_squeeze(s text) returns text
language sql immutable as $$ select regexp_replace(s, '(.)\1+', '\1', 'g') $$;

create or replace function public.midas_is_rude(n text) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  flat text := regexp_replace(normalize(coalesce(n, ''), NFD), '[\u0300-\u036f]', '', 'g');
  leet_from text[] := array['0134578', '0134578', ''];
  leet_to text[] := array['oieastb', 'oleastb', ''];
  base text; s text; j text; x text; t text;
begin
  foreach base in array array[flat, regexp_replace(flat, '([a-z])([A-Z])', '\1 \2', 'g')] loop
    for i in 1..3 loop
      s := btrim(regexp_replace(translate(lower(base), leet_from[i], leet_to[i]), '[^a-z]+', ' ', 'g'));
      if s ~ '(nigger|nigga|faggot)|(^| )(kkk|ss)( |$)' then return true; end if;
      x := regexp_replace(midas_squeeze(s), 'pique? nique', ' ', 'g');
      j := midas_squeeze(replace(s, ' ', ''));
      foreach t in array array[x, regexp_replace(regexp_replace(x, '(^| )x+', '\1', 'g'), 'x+( |$)', '\1', 'g'),
        case when s ~ '^[a-z]( [a-z])+$' then j else '' end] loop
        if t ~ '(^| )(con|cons|cone|cones|cul|culs|pute|putes|puta|putas|ptn|pd|pds|pede|pedes|fdp|ntm|nique|niquer|niker|suce|suceur|suceuse|bite|bites|teub|zob|couilon|batard|batards|salope|salopes|merde|merdes|merdeux|foutre|tapete|gouine|youpin|youpins|bicot|bougnoule|bamboula|negre|negres|negro|negros|negrese|mongolien|pedo|pedos|porn|porno|sex|sexe|penis|vagin|nazi|nazis|daesh|violeur|viol|shit|shity|cunt|slut|whore|pusy|fag|rapist)( |$)'
          or t ~ '(encul|conard|conas|putain|salopard|salaud|petase|poufias|trouduc|enfoire|branleur|branleuse|branlet|couile|niquetamer|niketamer|emerd|bougnoul|tarlouz|pedophil|hitler|fuck|bitch|ashole|bulshit|motherfuck)' then return true; end if;
      end loop;
      if j ~ '(tagueule|filsdepute|niquetamere|nikzebi|salearabe|salejuif)' then return true; end if;
    end loop;
  end loop;
  return false;
end $$;

create or replace function public.midas_clean_name(n text) returns text
language sql immutable set search_path = public as $$
  select case when c is null or midas_is_rude(c) then 'Aventurier' else c end
  from (select nullif(left(btrim(regexp_replace(coalesce(n, ''), '[^[:alnum:] _''.-]', '', 'g')), 16), '') as c) z
$$;

-- Classement public : même fonction qu'avant, noms filtrés.
create or replace function public.midas_top(p_limit int default 50) returns table (pos bigint, name text, pts int, played int, wins int)
language sql stable security definer set search_path = public as $$
  select t.pos, midas_clean_name(t.name), t.pts, t.played, t.wins from (
    select rank() over (order by m.pts desc) as pos, m.name, m.pts, m.played, m.wins, m.updated_at
    from midas_players m where m.played > 0
    order by m.pts desc, m.updated_at asc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)) t
  order by t.pts desc, t.updated_at asc
$$;

-- Défi du jour : même fonction qu'avant, noms filtrés.
create or replace function public.midas_daily_view(p_player bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'day', midas_today(),
    'me', (select jsonb_build_object('best', d.best, 'tries', d.tries,
      'pos', (select count(*) + 1 from midas_daily o where o.day = d.day and (o.best > d.best or (o.best = d.best and o.updated_at < d.updated_at))))
      from midas_daily d where d.day = midas_today() and d.player_id = p_player),
    'total', (select count(*) from midas_daily where day = midas_today()),
    'top', coalesce((select jsonb_agg(jsonb_build_object('name', midas_clean_name(p.name), 'best', t.best) order by t.best desc, t.updated_at)
      from (select * from midas_daily where day = midas_today() order by best desc, updated_at limit 10) t join midas_players p on p.id = t.player_id), '[]'::jsonb))
$$;
