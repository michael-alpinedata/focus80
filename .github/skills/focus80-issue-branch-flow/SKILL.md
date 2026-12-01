---
name: focus80-issue-branch-flow
description: Applique le workflow une issue, une branche, une PR, petits commits atomiques et respect strict des critères d'acceptation pour Focus80.
---

# Workflow Issue & Branche (Focus80)

- Traite une seule issue GitHub à la fois sur sa branche dédiée (`issue-<number>-<short-slug>`) créée depuis la dernière version de `origin/main`.
- Ne travaille jamais directement sur `main` et ne réutilise jamais une branche pour une autre issue.
- Lis les critères d'acceptation avant de coder et avant de conclure ; ne modifie pas les critères d'acceptation de l'issue.
- Découpe le travail en petits commits atomiques et cohérents, incluant les tests associés et sans mélanger de modifications hors périmètre.
- N'ajoute pas de dépendance dans `package.json` sans demander explicitement.
- Si un point est ambigu ou contradictoire, signale-le clairement plutôt que de deviner.