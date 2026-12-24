-- Alertes : correspondance avec les articles, limites par offre.
begin;
create temp table r(n serial,label text,ok boolean);
create function pg_temp.ok(l text,b boolean) returns void language sql as $$ insert into r(label,ok) values(l,coalesce(b,false)) $$;
\set L '''aaaaaaaa-0000-4000-8000-000000000002'''
\set P '''aaaaaaaa-0000-4000-8000-000000000004'''
\set A '''aaaaaaaa-0000-4000-8000-000000000001'''
create temp table cas(n serial, nom text, attendu boolean, kw text[], cat text[], crit criticality_level, actif boolean default true, premium boolean default false, depuis interval default '-1 hour');
insert into cas(nom,attendu,kw,cat,crit) values
('accents et majuscules',true,'{HOPITAUX}','{}',null),
('expression',true,'{zero day}','{}',null),
('cve',true,'{CVE-2026-1234}','{}',null),
('partie de mot',false,'{hopi}','{}',null),
('apostrophe',true,'{agence}','{}',null),
('un mot sur deux',true,'{absent,azure}','{}',null),
('categorie',true,'{}','{cloud}',null),
('autre categorie',false,'{}','{ai}',null),
('categorie inactive',false,'{}','{quantique}',null),
('criticite egale',true,'{}','{}','high'),
('criticite trop haute',false,'{}','{}','critical'),
('mot oui, categorie non',false,'{azure}','{ai}',null),
('sans critere',false,'{}','{}',null),
('mot vide',false,'{+++}','{}',null),
('joker sql',false,'{%}','{}',null);
insert into cas(nom,attendu,kw,cat,actif) values('en pause',false,'{azure}','{}',false);
insert into cas(nom,attendu,kw,cat,premium) values('premium, gratuit',false,'{azure}','{}',true);
insert into cas(nom,attendu,kw,cat,depuis) values('creee apres publication',false,'{azure}','{}','1 hour');
update articles set title=E'Alerte de l\'Agence : zéro-day CVE-2026-1234 visant des Hôpitaux', summary='Azure touché.',criticality='high',published_at=now(),status='published' where slug='article-test-12';
delete from article_categories where article_id=(select id from articles where slug='article-test-12');
insert into article_categories(article_id,category_id) select (select id from articles where slug='article-test-12'),id from categories where slug in('cloud','quantique');
do $$ declare c cas; got bool; art uuid:=(select id from articles where slug='article-test-12'); u uuid:='aaaaaaaa-0000-4000-8000-000000000002';
begin for c in select * from cas order by n loop
 delete from alerts; delete from notifications; delete from article_alert_runs;
 update articles set is_premium=c.premium where id=art;
 insert into alerts(user_id,name,keywords,category_ids,min_criticality,is_active,created_at) values(u,c.nom,c.kw,array(select id from categories where slug=any(c.cat)),c.crit,c.actif,now()+c.depuis);
 set local role service_role; perform notify_article_alerts(art); reset role;
 got:=exists(select 1 from notifications where user_id=u);
 perform pg_temp.ok('correspondance : '||c.nom,got=c.attendu); end loop; end $$;
-- plusieurs alertes et lecteurs, premium pour un Pro, renvoi
delete from alerts; delete from notifications; delete from article_alert_runs; update articles set is_premium=true where slug='article-test-12';
insert into alerts(user_id,name,keywords,created_at) values(:P,'p1','{azure}',now()-interval '2 h'),(:P,'p2','{cve}',now()-interval '1 h'),(:L,'l1','{azure}',now()-interval '1 h');
insert into notifications(user_id,type,title,created_at) values(:L,'system','vieille',now()-interval '91 days');
select notify_article_alerts(id) from articles where slug='article-test-12';
select pg_temp.ok('premium : le Pro seul, une notification pour deux alertes',(select count(*)=1 and bool_and(user_id=:P) from notifications where type='new_article'));
select pg_temp.ok('notification de plus de 90 jours effacee',not exists(select 1 from notifications where title='vieille'));
delete from notifications; 
select notify_article_alerts(id) from articles where slug='article-test-12';
select pg_temp.ok('second passage : rien',not exists(select 1 from notifications));
select notify_article_alerts(id) from articles where slug='article-test-13';
select pg_temp.ok('brouillon : rien',not exists(select 1 from notifications) and not exists(select 1 from article_alert_runs where article_id=(select id from articles where slug='article-test-13')));
delete from alerts; 
do $$ begin for i in 1..3 loop insert into alerts(user_id,name) values('aaaaaaaa-0000-4000-8000-000000000002','x'||i); end loop;
 begin insert into alerts(user_id,name) values('aaaaaaaa-0000-4000-8000-000000000002','x4'); perform pg_temp.ok('limite gratuite',false); exception when others then perform pg_temp.ok('limite gratuite : 3',sqlerrm like '%alert_limit%'); end;
 for i in 1..20 loop insert into alerts(user_id,name) values('aaaaaaaa-0000-4000-8000-000000000004','y'||i); end loop;
 begin insert into alerts(user_id,name) values('aaaaaaaa-0000-4000-8000-000000000004','y21'); perform pg_temp.ok('limite pro',false); exception when others then perform pg_temp.ok('limite pro : 20',sqlerrm like '%alert_limit%'); end; end $$;
do $$ begin insert into alerts(user_id,name,keywords) select 'aaaaaaaa-0000-4000-8000-000000000001','trop',array_agg('m'||i) from generate_series(1,11) i; perform pg_temp.ok('taille bornee',false); exception when check_violation then perform pg_temp.ok('taille bornee',true); end $$;
select 'RES',label,ok from r order by n;
rollback;
