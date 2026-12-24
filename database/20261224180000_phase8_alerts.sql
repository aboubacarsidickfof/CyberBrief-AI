-- =============================================================================
-- CyberBrief AI — Phase 8 : alertes sur le site
--
-- À appliquer AVANT de déployer le code : la publication appelle
-- `notify_article_alerts`.
-- =============================================================================

-- Les notifications révèlent les sujets suivis : propriétaire uniquement.
drop policy if exists notifications_select_admin on public.notifications;

-- Un client écrit directement dans cette table : tailles bornées.
alter table public.alerts
  add constraint alerts_keywords_size check (
    cardinality(keywords) <= 10 and char_length(array_to_string(keywords, ',')) <= 600
  ),
  add constraint alerts_categories_size check (cardinality(category_ids) <= 50);

-- Limite par compte, en pause comprises. À garder égale à ALERT_LIMITS
-- (src/lib/validation/alerts.ts).
create function public.enforce_alert_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_role public.user_role;
  allowed integer;
begin
  -- Le verrou empêche deux créations simultanées de dépasser la limite.
  select role into account_role
  from public.user_roles
  where user_id = new.user_id
  for update;

  allowed := case when account_role in ('pro', 'business', 'admin') then 20 else 3 end;

  if (select count(*) from public.alerts where user_id = new.user_id) >= allowed then
    raise exception 'alert_limit_reached' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_alert_limit() from public, anon, authenticated;

create trigger alerts_enforce_limit
before insert on public.alerts
for each row execute function public.enforce_alert_limit();

-- Un envoi par article, quoi qu'il devienne ensuite. Serveur uniquement.
create table public.article_alert_runs (
  article_id uuid primary key references public.articles (id) on delete cascade,
  sent_at timestamptz not null default now()
);

alter table public.article_alert_runs enable row level security;
revoke all on public.article_alert_runs from anon, authenticated;
grant select, insert, delete on public.article_alert_runs to service_role;

-- « Écoles : l'hôpital » devient « ecoles l hopital », entouré d'espaces.
create function public.alert_text(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select ' ' || btrim(regexp_replace(
    lower(regexp_replace(normalize(coalesce(p_text, ''), NFD), '[\u0300-\u036f]', '', 'g')),
    '[^[:alnum:]]+', ' ', 'g'
  )) || ' ';
$$;

revoke all on function public.alert_text(text) from public, anon, authenticated;
grant execute on function public.alert_text(text) to service_role;

-- Prévient les lecteurs dont une alerte correspond à l'article publié.
create function public.notify_article_alerts(p_article_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  article record;
  article_text text;
  sent integer;
begin
  select id, title, summary, criticality, is_premium, published_at into article
  from public.articles
  where id = p_article_id and status = 'published';

  if not found then
    return 0;
  end if;

  insert into public.article_alert_runs (article_id)
  values (p_article_id)
  on conflict do nothing;

  if not found then
    return 0;
  end if;

  delete from public.notifications where created_at < now() - interval '90 days';

  article_text := public.alert_text(article.title || ' ' || coalesce(article.summary, ''));

  insert into public.notifications (user_id, type, title, body, article_id)
  select distinct on (a.user_id)
    a.user_id, 'new_article', left(article.title, 200), a.name, article.id
  from public.alerts a
  left join public.user_roles r on r.user_id = a.user_id
  where a.is_active
    and a.created_at <= article.published_at
    and (not article.is_premium or r.role in ('pro', 'business', 'admin'))
    and (
      cardinality(a.category_ids) > 0
      or cardinality(a.keywords) > 0
      or a.min_criticality is not null
    )
    and (a.min_criticality is null or article.criticality >= a.min_criticality)
    and (cardinality(a.category_ids) = 0 or exists (
      select 1
      from public.article_categories ac
      join public.categories c on c.id = ac.category_id
      where ac.article_id = article.id and c.is_active and c.id = any(a.category_ids)
    ))
    and (cardinality(a.keywords) = 0 or exists (
      select 1
      from unnest(a.keywords) as keyword
      where btrim(public.alert_text(keyword)) <> ''
        and position(public.alert_text(keyword) in article_text) > 0
    ))
  order by a.user_id, a.created_at, a.id;

  get diagnostics sent = row_count;
  return sent;
end;
$$;

revoke all on function public.notify_article_alerts(uuid) from public, anon, authenticated;
grant execute on function public.notify_article_alerts(uuid) to service_role;
