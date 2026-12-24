-- Socle de la base, appliqué avant les migrations.
--
-- Les règles d'accès s'appuient sur trois identités, choisies par le site à
-- chaque demande : `anon` (visiteur), `authenticated` (membre connecté) et
-- `service_role` (traitements de confiance). Ces rôles sont créés par
-- `scripts/setup-database.mjs`, car ils sont communs à tout le serveur.

revoke create on schema public from public;
grant usage on schema public to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

-- Aucun droit n'est donné sur ces deux tables : seules les fonctions
-- `security definer` des migrations les lisent.
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email))),
  raw_user_meta_data jsonb not null default '{}',
  email_confirmed_at timestamptz,
  banned_until timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index users_email_key on auth.users (email);

create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  not_after timestamptz
);
create index sessions_user_id_idx on auth.sessions (user_id);

-- Membre au nom duquel la demande est faite, ou null.
create function auth.uid() returns uuid
language sql stable
set search_path = ''
as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

revoke all on function auth.uid() from public;
grant execute on function auth.uid() to anon, authenticated, service_role;
