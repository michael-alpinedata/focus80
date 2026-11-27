# SPEC-MVP.md — Focus80 (V1 Vertical Slice Harmonisée)

**Version :** 1.1 (Harmonisée avec PRD)  
**Méthodologie :** Spec-Driven Development & Graph Engineering (DataTalks.Club *Dev with AI* Standard)  
**Règle d'or :** Zéro boîte noire. Chaque User Story ci-dessous correspond à une GitHub Issue atomique implémentée par un agent IA, avec critères d'acceptation vérifiables et checkpoint de compréhension passé par l'utilisateur.

---

## 1. Périmètre du MVP V1 (Ce qui est IN vs OUT)

Afin d'aligner parfaitement le PRD et les spécifications d'exécution tout en préservant ton énergie de dev, voici la répartition explicite des fonctionnalités entre la V1 et la V2 :

### Inclus dans le MVP V1 (IN)
1. **Authentification & Isolation des données (`US-01`) :** Connexion utilisateur (Supabase Auth) et isolation stricte multi-tenant (`user_id` + RLS).
2. **Priorités Hebdomadaires & Vue Timeline/Backlog (`US-02`) :** Plafond strict de 5 priorités actives par semaine dans les 4 pôles + vue chronologique souple pour visualiser l'enchaînement des étapes dans le temps sans saturation.
3. **Check-in Énergie & Moteur de Filtrage (`US-03`) :** Déclaration quotidienne d'énergie (1 à 5), filtrage dynamique et plafond anti-burnout.
4. **Vue Focus, Tâches "Pas Funky" & Validation "Fait à 80 %" (`US-04`) :** Écran épuré affichant l'action en cours, sa DoD, le minuteur inversé, la file d'intendance logistique et le bouton signature **"Fait à 80 % (Suffisant)"**.
5. **Espace 4 Piliers & Micro-Pauses (`US-05`) :** Suivi des 4 piliers (*Nature, Relations, Créativité, Spiritualité*) avec banque d'idées et déclenchement de pauses de régulation sans écran.
6. **Débrief du Soir & Coffre à Victoires Chiffré (`US-06`) :** Saisie d'une victoire/gratitude chiffrée côté client (Web Crypto AES-GCM 256) avant envoi au backend.
7. **Débloqueur IA & Assistant d'Onboarding Contextuel (`US-07`) :** Découpage de tâches floues et DoD en JSON via Groq API + script d'import/ingestion des fichiers de contexte existants (fichiers Claude, notes psy, réseau).

