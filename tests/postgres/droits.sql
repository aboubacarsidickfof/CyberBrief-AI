-- Qui peut lire ou modifier quoi.
begin;
create temp table r (n serial, label text, ok boolean);
create function pg_temp.ok(l text, attendu text, obtenu text) returns void language sql as $$
  insert into r (label, ok)
  values (case when attendu = obtenu then l else l || ' — obtenu : ' || coalesce(obtenu, 'rien') end,
          coalesce(attendu = obtenu, false))
$$;

-- Exécute une requête comme le ferait un visiteur ou un lecteur connecté.
create function pg_temp.en(qui text, requete text) returns text language plpgsql as $$
declare resultat text; compte uuid;
begin
  select id into compte from auth.users where email = qui || '@example.test';
  perform set_config('request.jwt.claims',
    case when compte is null then '' else jsonb_build_object('sub', compte)::text end, true);
  begin
    perform set_config('role', case when compte is null then 'anon' else 'authenticated' end, true);
    execute requete into resultat;
    reset role;
  exception
    when insufficient_privilege then resultat := 'refus';
    when others then resultat := 'erreur ' || sqlstate || ' ' || sqlerrm;
  end;
  return resultat;
end $$;

-- Structure -------------------------------------------------------------------
select pg_temp.ok('RLS active sur toutes les tables', '',
  (select coalesce(string_agg(relname, ',' order by relname), '') from pg_class
   where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity));
select pg_temp.ok('traitements de confiance : une règle sur chaque table', '', (
  select coalesce(string_agg(t.tablename, ', '), '') from pg_tables t
  where t.schemaname = 'public' and not exists (
    select 1 from pg_policies p
    where p.schemaname = 'public' and p.tablename = t.tablename
      and p.roles = '{service_role}' and p.cmd = 'ALL' and p.qual = 'true' and p.with_check = 'true'
  )));
select pg_temp.ok('aucune vue publique (elle contournerait la RLS)', '',
  (select coalesce(string_agg(relname, ',' order by relname), '') from pg_class
   where relnamespace = 'public'::regnamespace and relkind in ('v', 'm')));
select pg_temp.ok('fonctions privilégiées : search_path fixé', '',
  (select coalesce(string_agg(proname, ',' order by proname), '') from pg_proc
   where pronamespace = 'public'::regnamespace and prosecdef
     and not exists (select 1 from unnest(proconfig) c where c like 'search_path=%')));

-- Listes complètes : tout nouvel accès doit être ajouté ici, donc décidé.
create function pg_temp.fonctions(qui text) returns text language sql as $$
  select coalesce(string_agg(proname, ' ' order by proname collate "C"), '') from pg_proc
  where pronamespace = 'public'::regnamespace and has_function_privilege(qui, oid, 'execute')
$$;
create function pg_temp.tables(qui text, droit text) returns text language sql as $$
  select coalesce(string_agg(relname, ' ' order by relname collate "C"), '') from pg_class
  where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')
    and case when droit = 'delete' then has_table_privilege(qui, oid, droit)
             else has_any_column_privilege(qui, oid, droit) end
$$;
select pg_temp.ok('visiteur : fonctions permises', 'record_article_view', pg_temp.fonctions('anon'));
select pg_temp.ok('connecté : fonctions permises', 'admin_list_users has_role is_admin newsletter_stats record_article_view', pg_temp.fonctions('authenticated'));
select pg_temp.ok('visiteur : tables lisibles', 'article_categories article_translations articles categories category_translations languages sources vulnerabilities', pg_temp.tables('anon', 'select'));
select pg_temp.ok('visiteur : aucune écriture', '',
  pg_temp.tables('anon', 'insert') || pg_temp.tables('anon', 'update') || pg_temp.tables('anon', 'delete'));
select pg_temp.ok('connecté : tables lisibles', 'admin_logs ai_analyses alerts article_categories article_translations article_views articles automation_logs bookmarks categories category_translations ingest_items languages newsletter_subscribers notifications profiles reading_history sources subscriptions user_favorite_categories user_preferences user_roles vulnerabilities', pg_temp.tables('authenticated', 'select'));
select pg_temp.ok('connecté : ajouts', 'alerts article_categories article_translations articles bookmarks categories category_translations languages reading_history sources user_favorite_categories user_preferences user_roles vulnerabilities', pg_temp.tables('authenticated', 'insert'));
select pg_temp.ok('connecté : modifications', 'alerts article_categories article_translations articles categories category_translations languages notifications profiles reading_history sources user_preferences user_roles vulnerabilities', pg_temp.tables('authenticated', 'update'));
select pg_temp.ok('connecté : suppressions', 'alerts article_categories article_translations articles bookmarks categories category_translations languages notifications reading_history sources user_favorite_categories user_preferences user_roles vulnerabilities', pg_temp.tables('authenticated', 'delete'));

-- Inscription -----------------------------------------------------------------
select pg_temp.ok('inscription : profil, préférences, rôle et abonnement gratuits', 'free free',
  (select ro.role || ' ' || s.plan from auth.users u
   join public.profiles p on p.id = u.id
   join public.user_preferences f on f.user_id = u.id
   join public.user_roles ro on ro.user_id = u.id
   join public.subscriptions s on s.user_id = u.id
   where u.email = 'lecteur@example.test'));

