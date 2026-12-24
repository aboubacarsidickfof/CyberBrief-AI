-- Phase 9 : e-mails d'alerte.
-- À appliquer avant de déployer le code correspondant.

-- Personne n'a encore choisi de recevoir des e-mails : désactivés pour tous.
alter table public.user_preferences alter column email_notifications set default false;
update public.user_preferences set email_notifications = false where email_notifications;

-- Date d'activation : les notifications antérieures ne sont jamais envoyées.
alter table public.user_preferences add column email_since timestamptz;

create or replace function public.track_email_activation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.email_notifications then
    new.email_since := null;
  elsif tg_op = 'INSERT' or not old.email_notifications then
    new.email_since := now();
  else
    new.email_since := old.email_since;
  end if;

  return new;
end;
$$;

revoke all on function public.track_email_activation() from public, anon, authenticated;

create trigger user_preferences_track_email_activation
before insert or update on public.user_preferences
for each row execute function public.track_email_activation();

-- Tables du serveur : aucune politique, aucun droit pour les clients.
create table public.email_unsubscribe_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token uuid not null unique default gen_random_uuid()
);

create table public.alert_emails (
  -- Sert de clé d'idempotence auprès du service d'envoi.
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'sending'
    check (status in ('sending', 'sent', 'rejected', 'abandoned')),
  attempts integer not null default 1,
  created_at timestamptz not null default now(),
  claimed_at timestamptz not null default now()
);

create index alert_emails_user_id_idx on public.alert_emails (user_id);
create index alert_emails_sending_idx on public.alert_emails (claimed_at) where status = 'sending';

create table public.alert_email_items (
  notification_id uuid primary key references public.notifications (id) on delete cascade,
  email_id uuid not null references public.alert_emails (id) on delete cascade
);

create index alert_email_items_email_id_idx on public.alert_email_items (email_id);

alter table public.email_unsubscribe_tokens enable row level security;
alter table public.alert_emails enable row level security;
alter table public.alert_email_items enable row level security;
revoke all on public.email_unsubscribe_tokens from anon, authenticated;
revoke all on public.alert_emails from anon, authenticated;
revoke all on public.alert_email_items from anon, authenticated;

-- Notifications qu'un lecteur a le droit de recevoir par e-mail à cet instant.
create or replace function public.alert_email_candidates()
returns table (
  notification_id uuid,
  user_id uuid,
  article_id uuid,
  alert_name text,
  notified_at timestamptz,
  frequency public.alert_frequency,
  email text
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.user_id, n.article_id, n.body, n.created_at, p.alert_frequency, u.email::text
  from public.notifications n
  join public.user_preferences p on p.user_id = n.user_id
  join auth.users u on u.id = n.user_id
  join public.articles a on a.id = n.article_id
  left join public.user_roles r on r.user_id = n.user_id
  where p.email_notifications
    and n.created_at >= p.email_since
    and n.type = 'new_article'
    and n.read_at is null
    and a.status = 'published'
    and (not a.is_premium or r.role in ('pro', 'business', 'admin'))
    and u.email is not null
    and u.email_confirmed_at is not null
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until < now());
$$;

revoke all on function public.alert_email_candidates() from public, anon, authenticated;

