# Plan : sources et suivi

Spec : `docs/superpowers/specs/2026-12-24-sources-suivi-design.md`

- [x] **1. Coût du mois** : `summarizeUsage(fetchPage)` dans `src/server/ai/usage.ts`, utilisé par le plafond et le suivi (`verify:ai`).
- [x] **2. Sources** : `parseSourceForm` (`src/lib/validation/admin-sources.ts`), `saveSource` (`src/server/admin/sources.ts`), dépôt et action (`verify:admin`).
- [x] **3. Pages** : onglets, liste et fiche des sources, suivi, textes FR/EN.
- [x] **4. Workflow n8n** : résumé signé vers `/logs`, code du nœud exécuté dans `verify:automation`.
- [x] **5. Vérification navigateur, documentation, commit.**
