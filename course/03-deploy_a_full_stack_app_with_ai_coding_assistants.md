# Résumé : Partie 3 – Déployer une app full-stack avec des assistants IA

## L'idée en une phrase
Prendre l'app qui tourne en local (partie 2) et la mettre en ligne : **un seul conteneur**, **Postgres**, **tests d'intégration et e2e**, **déploiement AWS**, puis **CI/CD** qui déploie automatiquement à chaque push sur `main`.

## La quintessence : le pipeline en 6 étapes

1. **Conteneurisation** : en prod, le frontend est compilé une fois en fichiers statiques, donc le backend peut les servir. Un seul conteneur suffit, avec un build Docker en deux étapes (Node pour compiler le frontend, puis image Python avec le backend + les fichiers statiques, sans les dépendances Node).
2. **Postgres** : possible sans douleur parce que SQLAlchemy a été imposé en partie 2. Test en local avec un conteneur Postgres, via une variable d'environnement.
3. **Docker Compose** : tout lancer avec `docker compose up --build` (app + Postgres avec health check pour que l'app attende la base).
4. **Tests d'intégration + e2e (Playwright)** : on teste les deux nouveaux points de rupture (le frontend compile, le backend parle à Postgres), puis le « test à deux sessions » automatisé.
5. **Déploiement AWS via CloudFormation** : une instance EC2 qui fait tourner Caddy (HTTPS + WSS), l'app et Postgres. Suffisant pour un proof-of-concept ; un service managé (RDS) serait mieux.
6. **CI/CD GitHub Actions** : à chaque push sur `main`, tests, build, intégration, e2e, puis déploiement si tout passe. L'authentification AWS se fait par **OIDC** avec un rôle restreint, ce qui permet de retirer l'accès admin utilisé pour le premier déploiement.

## Le kit de démarrage prêt à l'emploi

**Ajouts à la structure du dépôt**
```
/e2e                    # tests Playwright
Dockerfile              # build 2 étapes, le backend sert le frontend
docker-compose.yaml     # app + Postgres (health check)
Makefile                # + `make e2e`
infra/ (CloudFormation) # EC2 + Caddy + app + Postgres
.github/workflows/      # pipeline CI/CD
```
(Les noms exacts des fichiers d'infra et de workflow ne sont pas précisés dans l'article ; ils sont dans le dépôt `interview-canvas-share`.)

**Les 6 prompts clés**

1. *Dockerfile* :
   > Create a Dockerfile that builds the frontend with Node, then builds a Python image with the backend and the frontend static files. Backend should serve the frontend.

2. *Postgres* :
   > Add Postgres support to the backend.

3. *Compose* :
   > Create docker-compose.yaml with two services: Postgres and the app.

4. *Tests d'intégration* :
   > Create integration tests that run against docker-compose.yaml. What scenarios should we test?

5. *Test e2e* :
   > Add an end-to-end test that runs against docker-compose.yaml. Use Playwright to: 1. Log in as the interviewer (session 1). 2. Create an interview session. 3. Share the join link. 4. Join from a separate client as the candidate (session 2). 5. Change the canvas as the candidate (session 2). 6. Verify that the interviewer sees the change (session 1). Put the tests in the e2e/ folder in the repository root.

6. *Déploiement* :
   > Deploy this application to AWS. Use AWS CloudFormation.

7. *CI/CD* :
   > Create a CI/CD pipeline that: runs backend and frontend tests in parallel; builds the Docker Compose stack and runs integration and end-to-end tests against it; deploys to AWS using a GitHub OIDC role; validates that the deploy is successful by checking the health endpoint.

**Commandes utiles**
- Build/run du conteneur : `docker build -t sdip:latest .` puis `docker run --rm -p 8000:8000 -v sdip-data:/data -e SDIP_DATABASE_URL=sqlite:////data/sdip.db sdip:latest`
- Postgres local : `export SDIP_DATABASE_URL=postgresql://sdip:sdip@localhost:5432/sdip && make run`
- Compose : `docker compose up --build` (app sur `localhost:8100`)
- E2E : `make e2e`
- Nettoyage AWS : `aws cloudformation delete-stack --stack-name sdip` puis `aws cloudformation wait stack-delete-complete --stack-name sdip`

## Points d'attention
- **Pas d'obligation AWS** : Render, Railway, Fly.io conviennent aussi ; on peut demander à l'assistant de recommander un environnement.
- **Premier déploiement** : l'auteur utilise un utilisateur AWS temporaire avec droits admin et surveille chaque action de l'agent, puis le supprime au profit du rôle OIDC restreint.
- **Le « test à deux sessions »** (créer une session, rejoindre via le lien, modifier côté candidat, vérifier côté intervieweur) est répété après chaque changement majeur, puis automatisé avec Playwright.
- **Pense à nettoyer** les ressources CloudFormation pour éviter des coûts.
- Limites assumées : tout sur une seule EC2 (pas de RDS), pas de multi-environnements, pas d'observabilité.

## À venir
Partie 4 : environnements dev/prod, observabilité (logs, métriques, alertes) et IA en « premier répondant » en cas de panne. Partie 5 : skills et sous-agents réutilisables.

Prêt pour la partie 4 quand tu veux.