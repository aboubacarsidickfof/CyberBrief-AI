# Plan : utilisateurs, catégories, traductions

Spec : `docs/superpowers/specs/2026-12-24-utilisateurs-traductions-design.md`

- [x] **1. Faille** : migrations, lecture serveur de `deep_analysis` (`src/server/queries/news.ts`, `src/server/admin/repository.ts`), `scripts/verify-database.mjs`.
- [x] **2. Utilisateurs** : `changeUserRole` (`src/server/admin/users.ts`), pages `/admin/users`.
- [x] **3. Catégories** : `saveCategory` (`src/server/admin/categories.ts`), pages `/admin/categories`.
- [x] **4. Traductions** : `translateArticle` (`src/server/ai/translate.ts`), `manageTranslation` (`src/server/admin/translation.ts`), page `/admin/articles/[id]/translation`.
- [x] **5. Vérification sur base jetable et navigateur, documentation, commit.**
