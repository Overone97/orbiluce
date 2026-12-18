-- Lancement : index pour les requêtes les plus fréquentes quand beaucoup de joueurs arrivent
create index if not exists scores_day_best on public.scores (day, best desc);
create index if not exists profiles_guild on public.profiles (guild_id) where guild_id is not null;
create index if not exists guild_stats_week on public.guild_stats (week);