-- Réserve les e-mails à envoyer. Les lots restés sans réponse sont rendus avec
-- le même identifiant, tant que la clé d'idempotence protège d'un doublon.
create or replace function public.claim_alert_emails(
  p_limit integer default 20,
  p_now timestamptz default now()
)
returns table (
  email_id uuid,
  email text,
  locale text,
  unsubscribe_token uuid,
  total bigint,
  articles jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  paris timestamp := (p_now at time zone 'Europe/Paris') - interval '8 hours';
  daily_slot timestamptz :=
    (date_trunc('day', paris) + interval '8 hours') at time zone 'Europe/Paris';
  weekly_slot timestamptz :=
    (date_trunc('week', paris) + interval '8 hours') at time zone 'Europe/Paris';
  claimed uuid[];
begin
  -- Deux passages simultanés ne réservent pas les mêmes notifications.
  perform pg_advisory_xact_lock(hashtext('claim_alert_emails'));

  delete from public.alert_emails e
  where e.status <> 'sending' and e.created_at < p_now - interval '90 days';

  update public.alert_emails e set status = 'abandoned'
  where e.status = 'sending' and e.created_at < p_now - interval '23 hours';

  with retried as (
    update public.alert_emails e
    set claimed_at = p_now, attempts = e.attempts + 1
    where e.id in (
      select s.id from public.alert_emails s
      where s.status = 'sending' and s.claimed_at < p_now - interval '10 minutes'
      order by s.created_at
      limit p_limit
    )
    returning e.id
  )
  select coalesce(array_agg(r.id), '{}') into claimed from retried r;

  with due as (
    select c.notification_id, c.user_id, c.notified_at
    from public.alert_email_candidates() c
    where not exists (
        select 1 from public.alert_email_items i where i.notification_id = c.notification_id
      )
      and c.notified_at >= p_now - interval '14 days'
      and c.notified_at < case c.frequency
        when 'instant' then p_now
        when 'daily' then daily_slot
        else weekly_slot
      end
  ), readers as (
    select d.user_id, gen_random_uuid() as id
    from due d
    group by d.user_id
    order by min(d.notified_at)
    limit greatest(p_limit - cardinality(claimed), 0)
  ), created as (
    insert into public.alert_emails (id, user_id, created_at, claimed_at)
    select r.id, r.user_id, p_now, p_now from readers r
    returning alert_emails.id, alert_emails.user_id
  ), attached as (
    insert into public.alert_email_items (notification_id, email_id)
    select d.notification_id, c.id from due d join created c on c.user_id = d.user_id
    returning alert_email_items.email_id
  )
  select claimed || coalesce(array_agg(distinct a.email_id), '{}') into claimed from attached a;

  insert into public.email_unsubscribe_tokens (user_id)
  select e.user_id from public.alert_emails e where e.id = any(claimed)
  on conflict do nothing;

  -- Plus rien à envoyer : tout a été lu, dépublié ou désactivé entre-temps.
  update public.alert_emails e set status = 'abandoned'
  where e.id = any(claimed)
    and not exists (
      select 1
      from public.alert_email_items i
      join public.alert_email_candidates() c on c.notification_id = i.notification_id
      where i.email_id = e.id
    );

  return query
  select e.id, min(c.email), coalesce(min(p.locale), 'fr'), t.token, count(*),
    jsonb_agg(
      jsonb_build_object(
        'slug', a.slug,
        'title', coalesce(nullif(btrim(tr.title), ''), a.title),
        'criticality', a.criticality,
        'alert', c.alert_name
      )
      order by c.notified_at desc, a.id
    )
  from public.alert_emails e
  join public.email_unsubscribe_tokens t on t.user_id = e.user_id
  join public.alert_email_items i on i.email_id = e.id
  join public.alert_email_candidates() c on c.notification_id = i.notification_id
  join public.articles a on a.id = c.article_id
  left join public.profiles p on p.id = e.user_id
  left join public.article_translations tr
    on tr.article_id = a.id and tr.locale = p.locale and tr.status = 'published'
  where e.id = any(claimed) and e.status = 'sending'
  group by e.id, t.token
  order by e.created_at;
end;
$$;

revoke all on function public.claim_alert_emails(integer, timestamptz)
from public, anon, authenticated;
grant execute on function public.claim_alert_emails(integer, timestamptz) to service_role;

-- Issue d'un envoi. `released` : le service a refusé sans rien envoyer.
create or replace function public.finish_alert_email(p_email_id uuid, p_outcome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_outcome = 'released' then
    -- Un lot déjà tenté garde sa clé : une tentative précédente a pu aboutir.
    delete from public.alert_emails where id = p_email_id and status = 'sending' and attempts = 1;
  elsif p_outcome in ('sent', 'rejected') then
    update public.alert_emails set status = p_outcome
    where id = p_email_id and status = 'sending';
  else
    raise exception 'unknown_outcome';
  end if;
end;
$$;

revoke all on function public.finish_alert_email(uuid, text) from public, anon, authenticated;
grant execute on function public.finish_alert_email(uuid, text) to service_role;

-- Désinscription sans connexion. Retourne `false` pour un jeton inconnu.
create or replace function public.unsubscribe_alert_emails(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.user_preferences p set email_notifications = false
  from public.email_unsubscribe_tokens t
  where t.token = p_token and p.user_id = t.user_id;

  return found;
end;
$$;

revoke all on function public.unsubscribe_alert_emails(uuid) from public, anon, authenticated;
grant execute on function public.unsubscribe_alert_emails(uuid) to service_role;
