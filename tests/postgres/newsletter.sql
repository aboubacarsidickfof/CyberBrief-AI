-- Newsletter : double confirmation, numéro du jeudi, limites.
begin;
create temp table r(n serial, label text, ok boolean);
create temp table got(delivery_id uuid,email text,locale text,unsubscribe_token uuid,articles jsonb);
create function pg_temp.run(t timestamptz, l int default 20, dl int default 70) returns bigint language plpgsql as $$ begin delete from got; insert into got select * from claim_newsletter(l,dl,t); return (select count(*) from got); end $$;
create function pg_temp.ok(l text, c text) returns void language plpgsql as $$ declare b boolean; begin execute 'select '||c into b; insert into r(label,ok) values(l,coalesce(b,false)); end $$;
create function pg_temp.sub(e text, t timestamptz, loc text default 'fr') returns void language sql as $$ insert into newsletter_subscribers(email,locale,status,confirmed_at) values(e,loc,'confirmed',t) $$;
create function pg_temp.pub(s text, t timestamptz) returns void language sql as $$ update articles set published_at=t where slug=s $$;
delete from newsletter_subscribers;
-- inscription
select pg_temp.ok('nouvelle adresse', $q$request_newsletter('ada@example.test','fr','h1','v1')='send'$q$);
select pg_temp.ok('en attente, non confirmee', $q$(select status='pending' and confirmed_at is null from newsletter_subscribers where email='ada@example.test')$q$);
select pg_temp.ok('redemande immediate : rien', $q$request_newsletter('ada@example.test','fr','h2','v1')='skip'$q$);
select pg_temp.ok('ancien lien toujours valable', $q$confirm_newsletter('h1')$q$);
select pg_temp.ok('second clic', $q$confirm_newsletter('h1')$q$);
select pg_temp.ok('jeton inconnu', $q$not confirm_newsletter('zz')$q$);
select pg_temp.ok('deja inscrit : rien', $q$request_newsletter('ada@example.test','en','h3','v1')='skip'$q$);
select pg_temp.ok('deja inscrit : inchange', $q$(select status='confirmed' and locale='fr' from newsletter_subscribers where email='ada@example.test')$q$);
select request_newsletter('b@example.test','fr','hb','v1');
update newsletter_subscribers set confirmation_sent_at=now()-interval '49 hours' where email='b@example.test';
select pg_temp.ok('lien expire apres 48 h', $q$not confirm_newsletter('hb')$q$);
select pg_temp.ok('nouvelle demande apres expiration', $q$request_newsletter('b@example.test','fr','hb2','v1')='send'$q$);
select pg_temp.ok('ancien lien remplace', $q$not confirm_newsletter('hb')$q$);
select pg_temp.ok('limite par visiteur', $q$request_newsletter('c@example.test','fr','hc','v1')='limited'$q$);
select pg_temp.ok('limite : aucune trace', $q$not exists(select 1 from newsletter_subscribers where email='c@example.test')$q$);
select release_newsletter_request('hb2');
select pg_temp.ok('envoi rate : redemande permise', $q$request_newsletter('b@example.test','fr','hb3','v2')='send'$q$);
insert into newsletter_requests(visitor_hash,email_sent) select 'x'||g,true from generate_series(1,40) g;
select pg_temp.ok('limite generale, meme pour un inscrit', $q$request_newsletter('d@example.test','fr','hd','v3')='limited' and request_newsletter('ada@example.test','fr','hd','v3')='limited'$q$);
delete from newsletter_requests;
-- desinscription
select pg_temp.ok('desinscription', $q$unsubscribe_newsletter((select unsubscribe_token from newsletter_subscribers where email='ada@example.test'))$q$);
select pg_temp.ok('ancien lien de confirmation mort', $q$not confirm_newsletter('h1')$q$);
update newsletter_subscribers set confirmation_sent_at=now()-interval '1 day' where email='ada@example.test';
select pg_temp.ok('reinscription possible', $q$request_newsletter('ada@example.test','fr','h9','v4')='send' and confirm_newsletter('h9')$q$);
-- numero : jeudi 14 janvier 2027 8 h
delete from newsletter_subscribers;
update articles set published_at='2026-01-01' where status='published';
select pg_temp.pub('article-test-1','2027-01-13 10:00+01'), pg_temp.pub('article-test-3','2027-01-12 10:00+01'), pg_temp.pub('article-test-4','2027-01-11 10:00+01'), pg_temp.pub('article-test-7','2027-01-12 10:00+01'), pg_temp.pub('article-test-5','2027-01-14 08:30+01'), pg_temp.pub('article-test-6','2027-01-06 10:00+01');
select pg_temp.sub('un@example.test','2027-01-10 10:00+01'), pg_temp.sub('two@example.test','2027-01-10 10:00+01','en'), pg_temp.sub('tard@example.test','2027-01-14 09:00+01');
insert into newsletter_subscribers(email,status,confirmation_sent_at) values('attente@example.test','pending','2027-01-14 07:00+01');
select pg_temp.ok('avant 8 h : numero precedent, sans abonne', $q$pg_temp.run('2027-01-14 07:59+01')=0$q$);
select pg_temp.ok('jeudi 8 h : confirmes avant seulement', $q$pg_temp.run('2027-01-14 08:01+01')=2$q$);
select pg_temp.ok('selection : critique d abord, sans premium, dans la semaine', $q$(select string_agg(x->>'slug',',') from got, jsonb_array_elements(articles) x where email='un@example.test')='article-test-1,article-test-4,article-test-3'$q$);
create temp table g1 as select * from got;
select pg_temp.ok('deja reserves', $q$pg_temp.run('2027-01-14 08:05+01')=0$q$);
select finish_newsletter_delivery((select delivery_id from g1 where email='un@example.test'),'sent');
select pg_temp.ok('sans reponse : un seul rendu', $q$pg_temp.run('2027-01-14 08:16+01')=1$q$);
select pg_temp.ok('... avec la meme cle', $q$(select delivery_id from got)=(select delivery_id from g1 where email='two@example.test')$q$);
select finish_newsletter_delivery((select delivery_id from got),'released');
select pg_temp.ok('retente : cle gardee', $q$(select count(*)=2 from newsletter_deliveries)$q$);
select unsubscribe_newsletter((select unsubscribe_token from g1 where email='two@example.test'));
select pg_temp.ok('desinscrit entre-temps : rien', $q$pg_temp.run('2027-01-14 08:30+01')=0$q$);
-- numero suivant
select pg_temp.ok('semaine suivante : abonne tardif inclus', $q$pg_temp.run('2027-01-21 08:10+01')=2$q$);
select pg_temp.ok('contenu du numero suivant', $q$(select string_agg(distinct x->>'slug',',') from got, jsonb_array_elements(articles) x)='article-test-5'$q$);
select finish_newsletter_delivery(delivery_id,'released') from got;
select pg_temp.ok('libere puis limite par jour', $q$pg_temp.run('2027-01-21 08:11+01',20,1)=1$q$);
select finish_newsletter_delivery(delivery_id,'sent') from got;
select pg_temp.ok('plafond du jour atteint', $q$pg_temp.run('2027-01-21 09:00+01',20,1)=0$q$);
select pg_temp.ok('le reste le lendemain', $q$pg_temp.run('2027-01-22 09:00+01',20,1)=1$q$);
select finish_newsletter_delivery(delivery_id,'sent') from got;
update articles set status='pending_review', published_at=null, validated_by=null, validated_at=null where slug='article-test-5';
select pg_temp.sub('neuf@example.test','2027-01-20 10:00+01');
select pg_temp.ok('tout depublie : rien', $q$pg_temp.run('2027-01-22 10:00+01')=0$q$);
select pg_temp.ok('semaine vide : rien', $q$pg_temp.run('2027-01-28 09:00+01')=0$q$);
select pg_temp.ok('attente effacee apres 7 jours', $q$not exists(select 1 from newsletter_subscribers where email='attente@example.test')$q$);
-- droits
select pg_temp.ok('clients : aucun droit', $q$not exists(select 1 from unnest(array['anon','authenticated']) c cross join unnest(array['request_newsletter(text,text,text,text)','release_newsletter_request(text)','confirm_newsletter(text)','unsubscribe_newsletter(uuid)','claim_newsletter(integer,integer,timestamptz)','finish_newsletter_delivery(uuid,text)']) f where has_function_privilege(c,f,'execute')) and not exists(select 1 from unnest(array['anon','authenticated']) c cross join unnest(array['newsletter_requests','newsletter_issues','newsletter_issue_articles','newsletter_deliveries']) t where has_table_privilege(c,t,'select,insert,update,delete'))$q$);
select pg_temp.ok('jetons illisibles, modification refusee', $q$not has_column_privilege('authenticated','newsletter_subscribers','unsubscribe_token','select') and not has_column_privilege('authenticated','newsletter_subscribers','confirmation_token_hash','select') and not has_table_privilege('authenticated','newsletter_subscribers','update') and has_column_privilege('authenticated','newsletter_subscribers','status','select')$q$);
-- compte supprime
select pg_temp.sub('lecteur@example.test','2027-01-01'), pg_temp.sub('pro@example.test','2027-01-01');
update auth.users set email_confirmed_at=null where email='pro@example.test';
delete from auth.users where email in ('lecteur@example.test','pro@example.test');
select pg_temp.ok('compte supprime : abonnement efface', $q$not exists(select 1 from newsletter_subscribers where email='lecteur@example.test')$q$);
select pg_temp.ok('adresse jamais confirmee : abonnement garde', $q$exists(select 1 from newsletter_subscribers where email='pro@example.test')$q$);
select 'RES', label, ok from r order by n;
rollback;
