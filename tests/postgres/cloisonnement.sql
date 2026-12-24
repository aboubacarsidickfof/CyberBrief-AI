-- Données personnelles et données internes : chacun ne voit que les siennes.
begin;
create temp table r (n serial, label text, ok boolean);
create function pg_temp.ok(l text, attendu text, obtenu text) returns void language sql as $$
  insert into r (label, ok)
  values (case when attendu = obtenu then l else l || ' — obtenu : ' || coalesce(obtenu, 'rien') end,
          coalesce(attendu = obtenu, false))
$$;
create function pg_temp.compte(qui text) returns uuid language sql as $$
  select id from auth.users where email = qui || '@example.test'
$$;
-- Nombre de lignes lues, modifiées ou supprimées par ce compte, ou « refus ».
create function pg_temp.en(qui text, requete text) returns text language plpgsql as $$
declare resultat text; compte uuid := pg_temp.compte(qui); n bigint;
begin
  perform set_config('request.jwt.claims',
    case when compte is null then '' else jsonb_build_object('sub', compte)::text end, true);
  begin
    perform set_config('role', case when compte is null then 'anon' else 'authenticated' end, true);
    execute requete;
    get diagnostics n = row_count;
    resultat := n::text;
    reset role;
  exception when insufficient_privilege then resultat := 'refus';
  end;
  return resultat;
end $$;

-- Deux lignes par table personnelle : une au lecteur, une à l'abonné.
insert into user_favorite_categories (user_id, category_id)
  select u.id, c.id from auth.users u, categories c
  where u.email in ('lecteur@example.test', 'pro@example.test') and c.slug = 'cloud';
insert into bookmarks (user_id, article_id)
  select u.id, a.id from auth.users u, articles a
  where u.email in ('lecteur@example.test', 'pro@example.test') and a.slug = 'article-test-1';
insert into reading_history (user_id, article_id) select user_id, article_id from bookmarks;
insert into alerts (user_id, name) select user_id, 'Essai' from bookmarks;
insert into notifications (user_id, type, title) select user_id, 'system', 'Essai' from bookmarks;
insert into newsletter_subscribers (email, user_id)
  select u.email, u.id from auth.users u where u.email <> 'admin@example.test';

do $$ declare t text; begin
  foreach t in array array['profiles', 'user_roles', 'user_preferences', 'user_favorite_categories',
    'subscriptions', 'bookmarks', 'reading_history', 'alerts', 'notifications']
  loop
    perform pg_temp.ok(t || ' : le lecteur ne lit que ses lignes', '1',
      pg_temp.en('lecteur', format('select 1 from %I', t)));
    perform pg_temp.ok(t || ' : rien des autres', '0', pg_temp.en('lecteur',
      format('select 1 from %I where %I <> %L', t,
        case when t = 'profiles' then 'id' else 'user_id' end, pg_temp.compte('lecteur'))));
    perform pg_temp.ok(t || ' : fermée au visiteur', 'refus',
      pg_temp.en('visiteur', format('select 1 from %I', t)));
  end loop;
  foreach t in array array['user_favorite_categories', 'bookmarks', 'reading_history', 'alerts',
    'notifications']
  loop
    perform pg_temp.ok(t || ' : suppression limitée à ses lignes', '1',
      pg_temp.en('lecteur', format('delete from %I', t)));
    perform pg_temp.ok(t || ' : ligne de l''abonné conservée', '1',
      pg_temp.en('pro', format('select 1 from %I', t)));
  end loop;
end $$;
select pg_temp.ok('alerte au nom d''un autre : refusée', 'refus', pg_temp.en('lecteur',
  format('insert into alerts (user_id, name) values (%L, ''x'')', pg_temp.compte('pro'))));
select pg_temp.ok('lecture au nom d''un autre : refusée', 'refus', pg_temp.en('lecteur',
  format('insert into reading_history (user_id, article_id) select %L, id from articles limit 1',
    pg_temp.compte('pro'))));
select pg_temp.ok('abonnement : le lecteur ne change pas le sien', 'refus',
  pg_temp.en('lecteur', $q$update subscriptions set plan = 'pro'$q$));

-- Données internes : l'administrateur seul.
insert into ingest_items (url_hash, status) values (repeat('a', 64), 'received');
insert into ai_analyses (level, prompt_version) values ('quick_summary', 'v1');
insert into admin_logs (action) values ('essai');
insert into automation_logs (run_id, workflow_name, status) values ('r', 'w', 'success');
do $$ declare t text; begin
  foreach t in array array['ingest_items', 'ai_analyses', 'admin_logs', 'automation_logs'] loop
    perform pg_temp.ok(t || ' : invisible pour un abonné', '0',
      pg_temp.en('pro', format('select 1 from %I', t)));
    perform pg_temp.ok(t || ' : fermée au visiteur', 'refus',
      pg_temp.en('visiteur', format('select 1 from %I', t)));
    perform pg_temp.ok(t || ' : visible pour l''administrateur', '1',
      pg_temp.en('admin', format('select 1 from %I', t)));
    perform pg_temp.ok(t || ' : non modifiable, même par l''administrateur', 'refus',
      pg_temp.en('admin', format('delete from %I', t)));
  end loop;
end $$;

-- Contenus : ce qui est inactif ou en préparation reste caché.
insert into category_translations (category_id, locale, name)
  select id, 'fr', 'Cachée' from categories where slug = 'quantique';
insert into article_translations (article_id, locale, title, status)
  select id, 'en', 'Brouillon', 'draft' from articles where slug = 'article-test-1';
insert into article_translations (article_id, locale, title, status, validated_by, validated_at)
  select id, 'en', 'Publiée', 'published', pg_temp.compte('admin'), now()
  from articles where slug in ('article-test-7', 'article-test-13');
update sources set is_active = false;
do $$ declare qui text; begin
  foreach qui in array array['visiteur', 'lecteur'] loop
    perform pg_temp.ok(qui || ' : catégorie inactive cachée', '0',
      pg_temp.en(qui, $q$select 1 from categories where slug = 'quantique'$q$));
    perform pg_temp.ok(qui || ' : texte d''une catégorie inactive caché', '0',
      pg_temp.en(qui, $q$select 1 from category_translations where name = 'Cachée'$q$));
    perform pg_temp.ok(qui || ' : source inactive cachée', '0',
      pg_temp.en(qui, 'select id from sources'));
    perform pg_temp.ok(qui || ' : traduction en préparation, réservée ou de brouillon cachée', '0',
      pg_temp.en(qui, 'select title from article_translations'));
  end loop;
end $$;
select pg_temp.ok('abonné : traduction de l''article réservé', '1',
  pg_temp.en('pro', 'select title from article_translations'));
select pg_temp.ok('administrateur : toutes les traductions', '3',
  pg_temp.en('admin', 'select title from article_translations'));

select 'RES', label, ok from r order by n;
rollback;