-- Articles --------------------------------------------------------------------
select pg_temp.ok('visiteur : 21 articles publiés et gratuits', '21',
  pg_temp.en('visiteur', 'select count(*) from articles'));
select pg_temp.ok('lecteur gratuit : pareil', '21',
  pg_temp.en('lecteur', 'select count(*) from articles'));
select pg_temp.ok('abonné Pro : article réservé en plus', '22',
  pg_temp.en('pro', 'select count(*) from articles'));
select pg_temp.ok('admin : tout', '23', pg_temp.en('admin', 'select count(*) from articles'));
select pg_temp.ok('analyse approfondie illisible par ' || q, 'refus',
  pg_temp.en(q, 'select deep_analysis from articles limit 1'))
from unnest(array['visiteur', 'lecteur', 'pro', 'admin']) q;
select pg_temp.ok('analyse approfondie absente de la recherche', '0', pg_temp.en('visiteur',
  $q$select count(*) from articles where search_vector @@ to_tsquery('simple', 'secretpremium')$q$));
select pg_temp.ok('un lecteur ne modifie pas un article', '0', pg_temp.en('lecteur',
  $q$with x as (update articles set title = 'pirate' returning 1) select count(*) from x$q$));
select pg_temp.ok('un lecteur ne crée pas d''article', 'refus', pg_temp.en('lecteur',
  $q$with x as (insert into articles (slug, title) values ('pirate', 'pirate') returning 1)
     select count(*) from x$q$));
select pg_temp.ok('admin modifie un article', '1', pg_temp.en('admin',
  $q$with x as (update articles set title = 'corrigé' where slug = 'article-test-1' returning 1)
     select count(*) from x$q$));
select pg_temp.ok('adresse du flux illisible par ' || q, 'refus',
  pg_temp.en(q, 'select feed_url from sources limit 1'))
from unnest(array['visiteur', 'lecteur']) q;

-- Comptes ---------------------------------------------------------------------
select pg_temp.ok('un lecteur ne se donne pas de rôle', '0', pg_temp.en('lecteur',
  $q$with x as (update user_roles set role = 'admin' returning 1) select count(*) from x$q$));
select pg_temp.ok('un lecteur ne voit que son rôle', '1',
  pg_temp.en('lecteur', 'select count(*) from user_roles'));
select pg_temp.ok('un lecteur ne voit que son profil', '1',
  pg_temp.en('lecteur', 'select count(*) from profiles'));
select pg_temp.ok('un lecteur modifie son seul profil', '1', pg_temp.en('lecteur',
  $q$with x as (update profiles set display_name = 'Nouveau' returning 1) select count(*) from x$q$));
select pg_temp.ok('un lecteur ne s''abonne pas lui-même', 'refus', pg_temp.en('lecteur',
  $q$with x as (update subscriptions set plan = 'pro' returning 1) select count(*) from x$q$));
select pg_temp.ok('liste des utilisateurs refusée au lecteur', 'refus',
  pg_temp.en('lecteur', 'select count(*) from admin_list_users()'));
select pg_temp.ok('liste des utilisateurs refusée au visiteur', 'refus',
  pg_temp.en('visiteur', 'select count(*) from admin_list_users()'));
select pg_temp.ok('liste des utilisateurs permise à l''admin', '3',
  pg_temp.en('admin', 'select count(*) from admin_list_users()'));

-- Vie privée : même un admin ne lit pas ce qu'un lecteur suit ou consulte. -----
insert into public.bookmarks (user_id, article_id)
select u.id, a.id from auth.users u, public.articles a
where u.email = 'lecteur@example.test' and a.slug = 'article-test-1';
insert into public.reading_history (user_id, article_id) select user_id, article_id from public.bookmarks;
insert into public.user_favorite_categories (user_id, category_id)
select u.id, c.id from auth.users u, public.categories c
where u.email = 'lecteur@example.test' and c.slug = 'cloud';
insert into public.alerts (user_id, name, keywords)
select id, 'privée', '{azure}' from auth.users where email = 'lecteur@example.test';
insert into public.notifications (user_id, type, title)
select id, 'system', 'privée' from auth.users where email = 'lecteur@example.test';
select pg_temp.ok(t || ' : visible par son propriétaire', '1',
    pg_temp.en('lecteur', 'select count(*) from ' || t)),
  pg_temp.ok(t || ' : invisible pour un autre lecteur', '0',
    pg_temp.en('pro', 'select count(*) from ' || t)),
  pg_temp.ok(t || ' : invisible pour l''admin', '0',
    pg_temp.en('admin', 'select count(*) from ' || t)),
  pg_temp.ok(t || ' : refusé au visiteur', 'refus',
    pg_temp.en('visiteur', 'select count(*) from ' || t))
from unnest(array['bookmarks', 'reading_history', 'user_favorite_categories', 'alerts',
                  'notifications']) t;
select pg_temp.ok('pas de favori au nom d''un autre', 'refus', pg_temp.en('pro',
  $q$with x as (insert into bookmarks (user_id, article_id)
       values ('aaaaaaaa-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002')
       returning 1) select count(*) from x$q$));

select 'RES', label, ok from r order by n;
rollback;
