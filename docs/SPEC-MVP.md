# SPEC-MVP.md — Focus80 (V1 Vertical Slice)

**Version :** 1.0  
**Méthodologie :** Spec-Driven Development & Graph Engineering (DataTalks.Club Standard)[span_0](start_span)[span_0](end_span)  
**Règle d'or :** Zéro boîte noire. Chaque User Story ci-dessous correspond à une GitHub Issue atomique avec critères d'acceptation vérifiables et checkpoint de compréhension[span_1](start_span)[span_1](end_span).

---

## 1. Périmètre du MVP V1 (Ce qui est IN vs OUT)

Pour éviter l'effet tunnel et valider chaque couche technique (PostgreSQL/RLS → FastAPI → React/TS), le MVP V1 se concentre sur la **boucle quotidienne essentielle**[span_2](start_span)[span_2](end_span) :

### Inclus dans le MVP V1 (IN)
1. **Authentification & Isolation des données (`US-01`) :** Connexion utilisateur et isolation stricte multi-tenant (`user_id` + RLS)[span_3](start_span)[span_3](end_span).
2. **Gestion des Priorités Hebdomadaires (`US-02`) :** Création et édition de priorités rattachées à l'un des 4 pôles (*Pro & Data*, *Perso & Famille*, *Maison & Intendance*, *Sport & Vie Intérieure*), avec plafond strict de **5 priorités actives** par semaine[span_4](start_span)[span_4](end_span).
3. **Check-in Énergie & Moteur de Filtrage (`US-03`) :** Déclaration quotidienne d'énergie (1 à 5) et filtrage automatique de la vue du jour avec plafond anti-burnout[span_5](start_span)[span_5](end_span).
4. **Vue Focus & Validation "Fait à 80 %" (`US-04`) :** Écran épuré affichant l'action en cours, sa *Definition of Done* (DoD), un minuteur inversé (timeboxing) et le bouton **"Fait à 80 % (Suffisant)"** accordant la même validation que 100 %[span_6](start_span)[span_6](end_span).
5. **Débrief du Soir & Coffre à Victoires Chiffré (`US-05`) :** Saisie d'une victoire/gratitude chiffrée côté client (Web Crypto AES-GCM 256) avant envoi au backend[span_7](start_span)[span_7](end_span).
6. **Débloqueur IA à la demande (`US-06`) :** Appel manuel à l'API Groq (données anonymisées, réponse JSON stricte) pour découper une tâche floue en 3 à 5 micro-étapes (< 20 min) et proposer une DoD[span_8](start_span)[span_8](end_span).

