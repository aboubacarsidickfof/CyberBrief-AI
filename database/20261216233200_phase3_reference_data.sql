-- =============================================================================
-- CyberBrief AI — Phase 3 : données de référence
-- Langues actives et 12 catégories éditoriales avec leurs traductions FR/EN.
-- Aucune donnée fictive (article, source, CVE, utilisateur) n'est insérée.
-- =============================================================================

insert into public.languages (code, english_name, native_name, is_active, is_default, sort_order)
values
  ('fr', 'French', 'Français', true, true, 1),
  ('en', 'English', 'English', true, false, 2)
on conflict (code) do nothing;

insert into public.categories (slug, icon, sort_order)
values
  ('vulnerabilities', 'Bug', 1),
  ('ransomware-malware', 'Biohazard', 2),
  ('threat-actors', 'Crosshair', 3),
  ('network', 'Network', 4),
  ('cloud', 'Cloud', 5),
  ('application', 'CodeXml', 6),
  ('supply-chain', 'PackageCheck', 7),
  ('ai', 'BrainCircuit', 8),
  ('data-privacy', 'Database', 9),
  ('industrial', 'Factory', 10),
  ('regulation', 'Scale', 11),
  ('incident-response', 'Siren', 12)
on conflict (slug) do nothing;

insert into public.category_translations (category_id, locale, name, description)
select c.id, v.locale, v.name, v.description
from (
  values
    ('vulnerabilities', 'fr', 'Vulnérabilités', 'Failles, correctifs et avis de sécurité exploitables.'),
    ('vulnerabilities', 'en', 'Vulnerabilities', 'Flaws, patches and actionable security advisories.'),
    ('ransomware-malware', 'fr', 'Ransomwares & malwares', 'Campagnes, modes opératoires et indicateurs de compromission.'),
    ('ransomware-malware', 'en', 'Ransomware & malware', 'Campaigns, tradecraft and indicators of compromise.'),
    ('threat-actors', 'fr', 'Groupes de menaces', 'Acteurs, motivations et évolutions des menaces ciblées.'),
    ('threat-actors', 'en', 'Threat actors', 'Actors, motivations and shifts in targeted threats.'),
    ('network', 'fr', 'Sécurité réseau', 'Protocoles, équipements et périmètre exposé.'),
    ('network', 'en', 'Network security', 'Protocols, devices and exposed perimeter.'),
    ('cloud', 'fr', 'Sécurité cloud', 'Configurations, identités et services hébergés.'),
    ('cloud', 'en', 'Cloud security', 'Configurations, identities and hosted services.'),
    ('application', 'fr', 'Sécurité applicative', 'Développement sécurisé, chaîne logicielle et API.'),
    ('application', 'en', 'Application security', 'Secure development, software pipeline and APIs.'),
    ('supply-chain', 'fr', 'Chaîne d''approvisionnement', 'Dépendances, tiers et risques liés aux fournisseurs.'),
    ('supply-chain', 'en', 'Supply chain', 'Dependencies, third parties and supplier risk.'),
    ('ai', 'fr', 'IA & cybersécurité', 'Usages malveillants, sécurité des modèles et défenses assistées par IA.'),
    ('ai', 'en', 'AI & cybersecurity', 'Malicious use, model security and AI-assisted defences.'),
    ('data-privacy', 'fr', 'Données & vie privée', 'Fuite de données, protection et conformité des traitements.'),
    ('data-privacy', 'en', 'Data & privacy', 'Data breaches, protection and processing compliance.'),
    ('industrial', 'fr', 'Systèmes industriels', 'Sécurité des environnements ICS, SCADA et OT.'),
    ('industrial', 'en', 'Industrial systems', 'ICS, SCADA and OT environment security.'),
    ('regulation', 'fr', 'Réglementation & conformité', 'Normes, directives et obligations réglementaires.'),
    ('regulation', 'en', 'Regulation & compliance', 'Standards, directives and regulatory obligations.'),
    ('incident-response', 'fr', 'Réponse à incident', 'Détection, confinement, remédiation et retours d''expérience.'),
    ('incident-response', 'en', 'Incident response', 'Detection, containment, remediation and lessons learned.')
) as v(slug, locale, name, description)
join public.categories c on c.slug = v.slug
on conflict (category_id, locale) do nothing;
