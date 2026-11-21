# Product Requirements Document (PRD) — Focus80

**Nom du projet :** Focus80 (App anti-TDAH & Régulateur d'Énergie)  
**Version :** 1.1 (MVP Spec-First)  
**Auteur :** Product Manager & Architecte Logiciel (Co-conçu avec l'utilisateur)  
**Méthodologie :** Spec-First / Agentic AI-Assisted Dev (DataTalks.Club Zoomcamp Standard)  
**Règle d'or absolue :** Zero Black-Box Code — Ownership et maîtrise technique 100 % garantis à l'utilisateur.

---

## 1. Vision, Philosophie & Traitement des Contraintes TDAH

### 1.1 Constat & Échecs Passés
Les outils traditionnels (carnets papier, applications de to-do classiques) échouent pour les raisons suivantes :
* **Surcharge cognitive & Paralysie du choix :** Trop d'objectifs visibles à la fois entraînent une saturation visuelle et un abandon rapide.
* **Cécité temporelle & Perte du fil rouge :** Difficulté à se projeter dans l'avenir, oubli des raisons initiales d'un projet, doute récurrent et tendance à repartir de zéro.
* **Mécanique "Boom & Bust" (Montagnes russes d'énergie) :** Périodes d'hyperfocus intensif suivies d'épuisement profond. Les applications rigides punissent ces creux (streaks brisés, notifications rouges culpabilisantes).
* **Perfectionnisme freinant :** Perte de temps excessive sur les finitions (messages, finitions de travaux, refactoring code), conduisant au report ou à l'abandon.
* **Déséquilibre des sphères de vie :** Tendance du pôle professionnel/technique (reconversion Data) à tout écraser au détriment du personnel, de la maison et de la vie intérieure.

### 1.2 Principes Directeurs de Design (UX Anti-TDAH)
1. **Régulateur d'énergie bienveillant :** L'application adapte la charge journalière au niveau d'énergie déclaré (1 à 5). Elle pousse doucement les jours bas et **freine activement** les jours de suractivité pour éviter le burn-out.
2. **Garde-fous stricts d'affichage :** Vue du quotidien filtrée au couteau (3 à 5 priorités hebdomadaires max), avec possibilité de consulter une timeline pour se projeter sans être submergé.
3. **Anti-Perfectionnisme "Fait à 80 % > Parfait" :** Identité centrale de **Focus80** : valorisation pleine et entière des tâches réalisées à 80 % (Definition of Done claire et timeboxing), accordant exactement la même gratification qu'un 100 %.
4. **Gratification ludique & humoristique décalée :** Révélation progressive d'illustrations Pixel-Art humoristiques (générées/assignées par objectif) à chaque brique d'action validée.
5. **Reconnexion aux 4 Piliers de vie intérieure :** Intégration concrète et suivie des piliers travaillés avec la psychiatre (*Nature, Relations, Créativité, Spiritualité*).
6. **Valorisation & Mémoire des Victoires :** Coffre à victoires pour rebooster la confiance lors des phases de doute, intégrant l'historique d'activité et l'import de données passées.

---

## 2. Périodicités, Granularité & Domaines de Vie

### 2.1 Modèle Temporel Hybride
L'application prend en charge 4 niveaux de granularité temporelle :
* **Niveau 1 : Vision & Objectifs Annuels (Horizon 2027)** — Grandes orientations stratégiques.
* **Niveau 2 : Objectifs Trimestriels (Q1, Q2, Q3, Q4)** — Max 1 à 2 objectifs majeurs par domaine avec jalons (*milestones*) visuels.
* **Niveau 3 : Priorités Hebdomadaires** — Quota restreint de 3 à 5 priorités maximum pour la semaine.
* **Niveau 4 : Focus Quotidien** — Sélection dynamique des actions du jour basée sur le Check-in Énergie.
* **Mode Timeline/Projet (Optionnel) :** Bascule possible vers une vue projet chronologique souple pour visualiser l'enchaînement des étapes dans le temps.

### 2.2 Sphères d'Attention & Quotas Visuels
Les actions et objectifs sont répartis en 4 pôles principaux :
1. **Pro & Data (Reconversion)**
2. **Perso & Famille**
3. **Maison & Vie Quotidienne (Intendance "pas funky")**
4. **Sport & Santé / Vie Intérieure**

**Mécanique de rééquilibrage :**
* **Jauge d'attention hebdomadaire :** Visualisation graphique de la répartition de l'effort (% Pro vs Perso vs Maison vs Santé).
* **Alertes douces non bloquantes :** Si le pôle *Pro/Data* dépasse 65 % de l'attention sur 3 jours glissants, l'application suggère une action douce pour la maison ou la famille.
* **Gestion des tâches "Pas Funky" (Intendance) :** File séparée "Logistique/Quotidien" pour traiter le ménage, les courses et les devoirs sans qu'ils ne polluent la liste des "grands objectifs". Possibilité d'associer un "Combo Plaisir" (ex. 15 min ménage + pause café/lecture).

### 2.3 Suivi des 4 Piliers de Vie Intérieure
Un espace dédié "4 Piliers" permet de nourrir la santé émotionnelle :
* **Nature :** Marche sans téléphone, observation extérieure, respiration.
* **Relations :** Temps de qualité avec un proche, message sincère, écoute.
* **Créativité :** Bricolage, écriture, dessin/code sans objectif de résultat.
* **Spiritualité :** Temps calme, méditation, lecture inspirante, intériorité.
* **Fonctionnement :** Banque d'idées concrètes par pilier, suggestions intelligentes basées sur la date de dernière activité, et intégration possible dans le débrief du soir.

---

## 3. Parcours Utilisateur & Ergonomie UX/UI

### 3.1 Rhythm of the Day (Parcours Quotidien)

#### Morning Ritual (8h30 - 15 secondes)
1. **Notification Push/Telegram douce :** *"Coucou, bien dormi ? Quel est ton niveau d'énergie aujourd'hui (1 à 5) ?"*
2. **Check-in Énergie rapide (1 tap) :**
   * **Score 1-2 (Mode Survie) :** Masque tout sauf 1 micro-action (5-15 min) ou 1 micro-pause.
   * **Score 3 (Standard) :** Affiche 2 à 3 priorités adaptées.
   * **Score 4-5 (Haute Énergie) :** Affiche les priorités de la semaine avec un **Plafond Anti-Burnout** (verrouillage de l'ajout de tâches lourdes supplémentaires pour préserver le lendemain).
3. **Affichage du "Pourquoi" :** Rappel discret en haut de l'écran de la raison profonde de l'objectif en cours.
4. **Intégration Google Calendar :** Affichage en filigrane des créneaux contraints du jour (RDV, horaires fixes).

#### Daytime (En cours de journée)
* **Vue "Focus du Moment" :** Écran principal épuré affichant l'action prioritaire avec :
  * Un timer inversé (timeboxing).
  * La **Definition of Done (DoD)** générée ou personnalisée.
  * Le bouton signature **"Fait à 80 % (Suffisant)"** (accordant la même gratification qu'un 100 %).
* **Rappel Intelligent (Optionnel/Conditionnel) :** Envoyé vers 14h30/15h00 **uniquement** si aucune action n'a été validée ou si le check-in du matin n'a pas été fait.
* **Bouton Micro-Pause / Recharge :** Accès en 1 tap à des activités de régulation sans écran.

#### Evening Debrief (17h30 / 21h00 - Mode 2 vitesses)
* **Mode Express (30 sec) :** Validation des actions faites + saisie d'une victoire.
* **Mode Posé (2 min) :** Saisie des 3 gratitudes / victoires du jour + bilan visuel d'activité.
* **Alimentation automatique :** Nourrit l'agenda d'activité et le coffre à victoires.

### 3.2 Gratification Visuelle : Révélation Pixel-Art
* **Mécanique :** À chaque création d'objectif, une illustration Pixel-Art au ton **humoristique et décalé** est assignée (sélectionnée ou générée en arrière-plan via prompts d'images).
* **Déblocage :** L'image est masquée par une grille de cases/pixels. Chaque action ou micro-étape validée "gratte" et révèle un morceau de l'image.
* **Galerie des Victoires :** Un onglet "Musée des Victoires" permet de revoir toutes les illustrations débloquées au fil de l'année.

### 3.3 Traçabilité des Pivots & Anti-Doute
* **Sas de refroidissement :** Un objectif ne peut être abandonné/remplacé qu'après un délai de 24h à 48h dans la zone "Parking à idées".
* **Historique des Schémas (Analytics comportementaux) :** L'application enregistre les moments où un programme a été mis en pause ou modifié pour permettre au développeur/utilisateur d'analyser ses schémas de lassitude à posteriori (ex. *"Tendance à pivoter au bout de 12 jours"*).
* **Ancre émotionnelle "Mon Pourquoi" :** Phrase d'intention visible lors de la baisse de motivation.

---

## 4. Module d'Intelligence Artificielle Cadrée (Free Tier LLM)

### 4.1 Principes & Rôles
* **Modèle :** Groq API (LLM rapide, gratuit en tier développeur) avec bascule possible vers d'autres fournisseurs sans réécriture du code.
* **Déclenchement 100 % sur demande :** Aucun appel automatique silencieux pour maîtriser les coûts et le temps de réponse.
* **Format strictement cadré (QCM / JSON) :** Interdiction des chats ouverts qui dispersent l'attention.

### 4.2 Cas d'Usage Intégrés
1. **Débloqueur de Tâches Floues :** Génération de 3 à 5 micro-étapes hyper-concrètes et réalisables en < 20 min.
2. **Générateur de Definition of Done (DoD) :** Proposition sous forme de QCM de 2-3 critères clairs pour savoir quand s'arrêter (le seuil des 80 %).
3. **Formulateur Anti-Perfectionnisme :** Aide à rédiger des brouillons de messages ou des contours de code "suffisamment bons" à 80 %.
4. **Onboarding Contextuel (Assistant de Migration) :** Ingestion et analyse des fichiers de contexte existants (fichiers Claude, historiques de reconversion Data, notes psy, réseau/contacts) pour pré-remplir le backlog, l'arbre de décision et le journal de victoires.

---

## 5. Architecture Technique & Déploiement

### 5.1 Stack Technique Décidée
* **Frontend Mobile/Desktop :** React + Vite (Progressive Web App - PWA) en **TypeScript**.
  * UI ultra-fluide, 0 ms de latence perçue (Optimistic UI).
  * Installable sur écran d'accueil Android/iOS/PC (Full screen, pas de barre d'adresse).
  * Support des thèmes Clair / Sombre / Auto (selon coucher du soleil ou préférences système).
* **Backend API :** **Python FastAPI**.
  * Traitement asynchrone, intégration facile des scripts d'IA (Groq) et de synchro Google Calendar.
  * Architecture modulaire DDD (Domain-Driven Design) ultra-documentée.
* **Base de Données & Authentification :** **Supabase (PostgreSQL managé + Auth Google)**.
  * PostgreSQL robuste avec règles de sécurité RLS (Row-Level Security).
  * Multi-tenant natif dès la V1 (`user_id` sur toutes les tables) pour garantir une évolution possible vers une version commercialisable.
* **Notification Engine :** Service Worker Web Push + Bot Telegram de secours pour assurer la délivrabilité des rappels.

### 5.2 Sécurité & Chiffrement "Zero-Knowledge" (E2EE)
* **Chiffrement hybride côté client (Web Crypto API - AES-GCM 256) :**
  * Les notes intimes (gratitudes, bilans de santé, "Mon Pourquoi", contenus des débriefs) sont chiffrées **dans le navigateur** avant envoi à la base de données.
  * Clé dérivée d'un code maître personnel connu de l'utilisateur seul (avec option d'ancrage sur des secrets locaux).
  * Les métadonnées structurelles (dates, scores d'énergie 1-5, statuts, identifiants de pôles) restent lisibles par le serveur pour permettre le filtrage et l'envoi des notifications.
* **Anonymisation LLM :** Les requêtes envoyées à l'API Groq sont purgées de toute donnée personnelle (nom, email, identifiant).

### 5.3 Synchro Hors-Ligne & Multi-Appareils
* **Architecture Offline-First (Outbox Queue) :**
  * Toutes les actions saisies ou cochées hors-ligne sont enregistrées dans IndexedDB via le Frontend React.
  * Dès que le réseau revient, une synchronisation arrière-plan réconcilie les données selon la règle *Last-Write-Wins* basée sur des timestamps vectoriels.

### 5.4 Déploiement & Infrastructure (Budget ~0 €)
* **Frontend PWA :** Vercel ou Cloudflare Pages (Gratuit).
* **Backend FastAPI :** Koyeb, Render ou Fly.io (Container Docker léger - Tier gratuit).
* **Database & Auth :** Supabase Free Tier.

```
+-------------------------------------------------------------------+
|                        FRONTEND (PWA)                             |
|  React + Vite + TypeScript (UI Optimiste, PWA, Offline Outbox)    |
|  Chiffrement AES-GCM Client (Zero-Knowledge Notes Intimes)        |
+---------------------------------+---------------------------------+
                                  |
                   REST API / JSON| (HTTPS / TLS 1.3)
                                  v
+-------------------------------------------------------------------+
|                        BACKEND (API)                              |
|  Python FastAPI (Business Logic, Energy Engine, Calendar Sync)    |
+-------------------+---------------------------+-------------------+
                    |                           |
     SQL (RLS)      |                           | HTTPS API
                    v                           v
+-------------------+-------+       +-----------+-------------------+
|   DATABASE & AUTH         |       |        LLM ENGINE             |
|   Supabase (PostgreSQL)   |       |   Groq API (QCM, DoD, IA)     |
+---------------------------+       +-------------------------------+
```

---

## 6. Méthodologie de Développement : "Je Garde le Contrôle"

### 6.1 Principes Anti-Boîte Noire (DataTalks.Club Standard)
Le développement de **Focus80** suivra une rigueur pédagogique stricte :

1. **Découpage en Sprints Atomiques :** Chaque fonctionnalité fait l'objet d'un module indépendant et d'une GitHub Issue dédiée avec critères d'acceptation testables (*Given / When / Then*).
2. **Documentation & Commentaires Explicites :** Tout le code généré ou co-écrit doit comporter un docstring explicatif en français décrivant le *pourquoi* et le *comment* de chaque fonction.
3. **Points de Contrôle par QCM Architectural (Checkpoints) :** À la fin de chaque étape de dev, une courte session de 3 à 4 questions/quiz sera soumise à l'utilisateur pour valider la compréhension des choix d'architecture, des flux de données et des structures du code.
4. **Validation Pas-à-Pas (Tests d'acceptation) :** Aucune brique technique ne sera assemblée avec la suivante tant qu'elle n'a pas été testée et exécutée manuellement par l'utilisateur.

---

## 7. Plan de Déploiement (Roadmap V1 MVP)

* **Phase 1 : Setup Spec-First & Schema DB**
  * Création du repository GitHub `focus80`, configuration `AGENTS.md`, PRD et `SPEC-MVP.md`.
  * Modélisation de la base Supabase PostgreSQL avec règles RLS et tables multi-tenant.
  * *Checkpoint Compréhension #1 : Modèle de données & Sécurité RLS.*

* **Phase 2 : Backend FastAPI Core & Service Énergie**
  * Développement des endpoints FastAPI (Check-in Énergie, CRUD Priorités, validation "Fait à 80 %").
  * Intégration du module Groq API pour la découpe de tâches/DoD en QCM.
  * Synchro iCal / Google Calendar.
  * *Checkpoint Compréhension #2 : Flux API & Découpement LLM.*

* **Phase 3 : Frontend React Vite PWA & Chiffrement Client**
  * Configuration PWA & Service Worker hors-ligne.
  * Développement de l'UI (Theme Manager Dark/Light, Vue Focus 15 sec, Jauge d'attention).
  * Implémentation du chiffrement Web Crypto API (AES-GCM).
  * *Checkpoint Compréhension #3 : State Management React & Zero-Knowledge.*

* **Phase 4 : Module Révélation Pixel-Art & Coffre à Victoires**
  * Système de masquage/déblocage de pixels par action validée.
  * Intégration des fichiers de contexte (Onboarding Assistant & Ingestion de données passées).

* **Phase 5 : Déploiement & Recette**
  * Push Frontend Vercel + Backend Koyeb/Render.
  * Tests d'usage réel sur mobile et PC.
