-- =============================================================================
-- CyberBrief AI — Phase 3 : politiques RLS et privilèges
-- Principe du moindre privilège : tous les privilèges sont retirés puis
-- accordés explicitement. `anon` ne voit que le contenu public publié ;
-- `authenticated` voit en plus ses propres données et le contenu autorisé par
-- son rôle ; les écritures éditoriales exigent `public.is_admin()`.
-- =============================================================================

revoke all on all tables in schema public from public;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from public;
revoke all on all sequences in schema public from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Fonctions : exécution minimale
-- -----------------------------------------------------------------------------

grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.has_role(public.user_role[]) to authenticated, service_role;
grant execute on function public.record_article_view(uuid, text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Langues et catégories (lecture publique des éléments actifs)
-- -----------------------------------------------------------------------------

create policy languages_select_active on public.languages
for select to anon, authenticated
using (is_active);

create policy languages_admin_all on public.languages
for all to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select on public.languages to anon, authenticated;
grant insert, update, delete on public.languages to authenticated;

create policy categories_select_active on public.categories
for select to anon, authenticated
using (is_active);

create policy categories_admin_all on public.categories
for all to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;

-- La RLS de `categories` filtre déjà les catégories inactives pour les
-- visiteurs ; l'admin les voit toutes.
create policy category_translations_select_visible on public.category_translations
for select to anon, authenticated
using (exists (select 1 from public.categories c where c.id = category_id));

create policy category_translations_admin_all on public.category_translations
for all to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select on public.category_translations to anon, authenticated;
grant insert, update, delete on public.category_translations to authenticated;

-- -----------------------------------------------------------------------------
-- Profils et rôles
-- -----------------------------------------------------------------------------

create policy profiles_select_own on public.profiles
for select to authenticated
using (id = auth.uid());

create policy profiles_select_admin on public.profiles
for select to authenticated
using (public.is_admin());

create policy profiles_update_own on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy profiles_update_admin on public.profiles
for update to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select on public.profiles to authenticated;
-- Seules ces colonnes sont modifiables par le client : ni l'id, ni les dates.
grant update (display_name, avatar_url, locale) on public.profiles to authenticated;

create policy user_roles_select_own on public.user_roles
for select to authenticated
using (user_id = auth.uid());

create policy user_roles_select_admin on public.user_roles
for select to authenticated
using (public.is_admin());

create policy user_roles_insert_admin on public.user_roles
for insert to authenticated
with check (public.is_admin());

create policy user_roles_update_admin on public.user_roles
for update to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy user_roles_delete_admin on public.user_roles
for delete to authenticated
using (public.is_admin());

grant select, insert, update, delete on public.user_roles to authenticated;

-- -----------------------------------------------------------------------------
-- Préférences, favoris, abonnement
-- -----------------------------------------------------------------------------

create policy user_preferences_select_own on public.user_preferences
for select to authenticated
using (user_id = auth.uid());

create policy user_preferences_select_admin on public.user_preferences
for select to authenticated
using (public.is_admin());

create policy user_preferences_insert_own on public.user_preferences
for insert to authenticated
with check (user_id = auth.uid());

create policy user_preferences_update_own on public.user_preferences
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy user_preferences_delete_own on public.user_preferences
for delete to authenticated
using (user_id = auth.uid());

grant select, insert, update, delete on public.user_preferences to authenticated;

create policy user_favorite_categories_select_own on public.user_favorite_categories
for select to authenticated
using (user_id = auth.uid());

create policy user_favorite_categories_select_admin on public.user_favorite_categories
for select to authenticated
using (public.is_admin());

create policy user_favorite_categories_insert_own on public.user_favorite_categories
for insert to authenticated
with check (user_id = auth.uid());

create policy user_favorite_categories_delete_own on public.user_favorite_categories
for delete to authenticated
using (user_id = auth.uid());

grant select, insert, delete on public.user_favorite_categories to authenticated;

-- Lecture seule pour le client : l'abonnement est écrit par le webhook Stripe
-- signé via le client serveur `service_role`.
create policy subscriptions_select_own on public.subscriptions
for select to authenticated
using (user_id = auth.uid());

create policy subscriptions_select_admin on public.subscriptions
for select to authenticated
using (public.is_admin());

grant select on public.subscriptions to authenticated;

-- -----------------------------------------------------------------------------
-- Sources (colonnes non sensibles uniquement pour le client)
-- -----------------------------------------------------------------------------

create policy sources_select_active on public.sources
for select to anon, authenticated
using (is_active);

create policy sources_select_admin on public.sources
for select to authenticated
using (public.is_admin());

create policy sources_insert_admin on public.sources
for insert to authenticated
with check (public.is_admin());

create policy sources_update_admin on public.sources
for update to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy sources_delete_admin on public.sources
for delete to authenticated
using (public.is_admin());

grant select (id, name, slug, kind, url, reliability, is_active, created_at, updated_at)
on public.sources to anon, authenticated;
grant insert, update, delete on public.sources to authenticated;

-- -----------------------------------------------------------------------------
-- Articles, traductions, catégories
-- -----------------------------------------------------------------------------

-- Visiteur anonyme : uniquement les articles publiés non premium.
create policy articles_select_anon on public.articles
for select to anon
using (status = 'published' and not is_premium);

-- Utilisateur authentifié : admin (tout), auteur de ses propres brouillons,
-- ou contenu publié (premium réservé aux rôles pro, business et admin).
create policy articles_select_authenticated on public.articles
for select to authenticated
using (
  public.is_admin()
  or created_by = auth.uid()
  or (
    status = 'published'
    and (
      not is_premium
      or public.has_role(array['pro', 'business', 'admin']::public.user_role[])
    )
  )
);

create policy articles_insert_admin on public.articles
for insert to authenticated
with check (public.is_admin());

create policy articles_update_admin on public.articles
for update to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy articles_delete_admin on public.articles
for delete to authenticated
using (public.is_admin());

grant select on public.articles to anon, authenticated;
grant insert, update, delete on public.articles to authenticated;

-- Traduction visible si publiée ET article parent visible (la RLS de
-- `articles` applique le filtrage statut + premium selon le rôle appelant).
create policy article_translations_select_visible on public.article_translations
for select to anon, authenticated
using (
  status = 'published'::public.translation_status
  and exists (
    select 1
    from public.articles a
    where a.id = article_id and a.status = 'published'::public.article_status
  )
);

create policy article_translations_admin_all on public.article_translations
for all to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select on public.article_translations to anon, authenticated;
grant insert, update, delete on public.article_translations to authenticated;

create policy article_categories_select_visible on public.article_categories
for select to anon, authenticated
using (exists (select 1 from public.articles a where a.id = article_id));

create policy article_categories_admin_all on public.article_categories
for all to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select on public.article_categories to anon, authenticated;
grant insert, update, delete on public.article_categories to authenticated;

-- -----------------------------------------------------------------------------
-- Vulnérabilités (lecture publique, écriture admin)
-- -----------------------------------------------------------------------------

create policy vulnerabilities_select_public on public.vulnerabilities
for select to anon, authenticated
using (true);

create policy vulnerabilities_admin_all on public.vulnerabilities
for all to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select on public.vulnerabilities to anon, authenticated;
grant insert, update, delete on public.vulnerabilities to authenticated;

-- -----------------------------------------------------------------------------
-- Données d'ingestion, analyses IA et journaux (admin uniquement côté client)
-- -----------------------------------------------------------------------------

create policy ingest_items_select_admin on public.ingest_items
for select to authenticated
using (public.is_admin());

grant select on public.ingest_items to authenticated;

create policy ai_analyses_select_admin on public.ai_analyses
for select to authenticated
using (public.is_admin());

grant select on public.ai_analyses to authenticated;

create policy admin_logs_select_admin on public.admin_logs
for select to authenticated
using (public.is_admin());

grant select on public.admin_logs to authenticated;

create policy automation_logs_select_admin on public.automation_logs
for select to authenticated
using (public.is_admin());

grant select on public.automation_logs to authenticated;

create policy article_views_select_admin on public.article_views
for select to authenticated
using (public.is_admin());

grant select on public.article_views to authenticated;

-- -----------------------------------------------------------------------------
-- Activité utilisateur (CRUD sur ses propres lignes)
-- -----------------------------------------------------------------------------

create policy bookmarks_select_own on public.bookmarks
for select to authenticated
using (user_id = auth.uid());

create policy bookmarks_select_admin on public.bookmarks
for select to authenticated
using (public.is_admin());

create policy bookmarks_insert_own on public.bookmarks
for insert to authenticated
with check (user_id = auth.uid());

create policy bookmarks_delete_own on public.bookmarks
for delete to authenticated
using (user_id = auth.uid());

grant select, insert, delete on public.bookmarks to authenticated;

create policy reading_history_select_own on public.reading_history
for select to authenticated
using (user_id = auth.uid());

create policy reading_history_select_admin on public.reading_history
for select to authenticated
using (public.is_admin());

create policy reading_history_insert_own on public.reading_history
for insert to authenticated
with check (user_id = auth.uid());

create policy reading_history_update_own on public.reading_history
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy reading_history_delete_own on public.reading_history
for delete to authenticated
using (user_id = auth.uid());

grant select, insert, update, delete on public.reading_history to authenticated;

create policy alerts_select_own on public.alerts
for select to authenticated
using (user_id = auth.uid());

create policy alerts_select_admin on public.alerts
for select to authenticated
using (public.is_admin());

create policy alerts_insert_own on public.alerts
for insert to authenticated
with check (user_id = auth.uid());

create policy alerts_update_own on public.alerts
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy alerts_delete_own on public.alerts
for delete to authenticated
using (user_id = auth.uid());

grant select, insert, update, delete on public.alerts to authenticated;

-- Notifications : créées côté serveur (service_role) ; l'utilisateur peut
-- seulement les lire, marquer `read_at` et les supprimer.
create policy notifications_select_own on public.notifications
for select to authenticated
using (user_id = auth.uid());

create policy notifications_select_admin on public.notifications
for select to authenticated
using (public.is_admin());

create policy notifications_update_own on public.notifications
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy notifications_delete_own on public.notifications
for delete to authenticated
using (user_id = auth.uid());

grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Newsletter : aucune écriture directe ; la fonction d'inscription double
-- opt-in sera ajoutée avec l'envoi d'e-mails (Phase 9).
create policy newsletter_subscribers_select_admin on public.newsletter_subscribers
for select to authenticated
using (public.is_admin());

create policy newsletter_subscribers_update_admin on public.newsletter_subscribers
for update to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select, update on public.newsletter_subscribers to authenticated;

-- -----------------------------------------------------------------------------
-- Service role : accès complet pour les webhooks et tâches serveur
-- -----------------------------------------------------------------------------

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
