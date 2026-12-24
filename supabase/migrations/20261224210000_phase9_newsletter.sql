-- Phase 9 : newsletter hebdomadaire.
-- À appliquer après 20261224200000 et avant de déployer le code correspondant.

-- Personne ne doit pouvoir confirmer une adresse à la place de son titulaire,
-- ni lire les jetons, même un administrateur.
drop policy newsletter_subscribers_update_admin on public.newsletter_subscribers;
revoke all on public.newsletter_subscribers from anon, authenticated;

alter table public.newsletter_subscribers
  add column confirmation_sent_at timestamptz,
  add column unsubscribe_token uuid not null unique default gen_random_uuid();

grant select (id, email, locale, status, confirmed_at, unsubscribed_at, created_at)
on public.newsletter_subscribers to authenticated;

-- Demandes récentes, pour limiter les abus. Aucune adresse en clair ; effacées après 24 heures.
create table public.newsletter_requests (
  id uuid primary key default gen_random_uuid(),
  visitor_hash text not null,
  email_sent boolean not null,
  created_at timestamptz not null default now()
);

create index newsletter_requests_created_at_idx on public.newsletter_requests (created_at);

create table public.newsletter_issues (
  id uuid primary key default gen_random_uuid(),
  -- Jeudi 8 h, heure de Paris.
  slot timestamptz not null unique,
  created_at timestamptz not null default now()
);

