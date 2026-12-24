-- Accès des traitements de confiance (`service_role`) par des règles.
--
-- Le droit de contourner la RLS (`bypassrls`) dépend du serveur : un hébergeur
-- peut le refuser. Une règle par table donne le même accès partout. Toute
-- nouvelle table publique doit en recevoir une : `verify:postgres` le contrôle.
do $$
declare
  target text;
begin
  for target in
    select tablename from pg_catalog.pg_tables where schemaname = 'public' order by tablename
  loop
    execute format(
      'create policy service_access on public.%I for all to service_role using (true) with check (true)',
      target
    );
  end loop;
end;
$$;
