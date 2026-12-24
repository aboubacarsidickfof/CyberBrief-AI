-- E-mails d'alerte : regroupement, horaires, reprises, désinscription.
begin;
create temp table r(n serial, label text, ok boolean);
create temp table got(email_id uuid,email text,locale text,unsubscribe_token uuid,total bigint,articles jsonb);
create function pg_temp.run(t timestamptz) returns bigint language plpgsql as $$ begin delete from got; insert into got select * from claim_alert_emails(20,t); return (select count(*) from got); end $$;
create function pg_temp.chk(t timestamptz, n int, c text) returns boolean language plpgsql as $$ declare k bigint; b boolean; begin k:=pg_temp.run(t); execute 'select '||c into b; return k=n and coalesce(b,false); end $$;
create function pg_temp.who(e text) returns uuid language sql as $$ select id from auth.users where email=e||'@example.test' $$;
create function pg_temp.notif(e text, a text, t timestamptz) returns void language sql as $$ insert into notifications(user_id,type,title,body,article_id,created_at) select pg_temp.who(e),'new_article',title,'Alerte test',id,t from articles where slug=a $$;
create function pg_temp.pref(e text, f alert_frequency, s timestamptz) returns void language plpgsql as $$ begin update user_preferences set email_notifications=false where user_id=pg_temp.who(e); alter table user_preferences disable trigger user_preferences_track_email_activation; update user_preferences set email_notifications=true,alert_frequency=f,email_since=s where user_id=pg_temp.who(e); alter table user_preferences enable trigger user_preferences_track_email_activation; end $$;
delete from notifications;
insert into r(label,ok) select 'desactive pour tous', not exists(select 1 from user_preferences where email_notifications);
update user_preferences set email_notifications=true where user_id=pg_temp.who('pro');
insert into r(label,ok) select 'activation datee', (select email_since=now() from user_preferences where user_id=pg_temp.who('pro'));
update user_preferences set email_since='2000-01-01' where user_id=pg_temp.who('pro');
insert into r(label,ok) select 'date non modifiable par un client', (select email_since=now() from user_preferences where user_id=pg_temp.who('pro'));
update user_preferences set email_notifications=false;
-- immediat
update user_roles set role='free', from_subscription=false where user_id=pg_temp.who('lecteur');
select pg_temp.pref('lecteur','instant','2027-01-04 00:00+01');
select pg_temp.notif('lecteur','article-test-1','2027-01-03 12:00+01');
insert into r(label,ok) select 'anterieure a l activation ignoree', pg_temp.run('2027-01-05 10:00+01')=0;
select pg_temp.notif('lecteur','article-test-10','2027-01-05 09:00+01'), pg_temp.notif('lecteur','article-test-11','2027-01-05 09:30+01'), pg_temp.notif('lecteur','article-test-7','2027-01-05 09:30+01'), pg_temp.notif('lecteur','article-test-13','2027-01-05 09:30+01');
insert into r(label,ok) select 'un seul e-mail groupe', pg_temp.run('2027-01-05 10:00+01')=1;
insert into r(label,ok) select 'premium et non publie exclus, plus recent d abord', (select total=2 and articles->0->>'slug'='article-test-11' and articles->1->>'slug'='article-test-10' and email='lecteur@example.test' from got);
create temp table b1 as select * from got;
insert into r(label,ok) select 'deja reserve', pg_temp.run('2027-01-05 10:05+01')=0;
insert into r(label,ok) select 'sans reponse : meme lot rendu', pg_temp.chk('2027-01-05 10:16+01',1,$q$(select email_id from got)=(select email_id from b1)$q$);
select finish_alert_email((select email_id from b1),'released');
insert into r(label,ok) select 'lot retente non libere', exists(select 1 from alert_emails where id=(select email_id from b1) and status='sending');
insert into r(label,ok) select 'abandon apres 23 h', pg_temp.chk('2027-01-06 09:01+01',0,$q$(select status from alert_emails where id=(select email_id from b1))='abandoned'$q$);
select pg_temp.notif('lecteur','article-test-12','2027-01-06 09:30+01');
insert into r(label,ok) select 'nouveau lot', pg_temp.chk('2027-01-06 09:45+01',1,$q$(select total from got)=1$q$);
create temp table b2 as select * from got;
select finish_alert_email((select email_id from b2),'released');
insert into r(label,ok) select 'libere puis repris avec une autre cle', pg_temp.chk('2027-01-06 09:46+01',1,$q$(select email_id from got)<>(select email_id from b2)$q$);
select finish_alert_email((select email_id from got),'sent');
insert into r(label,ok) select 'envoye : plus jamais rendu', pg_temp.run('2027-01-06 12:00+01')=0;
select pg_temp.notif('lecteur','article-test-14','2027-01-06 13:00+01'); update notifications set read_at=now() where article_id=(select id from articles where slug='article-test-14');
insert into r(label,ok) select 'deja lue sur le site', pg_temp.run('2027-01-06 13:15+01')=0;
-- quotidien (ete et hiver)
select pg_temp.pref('pro','daily','2027-01-01 00:00+01');
select pg_temp.notif('pro','article-test-7','2027-01-06 07:59+01'), pg_temp.notif('pro','article-test-10','2027-01-06 08:01+01');
insert into r(label,ok) select 'quotidien : rien avant 8 h', pg_temp.run('2027-01-06 07:59:30+01')=0;
insert into r(label,ok) select 'quotidien : premium pour pro, avant 8 h seulement', pg_temp.chk('2027-01-06 08:10+01',1,$q$(select total=1 and articles->0->>'slug'='article-test-7' from got)$q$);
select finish_alert_email((select email_id from got),'sent');
insert into r(label,ok) select 'quotidien : une fois par jour', pg_temp.run('2027-01-06 20:00+01')=0;
insert into r(label,ok) select 'quotidien : le lendemain, meme en retard', pg_temp.chk('2027-01-07 15:00+01',1,$q$(select total from got)=1$q$);
select finish_alert_email((select email_id from got),'sent');
select pg_temp.notif('pro','article-test-11','2027-07-01 07:30+02');
insert into r(label,ok) select 'heure d ete : 8 h a Paris', pg_temp.run('2027-07-01 07:50+02')=0 and pg_temp.run('2027-07-01 08:01+02')=1;
select finish_alert_email((select email_id from got),'sent');
-- hebdomadaire : lundi 11 janvier 2027
delete from notifications;
select pg_temp.pref('pro','weekly','2027-01-01 00:00+01'); select pg_temp.notif('pro','article-test-12','2027-01-08 12:00+01');
insert into r(label,ok) select 'hebdomadaire : pas le dimanche', pg_temp.run('2027-01-10 12:00+01')=0;
insert into r(label,ok) select 'hebdomadaire : lundi 8 h', pg_temp.run('2027-01-11 07:59+01')=0 and pg_temp.run('2027-01-11 08:05+01')=1;
insert into r(label,ok) select 'jeton stable', (select count(*) from email_unsubscribe_tokens)=2;
-- desinscription pendant une attente
insert into r(label,ok) select 'jeton inconnu', not unsubscribe_alert_emails(gen_random_uuid());
insert into r(label,ok) select 'desinscription', unsubscribe_alert_emails((select unsubscribe_token from got));
insert into r(label,ok) select 'desinscription enregistree', (select not email_notifications and email_since is null from user_preferences where user_id=pg_temp.who('pro'));
insert into r(label,ok) select 'lot en attente non renvoye apres desinscription', pg_temp.run('2027-01-11 08:30+01')=0;
-- adresse non confirmee
select pg_temp.pref('pro','instant','2027-01-01 00:00+01'); select pg_temp.notif('pro','article-test-14','2027-01-12 12:00+01'); update auth.users set email_confirmed_at=null where id=pg_temp.who('pro');
insert into r(label,ok) select 'adresse non confirmee', pg_temp.run('2027-01-12 12:15+01')=0;
update auth.users set email_confirmed_at=now() where id=pg_temp.who('pro');
-- anglais
update profiles set locale='en' where id=pg_temp.who('pro');
insert into article_translations(article_id,locale,title,status,validated_by,validated_at) select id,'en','English title','published',pg_temp.who('admin'),now() from articles where slug='article-test-14' on conflict(article_id,locale) do update set title=excluded.title,status='published',validated_by=excluded.validated_by,validated_at=now();
insert into r(label,ok) select 'titre anglais publie', pg_temp.chk('2027-01-12 12:15+01',1,$q$(select locale='en' and articles->0->>'title'='English title' from got)$q$);
insert into r(label,ok) select 'clients sans aucun droit', not exists(select 1 from unnest(array['anon','authenticated']) c cross join unnest(array['alert_emails','alert_email_items','email_unsubscribe_tokens']) t where has_table_privilege(c,t,'select,insert,update,delete')) and not exists(select 1 from unnest(array['anon','authenticated']) c cross join unnest(array['claim_alert_emails(integer,timestamptz)','finish_alert_email(uuid,text)','unsubscribe_alert_emails(uuid)','alert_email_candidates()']) f where has_function_privilege(c,f,'execute'));
delete from auth.users where id=pg_temp.who('lecteur');
insert into r(label,ok) select 'compte supprime : traces effacees', (select count(*) from email_unsubscribe_tokens)=1;
select 'RES', label, ok from r order by n;
rollback;
