# Résumé : développement AI-native (partie 1/5)

## L'idée centrale

Un agent de code écrit plus vite qu'on ne lit. Si la demande est floue, il comble les trous avec ses propres hypothèses et produit du code qui fonctionne mais ne correspond pas au besoin. Le travail humain se déplace : préciser l'intention, puis vérifier le résultat.

L'auteur (Alexey Grigorev) illustre avec une idée volontairement vague, « un outil de feedback hebdomadaire pour projets ». Sans cadrage, Claude Code a produit un CLI de suivi de statut avec 62 tests verts, alors que le besoin était un outil web de rétrospective « Start/Stop/Continue ».

## Les quatre niveaux d'« engineering »

| Niveau | Ce qu'il contrôle |
|---|---|
| Prompt | Un message dans une session |
| Contexte | Ce que l'agent sait au démarrage et peut trouver en cours de route |
| Boucle | Quand l'agent s'arrête |
| Graphe | Qui fait quoi quand il y a plusieurs agents |

## La méthode condensée

1. **Spec d'abord.** Brainstormer l'idée dans un chat (une question à la fois, réponses courtes), puis exporter le résultat en `_docs/plan.md`.
2. **Commits fréquents** après chaque décision, pour pouvoir relire et revenir en arrière.
3. **Choix de la stack** : demander plusieurs options avec compromis, sans code. Choisir une techno que l'on sait relire.
4. **Backlog** : demander `_docs/tasks.md` (tâches petites, indépendantes, la première étant un projet vide avec un test qui passe), l'ajuster, puis le migrer en issues GitHub. Les issues deviennent l'unique backlog.
5. **Contexte persistant** : `AGENTS.md` court (commandes, règles, liens vers les autres docs), plus si utilisation de Claude Code: `CLAUDE.md` contenant `@AGENTS.md`. Les documents spécialisés (`process.md`, `testing-guidelines.md`, `design-system.md`, `api.md`) sont chargés seulement quand ils sont pertinents. Ils sont vivants : après chaque correction, on demande à l'agent de les mettre à jour.
6. **Trois rôles d'agents**, chacun défini dans `_docs/team/` :
   - **PM** : affine la tâche selon un gabarit (objectif, critères d'acceptation vérifiables, hors périmètre avec lien vers une issue de suivi, contraintes). Aucun code. C'est l'étape où corriger une incompréhension coûte le moins cher.
   - **Ingénieur** : implémente une tâche affinée, écrit les tests, commite, ne ferme pas l'issue, signale par commentaire tout critère faux ou contradictoire.
   - **QA** : vérifie chaque critère contre le code réel, lance les tests, ne corrige rien, rend un verdict PASS/FAIL en commentaire d'issue. Il évite que l'agent « corrige sa propre copie ».
7. **Boucle** : `/goal <condition>` délègue au harnais (Claude Code, Codex) la reprise du travail tant que la condition d'arrêt n'est pas vraie. Cette condition doit être vérifiable (« tous les tests passent », pas « améliore le code »).
8. **Graphe** : la session principale devient orchestratrice. Elle lance PM, ingénieur et QA en sous-agents selon un cycle : prendre l'issue, grooming, implémentation, QA, retour à l'implémentation si FAIL, fermeture si PASS, répétition jusqu'à backlog vide. Lancement : `/goal work through the backlog`.

Réserve de l'auteur : l'orchestration complète coûte nettement plus de temps et de tokens. Souvent, un prompt simple ou une boucle avec le seul ingénieur suffit.

## Le kit de démarrage prêt à l'emploi

```
projet/
├── AGENTS.md
├── CLAUDE.md                  # une ligne : @AGENTS.md
└── _docs/
    ├── plan.md                # spec issue du brainstorming
    ├── process.md             # rôles + cycle de l'orchestrateur
    ├── task-template.md       # Goal / Acceptance criteria / Out of scope / Constraints
    └── team/
        ├── pm.md
        ├── software-engineer.md
        └── qa-engineer.md
```

**Contenu minimal de `AGENTS.md`** : commandes (install, tests complets, test unique), règle sur les dépendances (ne pas en ajouter sans demander), et liens conditionnels vers les documents de `_docs/`.

**Contenu minimal de `process.md`** : liste des rôles avec renvoi vers leur fichier, puis le cycle de l'orchestrateur et ses règles (ne jamais sauter le grooming, l'ingénieur ne ferme pas l'issue, QA ne corrige pas, fermeture uniquement après PASS).

**Séquence de démarrage** :
1. Brainstorm en chat, export en `plan.md`
2. `git init`, commit de `plan.md`
3. Choix de stack avec l'agent
4. Génération de `tasks.md`, relecture, migration en issues GitHub (`gh` authentifié requis)
5. Création de `AGENTS.md`, `process.md`, du gabarit et des trois rôles
6. Tâche 1 en session fraîche (projet vide, test vert)
7. `/goal work through the backlog`

## Points d'attention à adapter

- Les rôles et `AGENTS.md` de l'exemple supposent `uv` et `pytest`. À remplacer selon la stack.
- Le dépôt de référence est `retroloop` ; la méthode est détaillée dans « I Built an AI Agent Team for Software Development ».
- Les termes « loop engineering » (Addy Osmani, juin 2026) et « graph engineering » (juillet 2026) relèvent du vocabulaire récent. L'auteur précise lui-même que l'idée n'est pas neuve et que la boucle reste nécessaire dans un graphe.

Pour les prochaines parties, je peux compléter ce même kit au fur et à mesure (ajout des fichiers de déploiement, d'observabilité, des skills et sous-agents) afin d'obtenir un seul template final.