### Reporté en V2 (OUT — Hors périmètre MVP V1)
- Synchronisation Google Calendar (remplacée en V1 par la saisie manuelle d'ancres temporelles).
- Rappels Telegram / Web Push automatisés par cron backend (la V1 utilise les notifications PWA locales).
- Révélation progressive d'illustrations Pixel-Art automatisée (la V1 utilise une jauge visuelle de briques et un badge de victoire).
- Analytics comportementaux avancés sur les schémas de pivot à 12 jours.

---

## 2. Spécifications Fonctionnelles & Critères d'Acceptation

### US-01 : Authentification & Socle Multi-Tenant (RLS)
**En tant qu'** utilisateur, **je veux** me connecter à mon espace personnel et que mes données soient strictly isolées des autres comptes, **afin de** garantir la confidentialité de mon suivi dès la V1.

* **Critères d'acceptation :**
  * **AC1 (Connexion) :** *Given* un utilisateur non authentifié sur l'application, *When* il se connecte via Supabase Auth, *Then* il reçoit un jeton JWT valide et accède à son tableau de bord.
  * **AC2 (Isolation API / RLS) :** *Given* deux utilisateurs A et B authentifiés, *When* l'utilisateur A appelle `GET /api/v1/priorities` avec son JWT, *Then* seules les lignes appartenant à `user_id = A` sont retournées (code HTTP `200`), et toute tentative d'accès direct à un ID appartenant à B renvoie `404` ou `403`.
  * **AC3 (Rejet sans jeton) :** *Given* une requête sans en-tête `Authorization: Bearer <token>`, *When* elle cible un endpoint protégé `/api/v1/*`, *Then* l'API retourne `401 Unauthorized`.

---

### US-02 : Gestion des Priorités Hebdomadaires, Timeline & Plafond à 5
**En tant qu'** utilisateur sujet à la paralysie du choix mais ayant besoin de me projeter, **je veux** gérer au maximum 5 priorités actives par semaine et pouvoir basculer sur une vue Timeline/Backlog, **afin de** garder un fil rouge clair sans me sentir submergé.

* **Modèle de données minimal (`priorities`) :**
  * `id` (UUID), `user_id` (UUID), `title` (string, max 140 car.), `sphere` (enum: `pro_data`, `perso_famille`, `maison_intendance`, `sport_interieur`), `why_anchor` (string chiffré optionnel), `dod_items` (liste JSON de 1 à 3 critères), `estimated_minutes` (int, défaut 25), `status` (enum: `active`, `done_80`, `done_100`, `parked`), `target_date` (date optionnelle pour timeline), `created_at` (timestamp).
* **Critères d'acceptation :**
  * **AC1 (Création et Quota à 5) :** *Given* 4 priorités actives sur la semaine, *When* l'utilisateur en ajoute une 5e, *Then* elle est créée (`210 Created`) ; si une 6e est tentée, l'API renvoie `422 Unprocessable Entity` avec une proposition de mettre une priorité en pause dans le backlog.
  * **AC2 (Vue Timeline / Backlog) :** *Given* des priorités enregistrées avec ou sans date cible, *When* l'utilisateur bascule sur l'onglet "Timeline", *Then* les jalons sont affichés de façon chronologique et lisible sans débloquer l'ajout au focus du jour.

---

### US-03 : Check-in Énergie & Moteur de Filtrage Quotidien
**En tant qu'** utilisateur dont l'énergie fluctue, **je veux** déclarer mon niveau d'énergie (1 à 5) le matin, **afin que** l'application filtre mes tâches et me freine si je suis en surrégime.

* **Critères d'acceptation :**
  * **AC1 (Enregistrement du score) :** *Given* un utilisateur connecté, *When* il soumet son score (1 à 5) via `POST /api/v1/energy-checkin`, *Then* le score est enregistré pour la date du jour.
  * **AC2 (Mode Survie 1-2) :** *Given* un score d'énergie de `1` ou `2`, *When* la vue du jour s'affiche, *Then* 1 seule micro-action (<= 15 min) ou 1 micro-pause est visible (`survival_mode = true`).
  * **AC3 (Frein Haute Énergie 4-5) :** *Given* un score d'énergie de `5`, *When* la vue du jour s'affiche, *Then* `burnout_guard_active` vaut `true` et empêche l'ajout de tâches lourdes supplémentaires pour préserver le lendemain.

---

### US-04 : Vue Focus, Intendance "Pas Funky" & Validation "Fait à 80 %"
**En tant qu'** utilisateur perfectionniste, **je veux** exécuter ma tâche avec un minuteur et la valider à 80 %, tout en gérant mes tâches ménagères séparément, **afin d'** avancer sereinement sans culpabilité.

* **Critères d'acceptation :**
  * **AC1 (Bouton Signature 80 %) :** *Given* une priorité en cours d'exécution, *When* l'utilisateur clique sur "Fait à 80 % — Suffisant", *Then* l'action est enregistrée comme validée (`done_80`) avec un retour visuel positif identique à un 100 %.
  * **AC2 (File Intendance / Pas Funky) :** *Given* des tâches ménagères ou logistiques (courses, ménage), *When* l'utilisateur ouvre la section "Intendance", *Then* ces tâches s'affichent séparément des grands objectifs et proposent d'y associer un "Combo Plaisir".

---

### US-05 : Espace 4 Piliers & Micro-Pauses de Recharge
**En tant qu'** utilisateur travaillant son équilibre avec sa psychiatre, **je veux** consulter une banque d'idées pour les 4 piliers (*Nature, Relations, Créativité, Spiritualité*) et déclencher des pauses sans écran, **afin de** nourrir ma vie intérieure.

* **Critères d'acceptation :**
  * **AC1 (Consultation des 4 Piliers) :** *Given* la vue "4 Piliers", *When* l'utilisateur choisit un pilier (ex. *Nature*), *Then* l'application affiche une liste d'idées douces et la date du dernier clin d'œil à ce pilier.
  * **AC2 (Valider une micro-pause) :** *Given* une pause effectuée, *When* l'utilisateur clique sur "Nourrir ce pilier", *Then* l'activité est enregistrée et ajoutée au bilan du soir.

---

### US-06 : Débrief du Soir & Coffre à Victoires Chiffré (Zero-Knowledge)
**En tant qu'** utilisateur sujet au doute, **je veux** enregistrer mes victoires dans un journal chiffré dans mon navigateur, **afin de** garder une trace de mes réussites en toute confidentialité.

* **Critères d'acceptation :**
  * **AC1 (Chiffrement Client AES-GCM 256) :** *Given* une victoire saisie et une clé maîtresse déverrouillée localement, *When* l'utilisateur enregistre sa victoire, *Then* la requête réseau contient uniquement `ciphertext_b64` et `iv_b64` (aucun texte clair ne transite).
  * **AC2 (Déchiffrement Coffre à Victoires) :** *Given* la consultation du "Coffre à Victoires", *When* la clé maîtresse est active, *Then* les victoires passées sont déchiffrées localement et affichées.

---

### US-07 : Débloqueur IA Groq & Assistant d'Onboarding Contextuel
**En tant qu'** utilisateur arrivant sur l'app avec un historique de notes et de projets, **je veux** découper des tâches floues avec l'IA et importer mes fichiers de contexte existants, **afin de** démarrer sans repartir de zéro.

* **Critères d'acceptation :**
  * **AC1 (Débloqueur IA à la demande) :** *Given* une tâche floue, *When* l'utilisateur clique sur "Débloquer avec l'IA", *Then* l'API Groq est interrogée (données anonymisées) et renvoie un JSON contenant 3-5 micro-étapes (< 20 min) et une DoD.
  * **AC2 (Script d'Onboarding Contextuel) :** *Given* des fichiers Markdown/JSON issus de tes travaux passés (reconversion, notes psy, réseau), *When* le script d'ingestion est exécuté, *Then* le backlog et le coffre à victoires sont pré-remplis en base Supabase.

---

## 3. Graphe de Dépendances d'Exécution (Graph Engineering)

```text
[Issue #1: Setup Repo + Docker + Schéma PostgreSQL/RLS (US-01)]
                        │
                        ▼
[Issue #2: Backend FastAPI - Priorités, Timeline & Plafond 5 (US-02)]
                        │
                        ▼
[Issue #3: Backend FastAPI - Moteur d'Énergie & 4 Piliers (US-03/US-05)]
                        │
          ┌─────────────┴─────────────┐
          ▼                           ▼
[Issue #4: Backend Groq API     [Issue #5: Frontend React/TS -
 Débloqueur JSON & Import        Check-in, Focus 80% & Intendance
 Contextuel (US-07)]             (US-03/US-04/US-05)]
                                      │
                                      ▼
                       [Issue #6: Web Crypto E2EE &
                        Coffre à Victoires (US-06)]
```

---

## 4. Règle de Clôture de Chaque Issue (Checkpoint Utilisateur)

Aucune Issue ne peut passer au statut `Done` tant que :
1. Les tests automatisés (`pytest` / `vitest`) couvrent 100 % des *Acceptance Criteria* (`AC1..ACn`).
2. L'utilisateur a exécuté et vérifié manuellement la fonctionnalité.
3. L'agent QA a soumis un **QCM de 3 à 4 questions** sur le code et l'architecture, et que **l'utilisateur a validé sa compréhension**.
