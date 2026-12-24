-- Phase 11 : limitation des abus.
-- À appliquer après 20261224220000 et avant de déployer le code correspondant.

-- Table du serveur : aucune politique, aucun droit pour les clients.
create table public.rate_limits (
  -- Empreinte de l'action et du visiteur ; ni adresse IP ni e-mail en clair.
  key text primary key,
  hits integer not null default 0,
  expires_at timestamptz not null
);

create index rate_limits_expires_at_idx on public.rate_limits (expires_at);

alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- Compte un essai dans toutes les limites, ou dans aucune si l'une est atteinte.
-- Retourne 0 s'il est permis, sinon le nombre de secondes à attendre.
create or replace function public.take_rate_limit(
  p_keys text[],
  p_limits integer[],
  p_seconds integer[],
  p_now timestamptz default clock_timestamp()
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rule record;
  used integer;
  until timestamptz;
  wait_until timestamptz;
begin
  delete from public.rate_limits
  where key in (
    select r.key from public.rate_limits r
    where r.expires_at <= p_now and r.key <> all(p_keys)
    limit 100
    for update skip locked
  );

  -- Même ordre pour tous les appels : deux essais simultanés s'attendent sans se bloquer.
  for rule in
    select * from unnest(p_keys, p_limits, p_seconds) as t (key, max_hits, seconds) order by t.key
  loop
    insert into public.rate_limits as r (key, expires_at)
    values (rule.key, p_now + make_interval(secs => rule.seconds))
    on conflict (key) do update set
      hits = case when r.expires_at <= p_now then 0 else r.hits end,
      expires_at = case when r.expires_at <= p_now then excluded.expires_at else r.expires_at end
    returning r.hits, r.expires_at into used, until;

    if used >= rule.max_hits then
      wait_until := greatest(wait_until, until);
    end if;
  end loop;

  if wait_until is not null then
    return greatest(ceil(extract(epoch from wait_until - p_now)), 1)::integer;
  end if;

  update public.rate_limits set hits = hits + 1 where key = any(p_keys);
  return 0;
end;
$$;

-- Rend un essai qui ne devait pas compter, comme une connexion réussie.
create or replace function public.release_rate_limit(p_keys text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.rate_limits where key = any(p_keys) order by key for update;
  update public.rate_limits set hits = greatest(hits - 1, 0) where key = any(p_keys);
end;
$$;

revoke all on function public.take_rate_limit(text[], integer[], integer[], timestamptz)
from public, anon, authenticated;
revoke all on function public.release_rate_limit(text[]) from public, anon, authenticated;
grant execute on function public.take_rate_limit(text[], integer[], integer[], timestamptz)
to service_role;
grant execute on function public.release_rate_limit(text[]) to service_role;
