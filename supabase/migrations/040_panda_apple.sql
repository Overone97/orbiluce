-- Bamboo Brigade : un compte Apple compte comme relié (parrainage, saison classée), comme Google et Discord.
create or replace function public.panda_linked(u uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from auth.identities where user_id = u and provider in ('google', 'discord', 'apple')) $$;
