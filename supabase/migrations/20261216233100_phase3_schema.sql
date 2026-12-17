-- =============================================================================
-- CyberBrief AI — Phase 3 : schéma applicatif
-- Tables, contraintes, index, triggers, RLS activée (aucune politique ici :
-- les politiques et privilèges sont définis dans la migration suivante).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Référentiel : langues et catégories
-- -----------------------------------------------------------------------------

create table public.languages (
  code text primary key check (code ~ '^[a-z]{2}(-[A-Za-z]{2,4})?$'),
  english_name text not null check (char_length(btrim(english_name)) between 1 and 80),
  native_name text not null check (char_length(btrim(native_name)) between 1 and 80),
  is_active boolean not null default true,
  is_default boolean not null default false,
  sort_order smallint not null default 0
);

-- Une seule langue par défaut.
create unique index languages_single_default_idx on public.languages (is_default) where is_default;

alter table public.languages enable row level security;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  icon text check (icon is null or char_length(icon) <= 50),
  color text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger categories_set_updated_at
before update on public.categories
for each row execute function public.set_updated_at();

alter table public.categories enable row level security;

create table public.category_translations (
  category_id uuid not null references public.categories (id) on delete cascade,
  locale text not null references public.languages (code) on update cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text check (description is null or char_length(description) <= 600),
  primary key (category_id, locale)
);

create index category_translations_locale_idx on public.category_translations (locale);

alter table public.category_translations enable row level security;

-- -----------------------------------------------------------------------------
-- Comptes : profils, rôles, préférences, abonnement
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (
    display_name is null or char_length(display_name) between 2 and 80
  ),
  avatar_url text check (avatar_url is null or avatar_url ~ '^https://'),
  locale text default 'fr' references public.languages (code) on update cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

-- Le rôle vit ici, jamais dans les métadonnées modifiables par l'utilisateur.
create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'free' check (role <> 'visitor'),
  granted_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index user_roles_role_idx on public.user_roles (role);

create trigger user_roles_set_updated_at
before update on public.user_roles
for each row execute function public.set_updated_at();

alter table public.user_roles enable row level security;

-- Fonctions d'autorisation (security definer, search_path vide).
-- Elles ne retournent qu'un booléen sur le rôle de l'appelant courant.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid() and role = 'admin'::public.user_role
  );
$$;

create or replace function public.has_role(required_roles public.user_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid() and role = any(required_roles)
  );
$$;

revoke all on function public.is_admin() from public, anon, authenticated;
revoke all on function public.has_role(public.user_role[]) from public, anon, authenticated;

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  locale text not null default 'fr' references public.languages (code) on update cascade,
  email_notifications boolean not null default true,
  push_notifications boolean not null default false,
  alert_frequency public.alert_frequency not null default 'weekly',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger user_preferences_set_updated_at
before update on public.user_preferences
for each row execute function public.set_updated_at();

alter table public.user_preferences enable row level security;

create table public.user_favorite_categories (
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, category_id)
);

create index user_favorite_categories_category_id_idx
on public.user_favorite_categories (category_id);

alter table public.user_favorite_categories enable row level security;

-- Alimentée uniquement par le webhook Stripe signé (service_role) et l'administration.
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  status public.subscription_status not null default 'active',
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  stripe_price_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger subscriptions_set_updated_at
before update on public.subscriptions
for each row execute function public.set_updated_at();

alter table public.subscriptions enable row level security;

-- Création automatique du profil, du rôle `free`, des préférences et de
-- l'abonnement `free` à l'inscription (trigger sur auth.users).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_locale text;
  v_display_name text;
