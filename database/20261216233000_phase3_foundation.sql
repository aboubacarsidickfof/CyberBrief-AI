-- =============================================================================
-- CyberBrief AI — Phase 3 : fondations
-- Types énumérés et fonctions utilitaires.
-- Aucune extension n'est requise : les e-mails de la newsletter sont
-- normalisés en minuscules par l'application et contraints par CHECK.
-- =============================================================================

-- Types énumérés (voir DATABASE.md § 2).
create type public.user_role as enum ('visitor', 'free', 'pro', 'business', 'admin');
create type public.article_status as enum (
  'draft',
  'pending_review',
  'published',
  'rejected',
  'archived'
);
create type public.criticality_level as enum ('low', 'medium', 'high', 'critical');
create type public.cve_severity as enum ('none', 'low', 'medium', 'high', 'critical');
create type public.ai_analysis_level as enum (
  'quick_summary',
  'technical_analysis',
  'deep_analysis'
);
create type public.ai_analysis_status as enum ('pending', 'completed', 'failed', 'rejected');
create type public.translation_status as enum ('draft', 'pending_review', 'published', 'rejected');
create type public.source_kind as enum ('rss', 'gmail', 'api', 'vendor', 'official', 'manual');
create type public.ingest_status as enum (
  'received',
  'processing',
  'processed',
  'duplicate',
  'failed',
  'rejected'
);
create type public.automation_status as enum ('running', 'success', 'partial', 'failed');
create type public.subscription_status as enum (
  'active',
  'trialing',
  'past_due',
  'canceled',
  'incomplete',
  'incomplete_expired',
  'unpaid',
  'paused'
);
create type public.notification_type as enum (
  'new_article',
  'critical_vulnerability',
  'daily_digest',
  'weekly_digest',
  'system'
);
create type public.alert_frequency as enum ('instant', 'daily', 'weekly');
create type public.newsletter_status as enum ('pending', 'confirmed', 'unsubscribed');

-- Met à jour automatiquement `updated_at` sur les tables qui en disposent.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;
