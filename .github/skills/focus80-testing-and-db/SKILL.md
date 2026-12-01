---
name: focus80-testing-and-db
description: Guide l'exécution ciblée des tests Node et les garde-fous Supabase / base distante selon le poste de travail.
---

# Tests & Garde-fous Base (Focus80)

- Lance les tests unitaires/d'intégration avec `npm test` ou `node --test` ; pour itérer rapidement sur un seul fichier, cible `node --test tests/<fichier>.test.cjs`.
- Vérifie toujours la référence du projet lié (`focus80-dev` / `gmsyrbxpgjvayuwdbcqt`) avant toute opération sur la base distante.
- Sur une machine sans Docker ni WSL2 : n'installe pas Docker/Podman/WSL2, ne démarre pas de stack locale Supabase et n'exécute pas `npx supabase test db --remote` ; exécute les fichiers SQL/pgTAP directement via `psql` ou l'éditeur SQL Supabase (avec `pgtap` activé dans `extensions`).
- Sur un poste avec WSL2 (24 Go RAM) et Docker : garde les fichiers de travail côté système Linux WSL2 pour éviter la lenteur `/mnt/c/...` et ne laisse pas une divergence d'environnement contourner les règles de `AGENTS.md` et `_docs/process.md`.
- Ne marque pas un critère d'acceptation base de données comme validé uniquement par la lecture d'une migration ou un test unitaire.