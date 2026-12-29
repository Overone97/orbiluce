-- Bamboo Brigade : « Supprimer mon compte ». Apple et Google demandent que le compte entier parte, pas seulement la partie.
-- Le compte de connexion est commun aux jeux du studio : il n'est effacé que si aucune table d'un autre jeu ne le connaît.
-- Cette migration n'efface rien elle-même : seul un joueur connecté peut effacer son propre compte.
create or replace function public.panda_account_end() returns text
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); c record; hit boolean; ban boolean;
begin
  if u is null then raise exception 'compte' using errcode = '42501'; end if;
  ban := panda_banned(u);
  perform panda_forget();
  if ban then return 'banni'; end if;               -- la suspension survit, sinon il suffirait d'effacer pour revenir
  for c in
    select format('%I.%I', n.nspname, r.relname) as t, quote_ident(a.attname) as col
    from pg_attribute a join pg_class r on r.oid = a.attrelid join pg_namespace n on n.oid = r.relnamespace
    where a.atttypid = 'uuid'::regtype and a.attnum > 0 and not a.attisdropped and r.relkind in ('r', 'p')
      and n.nspname not in ('auth', 'pg_catalog', 'information_schema') and r.relname not like 'panda\_%'
  loop
    begin
      execute format('select exists (select 1 from %s where %s = $1)', c.t, c.col) into hit using u;
    exception when insufficient_privilege then hit := true;   -- dans le doute, on garde
    end;
    if hit then return 'autre'; end if;
  end loop;
  delete from auth.users where id = u;
  return 'ok';
end $$;
revoke all on function public.panda_account_end() from public, anon;
grant execute on function public.panda_account_end() to authenticated;