### Reporté en V2 (OUT — Hors périmètre MVP V1)
- Synchronisation Google Calendar et rappels Telegram / Web Push[span_9](start_span)[span_9](end_span).
- File hors-ligne avancée IndexedDB avec réconciliation par timestamps vectoriels (la V1 utilise l'API REST en ligne avec UI optimiste simple)[span_10](start_span)[span_10](end_span).
- Révélation progressive d'illustrations Pixel-Art et jauge glissante sur 3 jours à 65 %[span_11](start_span)[span_11](end_span).
- Assistant d'onboarding par import de fichiers externes[span_12](start_span)[span_12](end_span).

---

## 2. Spécifications Fonctionnelles & Critères d'Acceptation

### US-01 : Authentification & Socle Multi-Tenant (RLS)
**En tant qu'** utilisateur, **je veux** me connecter à mon espace personnel et que mes données soient strictement isolées des autres comptes, **afin de** garantir la confidentialité de mon suivi dès la V1[span_13](start_span)[span_13](end_span).

* **Critères d'acceptation :**
  * **AC1 (Connexion) :** *Given* un utilisateur non authentifié sur l'application, *When* il se connecte via Supabase Auth, *Then* il reçoit un jeton JWT valide et accède à son tableau de bord vide[span_14](start_span)[span_14](end_span).
  * **AC2 (Isolation API / RLS) :** *Given* deux utilisateurs A et B authentifiés, *When* l'utilisateur A appelle `GET /api/v1/priorities` avec son JWT, *Then* seules les lignes appartenant à `user_id = A` sont retournées (code HTTP `200`), et toute tentative d'accès direct à un ID appartenant à B renvoie `404` ou `403`[span_15](start_span)[span_15](end_span).
  * **AC3 (Rejet sans jeton) :** *Given* une requête sans en-tête `Authorization: Bearer <token>`, *When* elle cible un endpoint protégé `/api/v1/*`, *Then* l'API retourne `401 Unauthorized`.

---

### US-02 : Gestion des Priorités Hebdomadaires & Garde-Fou de Surcharge
**En tant qu'** utilisateur sujet à la surcharge cognitive, **je veux** définir au maximum 5 priorités pour ma semaine réparties dans mes 4 pôles de vie, **afin de** m'empêcher d'accumuler une liste paralysante[span_16](start_span)[span_16](end_span).

* **Modèle de données minimal (`priorities`) :**
  * `id` (UUID), `user_id` (UUID), `title` (string, max 140 car.), `sphere` (enum: `pro_data`, `perso_famille`, `maison_intendance`, `sport_interieur`), `why_anchor` (string chiffré optionnel), `dod_items` (liste JSON de 1 à 3 critères), `estimated_minutes` (int, défaut 25), `status` (enum: `active`, `done_80`, `done_100`, `parked`), `week_start` (date lundi), `created_at` (timestamp)[span_17](start_span)[span_17](end_span).
* **Critères d'acceptation :**
  * **AC1 (Création nominale) :** *Given* un utilisateur ayant 4 priorités `active` sur la semaine courante, *When* il crée une 5e priorité valide avec un pôle sélectionné, *Then* la priorité est enregistrée (`201 Created`) et affichée dans la liste de la semaine[span_18](start_span)[span_18](end_span).
  * **AC2 (Plafond anti-surcharge à 5) :** *Given* un utilisateur ayant déjà 5 priorités avec le statut `active` sur la semaine courante, *When* il tente d'en créer une 6e `active`, *Then* le backend rejette la création avec `422 Unprocessable Entity` et un message explicite proposant de mettre une priorité existante en pause (`parked`)[span_19](start_span)[span_19](end_span).
  * **AC3 (Validation des pôles) :** *Given* une requête de création sans `sphere` ou avec une valeur hors des 4 enums autorisés, *When* l'API est appelée, *Then* elle retourne `422 Unprocessable Entity`[span_20](start_span)[span_20](end_span).

---

### US-03 : Check-in Énergie & Moteur de Filtrage Quotidien
**En tant qu'** utilisateur dont l'énergie fluctue (cycles *boom & bust*), **je veux** déclarer mon niveau d'énergie de 1 à 5 le matin, **afin que** l'application adapte automatiquement le nombre d'actions visibles et me freine les jours de surrégime[span_21](start_span)[span_21](end_span).

* **Modèle de données minimal (`energy_checkins`) :**
  * `id` (UUID), `user_id` (UUID), `checkin_date` (date unique par utilisateur), `energy_score` (int `1..5`), `created_at` (timestamp)[span_22](start_span)[span_22](end_span).
* **Règles métier du Moteur d'Énergie (`EnergyEngine`) :**
  * **Score 1 ou 2 (Mode Survie) :** Retourne **1 seule action** (la priorité active ayant la plus petite durée estimée, plafonnée à 15 min) + suggestion explicite de micro-pause[span_23](start_span)[span_23](end_span). Masque le reste des priorités[span_24](start_span)[span_24](end_span).
  * **Score 3 (Mode Standard) :** Retourne **2 à 3 priorités** actives maximum[span_25](start_span)[span_25](end_span).
  * **Score 4 ou 5 (Haute Énergie + Plafond Anti-Burnout) :** Retourne jusqu'à **3 priorités** actives et active le drapeau `burnout_guard_active = true` qui bloque l'ajout de nouvelles tâches lourdes (> 30 min) pour la journée[span_26](start_span)[span_26](end_span).
* **Critères d'acceptation :**
  * **AC1 (Enregistrement et idempotence journalière) :** *Given* un utilisateur authentifié, *When* il soumet `POST /api/v1/energy-checkin` avec `energy_score = 2`, *Then* le check-in est enregistré pour la date du jour (`200/201`) ; s'il re-soumet un score le même jour, le score du jour est mis à jour sans créer de doublon[span_27](start_span)[span_27](end_span).
  * **AC2 (Filtrage Mode Survie) :** *Given* un score d'énergie du jour égal à `1` ou `2` et 4 priorités actives, *When* le frontend appelle `GET /api/v1/today-focus`, *Then* la réponse contient au maximum `1` action dans `visible_tasks`, `hidden_count = 3`, et `survival_mode = true`[span_28](start_span)[span_28](end_span).
  * **AC3 (Frein Haute Énergie) :** *Given* un score d'énergie du jour égal à `5`, *When* le frontend appelle `GET /api/v1/today-focus`, *Then* `burnout_guard_active` vaut `true` et `visible_tasks` ne dépasse jamais `3` éléments[span_29](start_span)[span_29](end_span).
  * **AC4 (Cas limite : aucun check-in effectué) :** *Given* aucun check-in enregistré pour aujourd'hui, *When* l'utilisateur ouvre l'application, *Then* l'écran affiche uniquement le sélecteur rapide d'énergie (1 à 5) avant d'exposer la liste des tâches[span_30](start_span)[span_30](end_span).
 
---

### US-04 : Vue Focus du Moment & Validation "Fait à 80 % (Suffisant)"
**En tant qu'** utilisateur sujet au perfectionnisme paralysant, **je veux** travailler sur une seule action avec un minuteur et pouvoir la valider à 80 %, **afin de** clôturer mes tâches sans m'épuiser sur les finitions[span_31](start_span)[span_31](end_span).

* **Critères d'acceptation :**
  * **AC1 (Affichage épuré) :** *Given* l'écran "Focus du Moment" ouvert sur une priorité, *When* la page s'affiche, *Then* seuls le titre de l'action, sa *Definition of Done* (DoD), un compte à rebours basé sur `estimated_minutes` et deux boutons d'action ("Fait à 80 % — Suffisant" et "Fait à 100 %") sont visibles[span_32](start_span)[span_32](end_span).
  * **AC2 (Égalité de gratification 80 % vs 100 %) :** *Given* une action active, *When* l'utilisateur clique sur "Fait à 80 % — Suffisant" (`PATCH /api/v1/priorities/{id}/complete` avec `completion_mode = "done_80"`), *Then* le statut passe à `done_80`, l'action quitte la file du jour avec le même retour visuel positif qu'un `done_100`, et incrémente le compteur de victoires[span_33](start_span)[span_33](end_span).
  * **AC3 (Aucune pénalité temporelle) :** *Given* un minuteur qui atteint `00:00`, *When* le temps est écoulé, *Then* aucune alerte rouge ni pénalité n'est appliquée ; l'interface propose simplement de valider à 80 % ou de prendre une pause de 5 minutes[span_34](start_span)[span_34](end_span).

---

### US-05 : Débrief du Soir & Coffre à Victoires Chiffré (Zero-Knowledge)
**En tant qu'** utilisateur ayant tendance à oublier mes progrès lors des phases de doute, **je veux** enregistrer mes victoires du jour dans un journal chiffré dans mon navigateur, **afin de** nourrir mon coffre à victoires sans exposer mes pensées intimes au serveur[span_35](start_span)[span_35](end_span).

* **Modèle de données minimal (`victory_entries`) :**
  * `id` (UUID), `user_id` (UUID), `entry_date` (date), `sphere` (enum), `ciphertext_b64` (string), `iv_b64` (string), `created_at` (timestamp)[span_36](start_span)[span_36](end_span).
* **Critères d'acceptation :**
  * **AC1 (Chiffrement avant départ réseau) :** *Given* un utilisateur ayant saisi son code maître local et écrit `"J'ai bouclé la spec MVP sans me disperser"`, *When* il enregistre sa victoire, *Then* le navigateur chiffre le texte via Web Crypto API (`AES-GCM 256` + IV aléatoire 96 bits) et la requête réseau `POST /api/v1/victories` ne contient **aucun texte en clair** (uniquement `ciphertext_b64` et `iv_b64`)[span_37](start_span)[span_37](end_span).
  * **AC2 (Déchiffrement côté client) :** *Given* une liste d'entrées récupérées via `GET /api/v1/victories`, *When* l'utilisateur consulte son "Coffre à Victoires" avec son code maître actif en mémoire, *Then* les textes sont déchiffrés localement et affichés lisiblement[span_38](start_span)[span_38](end_span).
  * **AC3 (Code maître absent ou erroné) :** *Given* un navigateur sans clé déverrouillée, *When* la page Coffre à Victoires est ouverte, *Then* l'application demande le code maître et ne plante pas en cas de clé invalide (message d'erreur explicite de déchiffrement)[span_39](start_span)[span_39](end_span).

