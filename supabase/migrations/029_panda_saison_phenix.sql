-- Bamboo Brigade : ouvre la première saison classée, la Saison du Phénix, jusqu'à la fin de janvier 2027 (feu vert d'Alan, 31 décembre 2026)
insert into public.panda_seasons (k, name, start_at, end_at, boss)
  values ('2027-01', 'Saison du Phénix', now(), '2027-02-01 00:00 Europe/Brussels', 'phenix') on conflict (k) do nothing;
