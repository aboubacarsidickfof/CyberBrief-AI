-- =============================================================================
-- CyberBrief AI — Phase 8 : confidentialité des données de lecture
--
-- Favoris, historique, catégories suivies et alertes ne sont plus lisibles que
-- par leur propriétaire. Les administrateurs n'ont aucun écran qui s'en serve.
-- `service_role` (serveur) garde un accès complet.
--
-- Peut être appliquée avant ou après le déploiement du code.
-- =============================================================================

drop policy if exists user_favorite_categories_select_admin on public.user_favorite_categories;
drop policy if exists bookmarks_select_admin on public.bookmarks;
drop policy if exists reading_history_select_admin on public.reading_history;
drop policy if exists alerts_select_admin on public.alerts;
