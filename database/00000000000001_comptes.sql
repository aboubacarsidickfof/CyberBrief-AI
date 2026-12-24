-- Comptes, sessions et mots de passe (bibliothèque Better Auth).
--
-- Un rôle à part, `cyberbrief_auth`, est seul à lire ces tables : ni un
-- visiteur, ni un membre, ni même `service_role` n'atteint les mots de passe.

alter table auth.users
  add column name text not null default '',
  add column image text,
  add column email_verified boolean not null default false,
  add column updated_at timestamptz not null default now();

alter table auth.sessions
  alter column not_after set not null,
  add column token text not null unique,
  add column updated_at timestamptz not null default now(),
  add column ip_address text,
  add column user_agent text;
create index sessions_not_after_idx on auth.sessions (not_after);

create table auth.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id text not null,
  provider_id text not null,
  -- Empreinte scrypt, jamais le mot de passe.
  password text,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, account_id)
);
create index accounts_user_id_idx on auth.accounts (user_id);

-- Liens de mot de passe oublié ; l'identifiant est enregistré sous forme d'empreinte.
create table auth.verifications (
  id uuid primary key default gen_random_uuid(),
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index verifications_identifier_idx on auth.verifications (identifier);

-- `email_confirmed_at` sert aux e-mails et aux alertes, `email_verified` à la connexion.
create function auth.sync_email_confirmation() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- La colonne qui vient de changer décide de l'autre.
  if tg_op = 'UPDATE' and new.email_confirmed_at is not distinct from old.email_confirmed_at then
    if new.email_verified is distinct from old.email_verified then
      new.email_confirmed_at := case when new.email_verified then now() end;
    end if;
  elsif tg_op = 'INSERT' and new.email_verified then
    new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  else
    new.email_verified := new.email_confirmed_at is not null;
  end if;

  return new;
end;
$$;

create trigger users_sync_email_confirmation
before insert or update on auth.users
for each row execute function auth.sync_email_confirmation();

-- Suspendre un compte : `update auth.users set banned_until = '2030-01-01' where email = '…'`.
create function auth.close_suspended_sessions() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.banned_until > now() then
    delete from auth.sessions where user_id = new.id;
  end if;

  return null;
end;
$$;

create trigger users_close_suspended_sessions
after update of banned_until on auth.users
for each row execute function auth.close_suspended_sessions();

create function auth.check_new_session() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from auth.users u where u.id = new.user_id and u.banned_until > now()) then
    raise exception 'account_suspended';
  end if;

  -- Une session expirée contient une adresse IP : elle n'a pas à rester.
  delete from auth.sessions where not_after < now();
  return new;
end;
$$;

create trigger sessions_check_new
before insert on auth.sessions
for each row execute function auth.check_new_session();

revoke all on function auth.sync_email_confirmation() from public;
revoke all on function auth.close_suspended_sessions() from public;
revoke all on function auth.check_new_session() from public;

grant usage on schema auth to cyberbrief_auth;
grant select, insert, update, delete
  on auth.users, auth.sessions, auth.accounts, auth.verifications
  to cyberbrief_auth;
