-- Phase 10 : notifications sur l'appareil.
-- À appliquer après 20261224210000 et avant de déployer le code correspondant.

-- Tables du serveur : aucune politique, aucun droit pour les clients.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Session de connexion : sa fin arrête les envois vers cet appareil.
  session_id uuid not null,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) <= 1000),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

create table public.push_messages (
  -- Sert d'étiquette sur l'appareil : une reprise remplace, sans s'ajouter.
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  status text not null default 'sending'
    check (status in ('sending', 'sent', 'rejected', 'abandoned')),
  attempts integer not null default 1,
  created_at timestamptz not null default now(),
  claimed_at timestamptz not null default now()
);

create index push_messages_subscription_id_idx on public.push_messages (subscription_id);

create table public.push_message_items (
  message_id uuid not null references public.push_messages (id) on delete cascade,
  notification_id uuid not null references public.notifications (id) on delete cascade,
  primary key (message_id, notification_id)
);

create index push_message_items_notification_id_idx
on public.push_message_items (notification_id);

alter table public.push_subscriptions enable row level security;
alter table public.push_messages enable row level security;
alter table public.push_message_items enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.push_messages from anon, authenticated;
revoke all on public.push_message_items from anon, authenticated;

-- Active un appareil. Le serveur a vérifié la session et l'adresse d'envoi.
create or replace function public.save_push_subscription(
  p_user_id uuid,
  p_session_id uuid,
  p_endpoint text,
  p_p256dh text,
  p_auth text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('push_subscription'), hashtext(p_user_id::text));

  -- Autre compte ou nouvelle connexion : rien de ce qui précède ne doit partir.
  delete from public.push_subscriptions s
  where s.endpoint = p_endpoint and (s.user_id <> p_user_id or s.session_id <> p_session_id);

  insert into public.push_subscriptions (user_id, session_id, endpoint, p256dh, auth)
  values (p_user_id, p_session_id, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth;

  delete from public.push_subscriptions s
  where s.id in (
    select o.id from public.push_subscriptions o
    where o.user_id = p_user_id
    order by o.endpoint = p_endpoint desc, o.created_at desc
    offset 10
  );
end;
$$;

create or replace function public.has_push_subscription(
  p_user_id uuid,
  p_session_id uuid,
  p_endpoint text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.push_subscriptions s
    where s.user_id = p_user_id and s.session_id = p_session_id and s.endpoint = p_endpoint
  );
$$;

create or replace function public.delete_push_subscription(p_user_id uuid, p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where user_id = p_user_id and endpoint = p_endpoint;
$$;

-- Notifications qu'un appareil a le droit de recevoir à cet instant.
create or replace function public.push_candidates(p_now timestamptz)
returns table (
  subscription_id uuid,
  notification_id uuid,
  article_id uuid,
  alert_name text,
  notified_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, n.id, n.article_id, n.body, n.created_at
  from public.push_subscriptions s
  join auth.sessions session on session.id = s.session_id and session.user_id = s.user_id
  join auth.users u on u.id = s.user_id
  join public.notifications n on n.user_id = s.user_id
  join public.articles a on a.id = n.article_id
  left join public.user_roles r on r.user_id = s.user_id
  where (session.not_after is null or session.not_after > p_now)
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until < p_now)
    and n.type = 'new_article'
    and n.read_at is null
    and n.created_at >= s.created_at
    and n.created_at > p_now - interval '24 hours'
    and a.status = 'published'
    and (not a.is_premium or r.role in ('pro', 'business', 'admin'));
$$;

-- Réserve les prochaines notifications, une par appareil. Les envois restés
-- sans réponse passent après les nouveaux : un service en panne ne bloque rien.
create or replace function public.claim_push_messages(
  p_limit integer default 50,
  p_now timestamptz default now()
)
returns table (
  message_id uuid,
  endpoint text,
  p256dh text,
  auth text,
  locale text,
  total bigint,
  articles jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed uuid[];
  retried uuid[];
begin
  perform pg_advisory_xact_lock(hashtext('claim_push_messages'));

  delete from public.push_subscriptions s
  where not exists (
    select 1 from auth.sessions session
    where session.id = s.session_id
      and session.user_id = s.user_id
      and (session.not_after is null or session.not_after > p_now)
  );
  delete from public.push_messages m where m.created_at < p_now - interval '2 days';

  with due as (
    select c.subscription_id, c.notification_id, c.notified_at
    from public.push_candidates(p_now) c
    where not exists (
      select 1
      from public.push_message_items i
      join public.push_messages m on m.id = i.message_id
      where i.notification_id = c.notification_id and m.subscription_id = c.subscription_id
    )
  ), devices as (
    select d.subscription_id, gen_random_uuid() as id
    from due d
    group by d.subscription_id
    order by min(d.notified_at), d.subscription_id
    limit p_limit
  ), created as (
    insert into public.push_messages (id, subscription_id, created_at, claimed_at)
    select v.id, v.subscription_id, p_now, p_now from devices v
    returning push_messages.id, push_messages.subscription_id
  ), attached as (
    insert into public.push_message_items (message_id, notification_id)
    select c.id, d.notification_id
    from due d join created c on c.subscription_id = d.subscription_id
    returning push_message_items.message_id
  )
  select coalesce(array_agg(distinct a.message_id), '{}') into claimed from attached a;

  with again as (
    update public.push_messages m
    set claimed_at = p_now, attempts = m.attempts + 1
    where m.id in (
      select w.id from public.push_messages w
      where w.status = 'sending' and w.claimed_at < p_now - interval '10 minutes'
      order by w.claimed_at
      limit greatest(p_limit - cardinality(claimed), 0)
    )
    returning m.id
  )
  select coalesce(array_agg(g.id), '{}') into retried from again g;

  claimed := claimed || retried;

  -- Tout a été lu, dépublié ou est devenu trop ancien entre-temps.
  update public.push_messages m set status = 'abandoned'
  where m.id = any(claimed)
    and not exists (
      select 1
      from public.push_message_items i
      join public.push_candidates(p_now) c
        on c.notification_id = i.notification_id and c.subscription_id = m.subscription_id
      where i.message_id = m.id
    );

  return query
  select m.id, s.endpoint, s.p256dh, s.auth, coalesce(p.locale, 'fr'), count(*),
    jsonb_agg(
      jsonb_build_object(
        'slug', a.slug,
        'title', coalesce(nullif(btrim(tr.title), ''), a.title),
        'alert', c.alert_name
      )
      order by a.criticality desc nulls last, c.notified_at desc, a.id
    )
  from public.push_messages m
  join public.push_subscriptions s on s.id = m.subscription_id
  join public.push_message_items i on i.message_id = m.id
  join public.push_candidates(p_now) c
    on c.notification_id = i.notification_id and c.subscription_id = s.id
  join public.articles a on a.id = c.article_id
  left join public.profiles p on p.id = s.user_id
  left join public.article_translations tr
    on tr.article_id = a.id and tr.locale = p.locale and tr.status = 'published'
  where m.id = any(claimed) and m.status = 'sending'
  group by m.id, s.id, p.locale
  order by m.attempts, m.created_at, m.id;
end;
$$;

-- Issue d'un envoi. `released` : rien n'est parti. `gone` : appareil disparu.
create or replace function public.finish_push_message(p_message_id uuid, p_outcome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_outcome = 'released' then
    delete from public.push_messages
    where id = p_message_id and status = 'sending' and attempts = 1;
  elsif p_outcome = 'gone' then
    delete from public.push_subscriptions s
    using public.push_messages m
    where m.id = p_message_id and s.id = m.subscription_id;
  elsif p_outcome in ('sent', 'rejected') then
    update public.push_messages set status = p_outcome
    where id = p_message_id and status = 'sending';
  else
    raise exception 'unknown_outcome';
  end if;
end;
$$;

revoke all on function public.save_push_subscription(uuid, uuid, text, text, text)
from public, anon, authenticated;
revoke all on function public.has_push_subscription(uuid, uuid, text)
from public, anon, authenticated;
revoke all on function public.delete_push_subscription(uuid, text)
from public, anon, authenticated;
revoke all on function public.push_candidates(timestamptz) from public, anon, authenticated;
revoke all on function public.claim_push_messages(integer, timestamptz)
from public, anon, authenticated;
revoke all on function public.finish_push_message(uuid, text) from public, anon, authenticated;

grant execute on function public.save_push_subscription(uuid, uuid, text, text, text)
to service_role;
grant execute on function public.has_push_subscription(uuid, uuid, text) to service_role;
grant execute on function public.delete_push_subscription(uuid, text) to service_role;
grant execute on function public.claim_push_messages(integer, timestamptz) to service_role;
grant execute on function public.finish_push_message(uuid, text) to service_role;
