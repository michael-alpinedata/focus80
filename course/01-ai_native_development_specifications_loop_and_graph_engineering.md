# Développement AI-native : méthode et kit de démarrage (partie 1/5)

Source : Alexey Grigorev, AI Dev Tools Zoomcamp.

## Principe

Un agent de code écrit plus vite qu'on ne lit. Si la demande est floue, il comble les trous avec ses propres hypothèses. Le travail humain consiste à préciser l'intention avant le code, puis à vérifier le résultat.

| Niveau | Ce qu'il contrôle |
|---|---|
| Prompt | Un message dans une session |
| Contexte | Ce que l'agent sait au démarrage (`AGENTS.md`, `_docs/`) |
| Boucle | Quand l'agent s'arrête (`/goal <condition vérifiable>`) |
| Graphe | Qui fait quoi avec plusieurs agents (PM, ingénieur, QA) |

## Utilisation du kit

Le kit `ai-dev-kit` contient tous les fichiers de la méthode :

```
AGENTS.md              contexte lu à chaque session (court)
CLAUDE.md              une ligne : @AGENTS.md (seulement avec Claude Code)
README.md              mise en route
_docs/
├── plan.md            spec issue du brainstorming
├── process.md         rôles + cycle de l'orchestrateur
├── task-template.md   gabarit d'issue affinée
├── prompts.md         tous les prompts, dans l'ordre
└── team/              pm.md, software-engineer.md, qa-engineer.md
```

### Démarrage

1. Copier le kit à la racine d'un nouveau dépôt : `git init`
2. Brainstormer l'idée dans un chat (`_docs/prompts.md`, étapes 1 et 2), remplacer `_docs/plan.md` par l'export, commiter
3. Choisir la stack avec l'agent (étape 3), puis renseigner tous les marqueurs : `grep -rn "ADJUST" .` (possible de demander à l'agent de le faire)
   - `AGENTS.md` : description, stack, commandes, fichier de dépendances
   - `_docs/team/qa-engineer.md` : commande de test
4. Générer `_docs/tasks.md`, relire, migrer en issues GitHub (étapes 4 et 5, `gh` authentifié requis)
5. Session fraîche : `Implement task 1.` (étape 6)
6. Session fraîche : `/goal work through the backlog` (étape 11)

### Au quotidien

- Une issue seule : `Groom issue #n`, `Implement issue #n`, `Test issue #n` (étapes 7, 9, 10)
- Après une correction manuelle : demander à l'agent de mettre à jour les documents concernés (étape 12)
- Nouveaux documents (`testing-guidelines.md`, `design-system.md`, `api.md`) : les placer dans `_docs/` et les lier dans la section Documents d'`AGENTS.md`, avec une condition d'usage

## Règles à retenir

- Les issues GitHub sont l'unique backlog, `tasks.md` peut être supprimé
- Le PM affine sans coder, l'ingénieur ne ferme pas l'issue, QA ne corrige pas
- Une issue ne se ferme qu'après un verdict PASS
- Une condition d'arrêt doit être vérifiable (« tous les tests passent », pas « améliore le code »)
- L'orchestration complète coûte nettement plus de temps et de tokens : souvent, un prompt simple ou une boucle avec le seul ingénieur suffit