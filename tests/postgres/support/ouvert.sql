-- Socle de remplacement d'un hébergeur qui ouvre par défaut tout nouvel objet.
-- Les rôles `anon`, `authenticated` et `service_role` sont créés par le lanceur.

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}',
  email_confirmed_at timestamptz default now(),
  banned_until timestamptz,
  deleted_at timestamptz
);

create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token text,
  not_after timestamptz
);

create function auth.uid() returns uuid
language sql stable
as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

grant usage on schema public to anon, authenticated, service_role;

-- Mode « ouvert » : tout nouvel objet est accessible aux clients tant que la
-- migration ne le retire pas. Un `revoke` oublié devient alors visible.
select :'mode' = 'ouvert' as ouvert \gset
\if :ouvert
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on functions to anon, authenticated, service_role;
\endif
