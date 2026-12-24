-- Phase 7, tranche 3 — ajouts (traductions complètes, liste des utilisateurs).
-- À appliquer AVANT 20261224160100_phase7_deep_analysis_lockdown.sql.

-- Faits et hypothèses n'étaient pas traduisibles.
alter table public.article_translations
  add column confirmed_facts text[] not null default '{}',
  add column hypotheses text[] not null default '{}',
  -- Empreinte du texte français relu : détecte une traduction à revoir.
  add column source_fingerprint text check (source_fingerprint ~ '^[0-9a-f]{64}$');

-- Les traductions IA sont comptées dans le plafond mensuel comme les analyses.
alter type public.ai_analysis_level add value if not exists 'translation';

-- L'e-mail se trouve dans `auth.users`, inaccessible aux clients. La fonction
-- vérifie elle-même le rôle : `security definer` contourne la RLS.
create function public.admin_list_users(
  p_search text default null,
  p_role public.user_role default null,
  p_user_id uuid default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  email text,
  display_name text,
  role public.user_role,
  role_updated_at timestamptz,
  created_at timestamptz,
  total bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    u.id,
    u.email::text,
    p.display_name,
    r.role,
    r.updated_at,
    p.created_at,
    count(*) over ()
  from auth.users u
  join public.user_roles r on r.user_id = u.id
  left join public.profiles p on p.id = u.id
  where (p_user_id is null or u.id = p_user_id)
    and (p_role is null or r.role = p_role)
    and (
      p_search is null
      or position(lower(p_search) in lower(coalesce(u.email::text, ''))) > 0
      or position(lower(p_search) in lower(coalesce(p.display_name, ''))) > 0
    )
  order by p.created_at desc nulls last, u.id
  limit least(greatest(p_limit, 1), 100)
  offset greatest(p_offset, 0);
end;
$$;

revoke all on function public.admin_list_users(text, public.user_role, uuid, integer, integer)
from public, anon, authenticated;
grant execute on function public.admin_list_users(text, public.user_role, uuid, integer, integer)
to authenticated;
