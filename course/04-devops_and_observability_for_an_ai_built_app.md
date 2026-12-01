# Résumé : Partie 4 – DevOps et observabilité pour une app construite avec l'IA

## L'idée en une phrase
Rendre le déploiement de la partie 3 « quasi production » : deux environnements (dev/prod) avec promotion manuelle d'une image identique, observabilité complète avec OpenTelemetry, alerte actionnable, et un agent IA qui joue l'ingénieur d'astreinte.

## La quintessence : le pipeline en 6 étapes

1. **Dev et prod séparés** : on duplique l'infra (déjà en IaC) pour créer prod. Push sur `main` → déploiement auto en **dev** uniquement. **Prod** = workflow GitHub Actions **manuel** qui promeut ce que dev contient.
2. **Registre de conteneurs (ECR)** : on sépare *build* et *deploy*. On construit l'image une seule fois, on la pousse dans le registre avec un tag, et dev comme prod ne font que la **tirer**. Construire sur la machine de déploiement est présenté comme un anti-pattern (si on rebuild pour prod, ce n'est plus la même image que celle testée en dev).
3. **Instrumentation OpenTelemetry** du backend (métriques, logs, traces via OTLP), avec nom du service, environnement et version déployée.
4. **Stack d'observabilité séparée de l'app** : OTel Collector + Prometheus (métriques) + Loki (logs) + Tempo (traces) + Grafana (dashboards), en projet Docker Compose distinct dans `observability/`. Puis déploiement de cette stack, avec dev et prod connectés dessus. Si on utilise un service managé (CloudWatch, Grafana Cloud, Datadog, Sentry), on saute le déploiement.
5. **Métriques métier + dashboard + alerte** : salles créées, participants actifs, éléments de canvas créés, échecs de création de composant. Dashboard Grafana filtrable par environnement et version. Alerte sur les échecs répétés, avec seuil et durée reflétant un vrai impact utilisateur.
6. **Ingénieur d'astreinte IA** : un script dans `on-call-engineer/` interroge l'API d'alertes chaque minute et, quand une alerte se déclenche, lance un agent de code en mode headless qui enquête, corrige au plus petit changement, lance les tests, commit, ou explique si c'est un faux positif. Test en introduisant volontairement un bug réaliste.

## Le kit de démarrage prêt à l'emploi

**Ajouts à la structure du dépôt**
```
/observability       # Compose séparé : OTel Collector, Prometheus, Loki, Tempo, Grafana
/on-call-engineer    # script de polling + agent headless
.github/workflows/   # + workflow manuel de promotion dev → prod
infra/               # + copie prod de l'infra CloudFormation, + ECR
```
(Les noms exacts de fichiers sont dans le dépôt, l'article ne les précise pas.)

**Les prompts clés**

1. *Environnement prod* :
   > Create a second, independent copy of our infrastructure. We will use the copy as production, and the existing infrastructure as a dev environment.

2. *Promotion manuelle* :
   > Create a manual GitHub Actions workflow that promotes the dev version to production.

3. *Build / deploy séparés* :
   > Currently we build the image during the deploy stage. Split it into two stages: Build (build the image and push it to a container registry (ECR)); Deploy (pull the image from the registry and serve it). The manual prod promotion workflow pulls the currently deployed dev image to prod. Tag each image using the YYYYMMDD-HHMMSS-shortsha pattern (e.g. "20260818-163457-83242da")

4. *Instrumentation* :
   > Instrument the backend with OpenTelemetry. Include in the telemetry: service name, environment, deployed version.

5. *Collector et stack* :
   > Add an OpenTelemetry Collector. Create "observability/" directory with Docker Compose for: OpenTelemetry Collector, Prometheus, Loki, Tempo, Grafana. Keep this as a separate Compose project from the application stack.

6. *Métriques* :
   > Track these application metrics: interview rooms created, active interview participants, canvas elements created, failures in component creation. Include the environment and deployed version.

7. *Dashboard* :
   > Add a Grafana panel with these metrics. Make it possible to filter by environment and deployed version.

8. *Déploiement de l'observabilité* :
   > Deploy the observability stack. It should be separate from the application stack. Connect both development and production to it.

9. *Alerte* :
   > Add an actionable alert for repeated canvas component-creation failures. Use a threshold and duration that represent real user impact. Include the service, environment, deployed version, owner, and dashboard URL in the alert.

10. *Astreinte IA* :
    > Add an on-call-engineer/ directory with a script that polls the observability alert API every minute. When an alert fires, pass the alert details to a headless coding agent.

11. *Prompt de l'agent d'astreinte* :
    > You are the on-call engineer for this repository. An alert just fired. Investigate the root cause. Read the code and reproduce the failure. If you find a real bug, make the smallest correction, run the backend tests, and commit the fix with a clear message. If the alert is a false positive, explain why and do not change the code.

12. *Bug de test* :
    > Introduce a realistic bug in canvas component creation. For some requests, creating a component should fail even though the existing tests pass. Keep the failure reproducible so we can test that the bug causes an alert and the on-call response.

13. *Nettoyage* :
    > Delete the CloudFormation stacks.

## Points d'attention
- **Observabilité = 3 piliers** : métriques (chiffres), logs (détails d'événements), traces (chemin d'une requête, étape par étape).
- **Outils interchangeables** : la partie « AWS + CloudFormation » est un choix d'exemple, les principes valent partout. Prometheus/Loki/Tempo/Grafana ont été suggérés par l'agent lui-même.
- **Sécurité** : ici Grafana et co sont exposés publiquement, uniquement pour la démo. En vrai : réseaux privés, accès restreint, authentification.
- **Agent d'astreinte = proof of concept** : en réel, il faudrait aussi décider quand escalader vers un humain, et une architecture du type alerte → SNS → Lambda → job conteneur → agent headless → logs sauvegardés, calcul arrêté.
- **Nettoyage obligatoire** et à vérifier soi-même (console AWS ou autre agent qui scanne les ressources), sinon facture en fin de mois.
- **Reste à faire pour une vraie prod** : ECS ou équivalent plutôt qu'un script shell sur EC2, rollback facile, base managée, sauvegardes hors de la stack IaC et testées, réseaux privés (VPC), scaling et load balancing, audits de sécurité répétés par des modèles IA.

## À venir
Partie 5 : briques d'un agent de code (MCP, skills, commandes, plugins, agents spécialisés).

Prêt pour la partie 5 quand tu veux.