begin
  select l.code
  into v_locale
  from public.languages l
  where l.code = nullif(btrim(new.raw_user_meta_data ->> 'locale'), '')
    and l.is_active
  limit 1;

  if v_locale is null then
    select l.code into v_locale from public.languages l where l.is_default limit 1;
  end if;

  v_locale := coalesce(v_locale, 'fr');

  v_display_name := nullif(
    left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80),
    ''
  );
  if v_display_name is not null and char_length(v_display_name) < 2 then
    v_display_name := null;
  end if;

  insert into public.profiles (id, display_name, locale)
  values (new.id, v_display_name, v_locale)
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'free')
  on conflict (user_id) do nothing;

  insert into public.user_preferences (user_id, locale)
  values (new.id, v_locale)
  on conflict (user_id) do nothing;

  insert into public.subscriptions (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Contenu : sources, articles, traductions, catégories, ingestion, IA, CVE
-- -----------------------------------------------------------------------------

create table public.sources (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  kind public.source_kind not null,
  url text check (url is null or url ~ '^https://'),
  feed_url text check (feed_url is null or feed_url ~ '^https://'),
  gmail_label text,
  reliability smallint check (reliability is null or reliability between 1 and 5),
  is_active boolean not null default true,
  last_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index sources_is_active_idx on public.sources (is_active);

create trigger sources_set_updated_at
before update on public.sources
for each row execute function public.set_updated_at();

alter table public.sources enable row level security;

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  status public.article_status not null default 'draft',
  criticality public.criticality_level,
  source_id uuid references public.sources (id) on delete set null,
  source_url text not null check (source_url ~ '^https://'),
  source_name text,
  original_locale text not null references public.languages (code) on update cascade,
  original_title text not null check (char_length(btrim(original_title)) between 1 and 500),
  original_summary text,
  original_content text,
  image_url text check (image_url is null or image_url ~ '^https://'),
  image_credit text,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  summary text,
  technical_analysis text,
  deep_analysis text,
  potential_impacts text[] not null default '{}',
  affected_audiences text[] not null default '{}',
  defensive_recommendations text[] not null default '{}',
  -- `references` est un mot réservé SQL : la colonne est nommée `reference_links`.
  reference_links jsonb not null default '[]'::jsonb check (jsonb_typeof(reference_links) = 'array'),
  glossary jsonb not null default '[]'::jsonb check (jsonb_typeof(glossary) = 'array'),
  confirmed_facts text[] not null default '{}',
  hypotheses text[] not null default '{}',
  is_featured boolean not null default false,
  is_premium boolean not null default false,
  view_count integer not null default 0 check (view_count >= 0),
  published_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  -- `on delete restrict` : on ne supprime pas un compte ayant validé un article
  -- publié, afin de préserver la traçabilité de la validation humaine.
  validated_by uuid references auth.users (id) on delete restrict,
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_vector tsvector generated always as (
    to_tsvector(
      'simple'::regconfig,
      coalesce(title, '') || ' ' ||
      coalesce(summary, '') || ' ' ||
      coalesce(original_title, '') || ' ' ||
      coalesce(original_summary, '') || ' ' ||
      coalesce(technical_analysis, '') || ' ' ||
      coalesce(deep_analysis, '')
    )
  ) stored,
  -- La validation humaine est garantie par la base : un article publié
  -- porte toujours sa date de publication et son validateur.
  constraint articles_published_requires_validation check (
    status <> 'published'::public.article_status
    or (published_at is not null and validated_by is not null and validated_at is not null)
  )
);

create index articles_status_published_at_idx on public.articles (status, published_at desc);
create index articles_criticality_published_at_idx on public.articles (criticality, published_at desc);
create index articles_source_id_idx on public.articles (source_id);
create index articles_featured_published_at_idx on public.articles (published_at desc) where is_featured;
create index articles_premium_idx on public.articles (is_premium) where is_premium;
create index articles_search_vector_idx on public.articles using gin (search_vector);

create trigger articles_set_updated_at
before update on public.articles
for each row execute function public.set_updated_at();

alter table public.articles enable row level security;

create table public.article_translations (
  article_id uuid not null references public.articles (id) on delete cascade,
  locale text not null references public.languages (code) on update cascade,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  summary text,
  technical_analysis text,
  deep_analysis text,
  potential_impacts text[] not null default '{}',
  affected_audiences text[] not null default '{}',
  defensive_recommendations text[] not null default '{}',
  glossary jsonb not null default '[]'::jsonb check (jsonb_typeof(glossary) = 'array'),
  status public.translation_status not null default 'draft',
  translated_by uuid references auth.users (id) on delete set null,
  validated_by uuid references auth.users (id) on delete restrict,
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (article_id, locale),
  constraint article_translations_published_requires_validation check (
    status <> 'published'::public.translation_status
    or (validated_by is not null and validated_at is not null)
  )
);

create index article_translations_locale_status_idx
on public.article_translations (locale, status);

create trigger article_translations_set_updated_at
before update on public.article_translations
for each row execute function public.set_updated_at();

alter table public.article_translations enable row level security;

create table public.article_categories (
  article_id uuid not null references public.articles (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  primary key (article_id, category_id)
);

create index article_categories_category_id_idx on public.article_categories (category_id);

alter table public.article_categories enable row level security;

create table public.ingest_items (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.sources (id) on delete set null,
  external_id text,
  canonical_url text check (canonical_url is null or canonical_url ~ '^https://'),
  url_hash text not null unique check (char_length(url_hash) between 32 and 128),
  content_hash text,
  title text,
  excerpt text,
  raw_payload jsonb check (raw_payload is null or jsonb_typeof(raw_payload) = 'object'),
  status public.ingest_status not null default 'received',
  article_id uuid references public.articles (id) on delete set null,
  error_message text,
  attempts smallint not null default 0 check (attempts >= 0),
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index ingest_items_status_idx on public.ingest_items (status);
create index ingest_items_source_id_idx on public.ingest_items (source_id);
create index ingest_items_article_id_idx on public.ingest_items (article_id);
create index ingest_items_received_at_idx on public.ingest_items (received_at desc);

alter table public.ingest_items enable row level security;

create table public.ai_analyses (
  id uuid primary key default gen_random_uuid(),
  article_id uuid references public.articles (id) on delete cascade,
  ingest_item_id uuid references public.ingest_items (id) on delete set null,
  level public.ai_analysis_level not null,
  status public.ai_analysis_status not null default 'pending',
  content jsonb check (content is null or jsonb_typeof(content) = 'object'),
  model text,
  prompt_version text not null,
  input_tokens integer check (input_tokens is null or input_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  estimated_cost_usd numeric(10, 6) check (
    estimated_cost_usd is null or estimated_cost_usd >= 0
  ),
  error_message text,
  validated_by uuid references auth.users (id) on delete set null,
  validated_at timestamptz,
  created_at timestamptz not null default now()
);

create index ai_analyses_article_id_idx on public.ai_analyses (article_id);
create index ai_analyses_ingest_item_id_idx on public.ai_analyses (ingest_item_id);
create index ai_analyses_status_idx on public.ai_analyses (status);
create index ai_analyses_created_at_idx on public.ai_analyses (created_at desc);

alter table public.ai_analyses enable row level security;

create table public.vulnerabilities (
  id uuid primary key default gen_random_uuid(),
  cve_id text not null unique check (cve_id ~ '^CVE-[0-9]{4}-[0-9]{4,}$'),
  title text,
  description text not null check (char_length(btrim(description)) >= 1),
  cvss_score numeric(3, 1) check (cvss_score is null or cvss_score between 0 and 10),
  cvss_vector text,
  severity public.cve_severity,
  exploited_in_wild boolean not null default false,
  affected_products jsonb not null default '[]'::jsonb check (
    jsonb_typeof(affected_products) = 'array'
  ),
  affected_versions text[] not null default '{}',
  remediation text,
  patches jsonb not null default '[]'::jsonb check (jsonb_typeof(patches) = 'array'),
  official_sources jsonb not null default '[]'::jsonb check (
    jsonb_typeof(official_sources) = 'array'
  ),
  published_at timestamptz,
  last_modified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index vulnerabilities_published_at_idx on public.vulnerabilities (published_at desc);
create index vulnerabilities_severity_cvss_idx
on public.vulnerabilities (severity, cvss_score desc);
create index vulnerabilities_exploited_idx on public.vulnerabilities (exploited_in_wild)
where exploited_in_wild;

create trigger vulnerabilities_set_updated_at
before update on public.vulnerabilities
for each row execute function public.set_updated_at();

alter table public.vulnerabilities enable row level security;

-- -----------------------------------------------------------------------------
-- Activité utilisateur : favoris, historique, alertes, notifications, newsletter
-- -----------------------------------------------------------------------------

create table public.bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, article_id)
);

create index bookmarks_article_id_idx on public.bookmarks (article_id);

alter table public.bookmarks enable row level security;

create table public.reading_history (
  user_id uuid not null references auth.users (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  read_at timestamptz not null default now(),
  progress smallint check (progress is null or progress between 0 and 100),
  primary key (user_id, article_id)
);

create index reading_history_user_read_at_idx on public.reading_history (user_id, read_at desc);
create index reading_history_article_id_idx on public.reading_history (article_id);

alter table public.reading_history enable row level security;

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  keywords text[] not null default '{}',
  category_ids uuid[] not null default '{}',
  min_criticality public.criticality_level,
  frequency public.alert_frequency not null default 'daily',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index alerts_user_id_idx on public.alerts (user_id);

create trigger alerts_set_updated_at
before update on public.alerts
for each row execute function public.set_updated_at();

alter table public.alerts enable row level security;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type public.notification_type not null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text,
  link text check (link is null or link ~ '^(/|https://)'),
  article_id uuid references public.articles (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_created_at_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_article_id_idx on public.notifications (article_id);

alter table public.notifications enable row level security;

create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  -- E-mail normalisé en minuscules par l'application ; l'unicité est donc
  -- insensible à la casse sans dépendre de l'extension citext.
  email text not null unique check (
    email = lower(btrim(email))
    and char_length(email) <= 320
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  locale text not null default 'fr' references public.languages (code) on update cascade,
  user_id uuid references auth.users (id) on delete set null,
  status public.newsletter_status not null default 'pending',
  confirmation_token_hash text,
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index newsletter_subscribers_status_idx on public.newsletter_subscribers (status);
create index newsletter_subscribers_user_id_idx on public.newsletter_subscribers (user_id);

create trigger newsletter_subscribers_set_updated_at
before update on public.newsletter_subscribers
for each row execute function public.set_updated_at();

alter table public.newsletter_subscribers enable row level security;

-- -----------------------------------------------------------------------------
-- Journalisation et statistiques
-- -----------------------------------------------------------------------------

create table public.admin_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (char_length(btrim(action)) between 1 and 120),
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  ip_hash text,
  created_at timestamptz not null default now()
);

create index admin_logs_created_at_idx on public.admin_logs (created_at desc);
create index admin_logs_actor_id_idx on public.admin_logs (actor_id);
create index admin_logs_entity_idx on public.admin_logs (entity_type, entity_id);

alter table public.admin_logs enable row level security;

create table public.automation_logs (
  id bigint generated always as identity primary key,
  run_id text not null,
  workflow_name text not null,
  step text,
  status public.automation_status not null,
  source_id uuid references public.sources (id) on delete set null,
  ingest_item_id uuid references public.ingest_items (id) on delete set null,
  article_id uuid references public.articles (id) on delete set null,
  message text,
  error_details jsonb,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  created_at timestamptz not null default now()
);

create index automation_logs_created_at_idx on public.automation_logs (created_at desc);
create index automation_logs_run_id_idx on public.automation_logs (run_id);
create index automation_logs_status_idx on public.automation_logs (status);

alter table public.automation_logs enable row level security;

create table public.article_views (
  id bigint generated always as identity primary key,
  article_id uuid not null references public.articles (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  visitor_hash text not null check (visitor_hash ~ '^[0-9a-f]{32,128}$')
);

create index article_views_article_viewed_at_idx on public.article_views (article_id, viewed_at desc);

alter table public.article_views enable row level security;

-- Enregistre une vue sur un article publié (empreinte anonyme, sans IP en clair).
-- Aucun accès direct à `article_views` n'est accordé aux clients : seule cette
-- fonction (security definer) écrit, et uniquement pour un article publié.
create or replace function public.record_article_view(p_article_id uuid, p_visitor_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_visitor_hash is null or p_visitor_hash !~ '^[0-9a-f]{32,128}$' then
    raise exception 'invalid_visitor_hash' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.articles a
    where a.id = p_article_id and a.status = 'published'::public.article_status
  ) then
    return;
  end if;

  insert into public.article_views (article_id, visitor_hash)
  values (p_article_id, p_visitor_hash);
end;
$$;

revoke all on function public.record_article_view(uuid, text) from public, anon, authenticated;
