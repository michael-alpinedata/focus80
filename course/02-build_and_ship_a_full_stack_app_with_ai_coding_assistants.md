# Résumé : Partie 2 – Construire une app full-stack avec des assistants IA

## L'idée en une phrase
Passer d'une spécification à une application complète (frontend + backend + base de données) en remplaçant des composants **mockés** un par un, avec à chaque étape quelque chose de testable.

L'exemple : une app d'entretien de system design où l'intervieweur crée une session, partage un lien, et voit en temps réel (WebSocket) les schémas dessinés par le candidat. Stack : React/TypeScript, FastAPI, SQLite.

## La quintessence : le pipeline en 5 étapes

1. **Spec** : dicter l'idée à ChatGPT (mode dictée, un maximum d'informations) pour obtenir `docs/spec.md`.
2. **Frontend d'abord, avec backend mocké** : générer avec Lovable (ou v0, Bolt, Replit, Claude Design), en imposant une *couche de services unique* avec implémentation mock. C'est le futur point d'intégration unique avec le backend.
3. **Contrat OpenAPI** : faire générer `openapi.yaml` à partir du client API du frontend. Étape rapide, qui économise des tokens et donne une cible précise au backend.
4. **Backend FastAPI avec store en mémoire**, branché au frontend (attendre des erreurs CORS), puis test à deux fenêtres de navigateur.
5. **Persistance** : remplacer le store en mémoire par SQLite + SQLAlchemy, configuré par variable d'environnement et agnostique (pour passer à Postgres ensuite).

**Principe directeur** : on garde les interfaces stables et on remplace une brique temporaire à la fois. Chaque étape démarre dans une session d'agent neuve.

## Le kit de démarrage prêt à l'emploi

**Structure du dépôt**
```
/backend      # API + tests
/docs         # spec.md
/frontend     # app React
AGENTS.md     # consignes pour les agents
openapi.yaml  # contrat d'API
Makefile      # `make run`
```

**AGENTS.md (point de départ)**
```
for backend, use uv for dependency management. a few useful commands:
uv sync
uv add <PACKAGE-NAME>
uv run python <PYTHON-FILE>

regularly commit code to git
```

**Les 5 prompts clés**

1. *Frontend* :
   > Create a [app]. [spec collée]. Centralize every backend call in one services layer, and create a mock implementation of it so the whole app runs without a real backend. Add tests.

2. *OpenAPI* :
   > Read the frontend's API client in frontend/. Create openapi.yaml at the repository root. Specify the backend this frontend expects: every endpoint, method, path, request body, response body, and which endpoints need authentication.

3. *Backend* :
   > Build a FastAPI backend in backend/ that implements the openapi.yaml spec. Use an in-memory store and seed it with data. Add authentication with hashed passwords and bearer tokens for the endpoints that need it. Split the code into modules - routers, models, store, auth. Write tests.

4. *Makefile + connexion* :
   > Create a Makefile so I can easily run it. / Switch the frontend to use the real backend client.

5. *Base de données* :
   > Replace the in-memory store with a database. Use SQLite and SQLAlchemy. Use an environment variable to configure which DB the server should connect to. Make it database-agnostic - later we will add support for other databases (e.g. Postgres).

**Commandes utiles**
- Frontend : `cd frontend && npm i && npm run dev`
- Backend : `uv run uvicorn backend.main:app --reload --port 8091`, puis `http://localhost:8091/docs`

## Points d'attention
- Le passage frontend ↔ backend casse rarement au premier essai (CORS, etc.) : demander à l'agent de corriger.
- Une fois le backend lancé, l'OpenAPI généré par FastAPI remplace le `openapi.yaml` d'origine.
- Test de validation final : deux fenêtres, une session partagée, redémarrage du serveur, et vérification que les données sont conservées.
- Le frontend-first est recommandé pour un projet solo (on valide vite l'idée), mais l'auteur cite aussi les approches « base de données d'abord » et « OpenAPI d'abord ».
- Lovable est choisi pour son design et ses choix techniques fiables, utile quand on n'est pas expert frontend.
- Une fois la première version en place, il faut introduire un vrai processus de développement (cf. partie 1).

## À venir (parties 3 à 5)
Conteneurisation, tests d'intégration, CI/CD, Postgres via Docker Compose, migrations, déploiement cloud, observabilité, puis skills et sous-agents réutilisables.

Prêt pour la partie 3 quand tu veux.