create table public.newsletter_issue_articles (
  issue_id uuid not null references public.newsletter_issues (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  position smallint not null,
  primary key (issue_id, article_id)
);

create index newsletter_issue_articles_article_id_idx
on public.newsletter_issue_articles (article_id);

create table public.newsletter_deliveries (
  -- Sert de clé d'idempotence auprès du service d'envoi.
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.newsletter_issues (id) on delete cascade,
  subscriber_id uuid not null references public.newsletter_subscribers (id) on delete cascade,
  status text not null default 'sending'
    check (status in ('sending', 'sent', 'rejected', 'abandoned')),
  attempts integer not null default 1,
  created_at timestamptz not null default now(),
  claimed_at timestamptz not null default now(),
  unique (issue_id, subscriber_id)
);

create index newsletter_deliveries_subscriber_id_idx
on public.newsletter_deliveries (subscriber_id);
create index newsletter_deliveries_created_at_idx on public.newsletter_deliveries (created_at);

alter table public.newsletter_requests enable row level security;
alter table public.newsletter_issues enable row level security;
alter table public.newsletter_issue_articles enable row level security;
alter table public.newsletter_deliveries enable row level security;
revoke all on public.newsletter_requests from anon, authenticated;
revoke all on public.newsletter_issues from anon, authenticated;
revoke all on public.newsletter_issue_articles from anon, authenticated;
revoke all on public.newsletter_deliveries from anon, authenticated;

-- Demande d'inscription. `send` : envoyer la confirmation ; `skip` : rien à
-- envoyer (déjà inscrit ou demande trop récente) ; `limited` : trop de demandes.
-- L'appelant ne doit pas révéler la différence entre `send` et `skip`.
create or replace function public.request_newsletter(
  p_email text,
  p_locale text,
  p_token_hash text,
  p_visitor_hash text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  subscriber public.newsletter_subscribers;
  must_send boolean;
begin
  perform pg_advisory_xact_lock(hashtext('request_newsletter'));

  delete from public.newsletter_requests r where r.created_at < now() - interval '24 hours';

  if (select count(*) from public.newsletter_requests r where r.visitor_hash = p_visitor_hash) >= 5
    or (select count(*) from public.newsletter_requests r where r.email_sent) >= 30
  then
    return 'limited';
  end if;

  select * into subscriber from public.newsletter_subscribers s where s.email = p_email;

  must_send := subscriber.id is null
    or (
      subscriber.status <> 'confirmed'
      and coalesce(subscriber.confirmation_sent_at < now() - interval '10 minutes', true)
    );

  insert into public.newsletter_requests (visitor_hash, email_sent)
  values (p_visitor_hash, must_send);

  if not must_send then
    return 'skip';
  end if;

  insert into public.newsletter_subscribers as s
    (email, locale, status, confirmation_token_hash, confirmation_sent_at)
  values (p_email, p_locale, 'pending', p_token_hash, now())
  on conflict (email) do update
  set locale = excluded.locale,
    status = 'pending',
    confirmation_token_hash = excluded.confirmation_token_hash,
    confirmation_sent_at = excluded.confirmation_sent_at;

  return 'send';
end;
$$;

-- L'e-mail de confirmation n'est pas parti : une nouvelle demande est permise aussitôt.
create or replace function public.release_newsletter_request(p_token_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.newsletter_subscribers set confirmation_sent_at = null
  where confirmation_token_hash = p_token_hash and status = 'pending';
$$;

-- Confirmation. Un second clic sur le même lien réussit aussi.
create or replace function public.confirm_newsletter(p_token_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.newsletter_subscribers
  set status = 'confirmed',
    confirmed_at = case when status = 'confirmed' then confirmed_at else now() end,
    unsubscribed_at = null
  where confirmation_token_hash = p_token_hash
    and (
      status = 'confirmed'
      or (status = 'pending' and confirmation_sent_at > now() - interval '48 hours')
    );

  return found;
end;
$$;

create or replace function public.unsubscribe_newsletter(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.newsletter_subscribers
  set status = 'unsubscribed',
    unsubscribed_at = coalesce(unsubscribed_at, now()),
    confirmation_token_hash = null
  where unsubscribe_token = p_token;

  return found;
end;
$$;

-- Réserve les prochains envois du dernier numéro, préparé s'il ne l'est pas.
-- `p_daily_limit` : envois au plus par 24 heures, pour laisser passer les
-- alertes et les confirmations.
create or replace function public.claim_newsletter(
  p_limit integer default 20,
  p_daily_limit integer default 70,
  p_now timestamptz default now()
)
returns table (
  delivery_id uuid,
  email text,
  locale text,
  unsubscribe_token uuid,
  articles jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- `week` commence le lundi : décalage de 3 jours et 8 heures pour le jeudi.
  current_slot timestamptz := (
    date_trunc('week', (p_now at time zone 'Europe/Paris') - interval '3 days 8 hours')
    + interval '3 days 8 hours'
  ) at time zone 'Europe/Paris';
  previous_slot timestamptz;
  current_issue uuid;
  allowed integer;
  claimed uuid[];
begin
  perform pg_advisory_xact_lock(hashtext('claim_newsletter'));

  -- Données devenues inutiles.
  delete from public.newsletter_subscribers s
  where (
      s.status = 'pending'
      and coalesce(s.confirmation_sent_at, s.updated_at) < p_now - interval '7 days'
    )
    or (s.status = 'unsubscribed' and s.unsubscribed_at < p_now - interval '30 days');
  delete from public.newsletter_issues i where i.slot < p_now - interval '90 days';
  delete from public.newsletter_requests r where r.created_at < p_now - interval '24 hours';

  select i.id into current_issue from public.newsletter_issues i where i.slot = current_slot;

  if current_issue is null then
    select max(i.slot) into previous_slot
    from public.newsletter_issues i where i.slot < current_slot;

    insert into public.newsletter_issues (slot, created_at) values (current_slot, p_now)
    returning id into current_issue;

    insert into public.newsletter_issue_articles (issue_id, article_id, position)
    select current_issue, a.id,
      row_number() over (order by a.criticality desc nulls last, a.published_at desc, a.id)
    from public.articles a
    where a.status = 'published'
      and not a.is_premium
      and a.published_at < current_slot
      and a.published_at >= greatest(
        coalesce(previous_slot, current_slot - interval '7 days'),
        current_slot - interval '14 days'
      )
    order by a.criticality desc nulls last, a.published_at desc, a.id
    limit 10;
  end if;

  update public.newsletter_deliveries d set status = 'abandoned'
  where d.status = 'sending'
    and (d.created_at < p_now - interval '23 hours' or d.issue_id <> current_issue);

  -- Tout a été dépublié depuis : rien à envoyer.
  if not exists (
    select 1
    from public.newsletter_issue_articles ia
    join public.articles a on a.id = ia.article_id
    where ia.issue_id = current_issue and a.status = 'published' and not a.is_premium
  ) then
    return;
  end if;

  with retried as (
    update public.newsletter_deliveries d
    set claimed_at = p_now, attempts = d.attempts + 1
    from public.newsletter_subscribers s
    where s.id = d.subscriber_id
      and s.status = 'confirmed'
      and d.id in (
        select w.id from public.newsletter_deliveries w
        where w.status = 'sending' and w.claimed_at < p_now - interval '10 minutes'
        order by w.created_at
        limit p_limit
      )
    returning d.id
  )
  select coalesce(array_agg(r.id), '{}') into claimed from retried r;

  select least(p_limit - cardinality(claimed), p_daily_limit - count(*)) into allowed
  from public.newsletter_deliveries d
  where d.created_at > p_now - interval '24 hours';

  with created as (
    insert into public.newsletter_deliveries (issue_id, subscriber_id, created_at, claimed_at)
    select current_issue, s.id, p_now, p_now
    from public.newsletter_subscribers s
    where s.status = 'confirmed'
      and s.confirmed_at < current_slot
      and not exists (
        select 1 from public.newsletter_deliveries d
        where d.issue_id = current_issue and d.subscriber_id = s.id
      )
    -- Ordre différent à chaque numéro : les mêmes ne sont pas toujours derniers.
    order by md5(s.id::text || current_issue::text)
    limit greatest(allowed, 0)
    returning id
  )
  select claimed || coalesce(array_agg(c.id), '{}') into claimed from created c;

  return query
  select d.id, s.email, s.locale, s.unsubscribe_token,
    jsonb_agg(
      jsonb_build_object(
        'slug', a.slug,
        'title', coalesce(nullif(btrim(tr.title), ''), a.title),
        'summary', case when tr.article_id is null then a.summary else tr.summary end,
        'criticality', a.criticality
      )
      order by ia.position
    )
  from public.newsletter_deliveries d
  join public.newsletter_subscribers s on s.id = d.subscriber_id
  join public.newsletter_issue_articles ia on ia.issue_id = d.issue_id
  join public.articles a
    on a.id = ia.article_id and a.status = 'published' and not a.is_premium
  left join public.article_translations tr
    on tr.article_id = a.id and tr.locale = s.locale and tr.status = 'published'
  where d.id = any(claimed)
  group by d.id, s.id
  order by d.created_at, d.id;
end;
$$;

-- Issue d'un envoi. `released` : le service a refusé sans rien envoyer.
create or replace function public.finish_newsletter_delivery(p_delivery_id uuid, p_outcome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_outcome = 'released' then
    -- Un envoi déjà tenté garde sa clé : une tentative précédente a pu aboutir.
    delete from public.newsletter_deliveries
    where id = p_delivery_id and status = 'sending' and attempts = 1;
  elsif p_outcome in ('sent', 'rejected') then
    update public.newsletter_deliveries set status = p_outcome
    where id = p_delivery_id and status = 'sending';
  else
    raise exception 'unknown_outcome';
  end if;
end;
$$;

-- Chiffres du suivi, réservés aux administrateurs. Aucune adresse.
create or replace function public.newsletter_stats()
returns table (
  confirmed bigint,
  pending bigint,
  issue_slot timestamptz,
  article_count bigint,
  sent bigint,
  rejected bigint,
  remaining bigint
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
  with issue as (
    select i.id, i.slot from public.newsletter_issues i order by i.slot desc limit 1
  )
  select
    (select count(*) from public.newsletter_subscribers s where s.status = 'confirmed'),
    (select count(*) from public.newsletter_subscribers s where s.status = 'pending'),
    (select slot from issue),
    (select count(*) from public.newsletter_issue_articles ia join issue on issue.id = ia.issue_id),
    (select count(*) from public.newsletter_deliveries d join issue on issue.id = d.issue_id
      where d.status = 'sent'),
    (select count(*) from public.newsletter_deliveries d join issue on issue.id = d.issue_id
      where d.status in ('rejected', 'abandoned')),
    (select count(*) from public.newsletter_subscribers s, issue
      where s.status = 'confirmed' and s.confirmed_at < issue.slot
        and not exists (
          select 1 from public.newsletter_deliveries d
          where d.issue_id = issue.id and d.subscriber_id = s.id and d.status <> 'sending'
        ));
end;
$$;

revoke all on function public.request_newsletter(text, text, text, text)
from public, anon, authenticated;
revoke all on function public.release_newsletter_request(text) from public, anon, authenticated;
revoke all on function public.confirm_newsletter(text) from public, anon, authenticated;
revoke all on function public.unsubscribe_newsletter(uuid) from public, anon, authenticated;
revoke all on function public.claim_newsletter(integer, integer, timestamptz)
from public, anon, authenticated;
revoke all on function public.finish_newsletter_delivery(uuid, text)
from public, anon, authenticated;
revoke all on function public.newsletter_stats() from public, anon;

grant execute on function public.request_newsletter(text, text, text, text) to service_role;
grant execute on function public.release_newsletter_request(text) to service_role;
grant execute on function public.confirm_newsletter(text) to service_role;
grant execute on function public.unsubscribe_newsletter(uuid) to service_role;
grant execute on function public.claim_newsletter(integer, integer, timestamptz) to service_role;
grant execute on function public.finish_newsletter_delivery(uuid, text) to service_role;
grant execute on function public.newsletter_stats() to authenticated;

-- Supprimer son compte efface l'abonnement à la même adresse. Une adresse
-- jamais confirmée ne prouve rien : son abonnement reste.
create or replace function public.delete_newsletter_subscription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email_confirmed_at is not null then
    delete from public.newsletter_subscribers where email = lower(btrim(old.email::text));
  end if;

  return old;
end;
$$;

revoke all on function public.delete_newsletter_subscription() from public, anon, authenticated;

create trigger on_auth_user_deleted_newsletter
after delete on auth.users
for each row execute function public.delete_newsletter_subscription();
