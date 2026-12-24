-- Phase 7, tranche 3 — l'analyse approfondie n'est plus lisible par un client.
--
-- La RLS filtre des lignes, pas des colonnes : `deep_analysis` d'un article
-- publié non Premium était lisible avec la clé publique. Seul le serveur
-- (`service_role`) la lit désormais, après contrôle du rôle.
--
-- Exige le code de la tranche 3 : le code antérieur lit cette colonne avec la
-- session de l'utilisateur.
--
-- Toute nouvelle colonne de ces deux tables devra être accordée explicitement.

-- L'index de recherche contenait les mots et positions de l'analyse approfondie.
alter table public.articles drop column search_vector;
alter table public.articles add column search_vector tsvector generated always as (
  to_tsvector(
    'simple'::regconfig,
    coalesce(title, '') || ' ' ||
    coalesce(summary, '') || ' ' ||
    coalesce(original_title, '') || ' ' ||
    coalesce(original_summary, '') || ' ' ||
    coalesce(technical_analysis, '')
  )
) stored;
create index articles_search_vector_idx on public.articles using gin (search_vector);

revoke select on public.articles from anon, authenticated;
grant select (
  id, slug, status, criticality, source_id, source_url, source_name, original_locale,
  original_title, original_summary, original_content, image_url, image_credit, title,
  summary, technical_analysis, potential_impacts, affected_audiences,
  defensive_recommendations, reference_links, glossary, confirmed_facts, hypotheses,
  is_featured, is_premium, view_count, published_at, created_by, validated_by,
  validated_at, created_at, updated_at, search_vector
) on public.articles to anon, authenticated;

revoke select on public.article_translations from anon, authenticated;
grant select (
  article_id, locale, title, summary, technical_analysis, potential_impacts,
  affected_audiences, defensive_recommendations, glossary, status, translated_by,
  validated_by, validated_at, created_at, updated_at, confirmed_facts, hypotheses,
  source_fingerprint
) on public.article_translations to anon, authenticated;
