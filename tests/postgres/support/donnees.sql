-- Données d'essai, uniquement pour la base jetable. Jamais dans une vraie base.
-- Articles 1 à 23 : publiés, sauf 13 (à relire) ; 7 est réservé aux abonnés.

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
('aaaaaaaa-0000-4000-8000-000000000001', 'admin@example.test', '{"display_name":"Admin Test"}', now()),
('aaaaaaaa-0000-4000-8000-000000000002', 'lecteur@example.test', '{"display_name":"Lecteur"}', now()),
('aaaaaaaa-0000-4000-8000-000000000004', 'pro@example.test', '{"display_name":"Pro"}', now());

update public.user_roles set role = 'admin'
where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.user_roles set role = 'pro'
where user_id = 'aaaaaaaa-0000-4000-8000-000000000004';

insert into public.sources (id, name, slug, kind, feed_url, reliability) values
('cccccccc-0000-4000-8000-000000000001', 'Source test', 'source-test', 'official',
 'https://vendor.example/feed', 5);

insert into public.categories (slug, is_active) values ('quantique', false);

insert into public.articles (
  id, slug, status, criticality, is_premium, source_url, source_name, original_locale,
  original_title, title, summary, deep_analysis, published_at, validated_at, validated_by
)
select
  ('bbbbbbbb-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'article-test-' || n,
  (case when n = 13 then 'pending_review' else 'published' end)::public.article_status,
  (case when n = 1 then 'critical' else (array['low', 'high', 'critical'])[n % 3 + 1] end)
    ::public.criticality_level,
  n = 7,
  'https://vendor.example/a/' || n,
  'Éditeur test',
  'en',
  'Test advisory ' || n,
  'Article de test ' || n,
  'Résumé de test.',
  'SECRETPREMIUM',
  case when n <> 13 then now() - interval '2 days' end,
  case when n <> 13 then now() - interval '2 days' end,
  case when n <> 13 then 'aaaaaaaa-0000-4000-8000-000000000001'::uuid end
from generate_series(1, 23) n;