---

### US-06 : Débloqueur de Tâches Floues via Groq API (Cadré & Anonymisé)
**En tant qu'** utilisateur bloqué devant une tâche trop vague, **je veux** déclencher manuellement une aide IA qui découpe cette tâche en micro-étapes concrètes et propose une DoD, **afin de** démarrer sans effort mental excessif[span_40](start_span)[span_40](end_span).

* **Critères d'acceptation :**
  * **AC1 (Déclenchement 100 % manuel) :** *Given* une priorité créée ou affichée, *When* l'utilisateur n'appuie pas sur le bouton "Débloquer avec l'IA", *Then* **aucun** appel n'est émis vers l'API Groq[span_41](start_span)[span_41](end_span).
  * **AC2 (Anonymisation & format JSON strict) :** *Given* un clic sur "Débloquer avec l'IA" (`POST /api/v1/ai/breakdown`), *When* le backend interroge Groq, *Then* le prompt envoyé ne contient ni `user_id`, ni email, ni note chiffrée, et l'API retourne un JSON validé par Pydantic contenant `micro_steps` (liste de 3 à 5 chaînes de < 100 caractères, chacune estimée <= 20 min) et `suggested_dod` (liste de 2 à 3 critères)[span_42](start_span)[span_42](end_span).
  * **AC3 (Résilience erreur LLM) :** *Given* un timeout ou une erreur HTTP de l'API Groq, *When* l'endpoint `/api/v1/ai/breakdown` est appelé, *Then* le backend retourne une erreur propre `503 Service Unavailable` sans corrompre la tâche existante côté client[span_43](start_span)[span_43](end_span).

---

## 3. Graphe de Dépendances d'Exécution (Graph Engineering)

L'ordre d'implémentation des Issues doit respecter les dépendances strictes suivantes[span_44](start_span)[span_44](end_span) :

- Issue #1 : Setup Repo + Docker + Schéma PostgreSQL/RLS (US-01) -> Issue #2 : Backend FastAPI - CRUD Priorités & Plafond 5 (US-02)
- Issue #2 -> Issue #3 : Backend FastAPI - EnergyEngine & TodayFocus (US-03)
- Issue #3 -> Issue #4 : Backend Groq API - Débloqueur JSON (US-06)
- Issue #3 -> Issue #5 : Frontend React/TS - Check-in & Vue Focus 80% (US-03/04)
- Issue #5 -> Issue #6 : Web Crypto E2EE & Coffre à Victoires (US-05)

---

## 4. Règle de Clôture de Chaque Issue (Checkpoint Pédagogique)

Conformément à `AGENTS.md`, aucune Issue ne peut passer de `QA / Review` à `Done` tant que[span_45](start_span)[span_45](end_span) :
1. Les tests automatisés (`pytest` / `vitest`) couvrent 100 % des *Acceptance Criteria* (`AC1..ACn`) de l'Issue[span_46](start_span)[span_46](end_span).
2. L'utilisateur a exécuté et vérifié manuellement le comportement[span_47](start_span)[span_47](end_span).
3. L'agent QA a posé un **QCM de 3 à 4 questions** sur le code produit et que l'utilisateur a validé sa compréhension[span_48](start_span)[span_48](end_span).
