# Focus80 — Document de Référence Fonctionnel (`plan.md`)

Ce document consolide l'intégralité des décisions fonctionnelles du brainstorming (Questions 1 à 122), incluant toutes les corrections et précisions apportées en cours de conception. Il constitue la référence unique du produit Focus80 pour accompagner le démarrage du développement avec l'agent PM et l'agent développeur.

---

## 1. Présentation générale

### 1.1 Présentation de Focus80

Focus80 est une application d'accompagnement intelligent conçue pour aider à faire avancer des projets importants dans la durée, sans surcharge cognitive ni culpabilisation. Contrairement à un gestionnaire de tâches classique (to-do list) qui accumule des listes interminables, Focus80 agit comme un copilote structurant qui transforme des objectifs complexes en parcours progressifs et adapte le travail quotidien à l'état physique et mental de l'utilisateur.

### 1.2 Problématique et public ciblé

* **Public ciblé :** Personnes présentant un TDAH ou rencontrant des difficultés de concentration, de priorisation, d'initiation à l'action (procrastination), de perfectionnisme paralysant et de surcharge cognitive.

* **Problématiques résolues :**

  * La perte de vue d'ensemble lorsque l'on rentre trop vite dans les détails.

  * La paralysie face à une montagne de tâches ou d'actions à réaliser.

  * L'abandon des projets en cours de route par dispersion ou découragement.

  * Le perfectionnisme qui empêche de clôturer une tâche.

  * L'inadéquation entre les objectifs prévus et l'énergie réelle disponible au quotidien.

### 1.3 Philosophie et principes fondamentaux

* **Le principe « Fait à 80 %, c'est suffisant ! » :** Cœur identitaire de l'application. Une action suffisamment avancée pour remplir son objectif est validée définitivement avec la même gratification qu'une réalisation à 100 %, luttant ainsi contre le perfectionnisme.

* **Une seule prochaine action à la fois :** L'utilisateur garde une vision globale du parcours (les grandes étapes), mais ne voit qu'une seule action concrète à réaliser à l'instant T, générée progressivement par l'IA.

* **L'IA comme copilote, jamais comme autorité :** L'IA structure, analyse, recommande et décompose, mais l'utilisateur conserve toujours le dernier mot. Aucune décision n'est imposée.

* **Bienveillance et zéro culpabilisation :** Pas de retard affiché en rouge, pas d'injonction à la productivité. Une journée de repos recommandée et acceptée n'est jamais considérée comme un échec.

* **Approche progressive :** Éviter de tout concevoir ou planifier d'entrée de jeu ; les projets et les réglages se construisent et s'affinent au fur et à mesure de l'utilisation.

---

## 2. Vision fonctionnelle globale

### 2.1 Vue d'ensemble et grands modules

L'application s'articule autour de **deux grands espaces de vie distincts** afin d'éviter la pollution mentale (seul l'Espace Projets est inclus en V1) :

1. **L'Espace Projets (Cœur de Focus80 — V1) :** Dédié aux objectifs importants (à finalité précise ou continus), organisés par domaines de vie et structurés en parcours d'étapes.

2. **L'Espace Intendance (Reporté après la V1) :** Dédié aux tâches courantes du quotidien (courses, ménage, administratif) et aux *Combos plaisir*, pour qu'elles n'encombrent pas les projets tout en étant prises en compte dans la charge mentale et temporelle.

Autour de l'Espace Projets gravitent **cinq moteurs fonctionnels** :

* **Le Moteur de Parcours & Exécution :** Création assistée par IA, feuille de route visuelle, génération progressive et affichage d'une seule prochaine action, capture d'idées, minuteur et validation à 80 %.

* **Le Check-in Énergie & Régulation :** Évaluation adaptative de l'énergie physique et de l'état mental pour ajuster le projet recommandé, la quantité, la nature et le rythme du travail (y compris la recommandation de repos).

* **Le Moteur de Recommandation & Équilibrage :** Sélection intelligente du projet à privilégier pour éviter la dispersion ou l'oubli d'un projet.

* **Le Tableau de Bord & Analyse Bienveillante :** Suivi visuel des progrès et analyses périodiques de l'IA orientées vers la compréhension de soi (sans logique de performance).

* **La Mémoire Durable & Maîtrisable :** Historique des projets, des idées mises de côté, des actions refusées et des préférences utilisateur, consultable et modifiable à tout moment.

### 2.2 Parcours général de l'utilisateur

1. **Première utilisation (Onboarding) :** Démarrage immédiat accompagné par l'IA, sans longue configuration initiale : création guidée du premier projet et présentation progressive des fonctions essentielles au moment opportun.

2. **Ouverture quotidienne :** Déclenchement adaptatif du **Check-in Énergie** (énergie physique 1–5 + état(s) mental(aux)).

3. **Arrivée sur l'Écran Principal Adaptatif :** Focus80 adapte la vue affichée selon le contexte et l'état de l'utilisateur (Mode action unique, Vue quotidienne avec projet recommandé, ou Assistant IA), tout en laissant une liberté totale pour basculer d'une vue à l'autre.

4. **Passage à l'action (Session de travail) :** L'utilisateur accepte la recommandation (ou choisit un autre projet). Il travaille dans l'espace interactif (action en cours, sous-étapes temporaires, critères DoD à 80 %, minuteur) avec la possibilité de capturer rapidement toute nouvelle idée sans quitter sa session.

5. **Clôture de l'action :** Validation via *« Fait à 80 % — C'est suffisant ! »* (ou fin du minuteur avec recommandation de l'IA). L'IA génère et affiche automatiquement la prochaine action en tenant compte de l'avancement réel.

---

## 3. Gestion des projets

### 3.1 Typologie et organisation des projets

* **Deux types de projets pris en charge :**

  * *Projets à finalité :* Objectif avec un résultat concret marquant la fin (ex. : créer une application, rénover une pièce, obtenir une certification).

  * *Projets continus :* Démarche d'amélioration sans date de fin précise (ex. : condition physique, apprentissage). Suivis via des étapes à long terme, des cycles intermédiaires renouvelables et un suivi continu des progrès.

* **Domaines de vie :** Les projets peuvent être rattachés à des domaines prédéfinis mais personnalisables (*Professionnel, Personnel & Famille, Maison & Quotidien, Santé & Bien-être*). Focus80 veille à un équilibre dynamique entre ces domaines (alerte douce et ajustement des recommandations en cas de déséquilibre prolongé).

* **Seuil suggéré de projets actifs :** La valeur retenue est de **5 projets actifs**. La portée du seuil (globale, tous domaines confondus, ou autre périmètre) reste à décider ; ne pas déduire de cette valeur seule le périmètre de comptage. Une fois la portée décidée, le dépassement peut déclencher une suggestion douce de rééquilibrage et rendre les recommandations quotidiennes plus sélectives. Le seuil reste indicatif : il ne bloque jamais la création ni l'activité des projets. La mise en pause reste reportée en V2.

### 3.2 Création assistée et définition des objectifs

* **Création semi-guidée :** L'utilisateur décrit son projet librement avec ses propres mots (même de façon désordonnée). L'IA analyse le texte, identifie les informations manquantes et pose uniquement les questions nécessaires, **une par une**.

* **Importance et Échéances :**

  * *Importance :* L'IA propose un niveau de priorité parmi **Secondaire, Important, Prioritaire**, avec une brève justification ; l'utilisateur valide ou modifie librement à tout moment. Une valeur absente reste neutre et non classée. Les valeurs existantes sont conservées sans conversion automatique ni reclassement rétroactif ; leur conversion n'a lieu qu'à la suite d'une modification explicite par l'utilisateur.

  * *Échéances :* Facultatives. L'IA peut suggérer une date limite globale réaliste ainsi que des jalons intermédiaires par étape. L'utilisateur accepte, modifie ou supprime chaque date individuellement.

  * *Réajustement des dates après repos (Q109) :* Lorsqu'une journée de repos décale le travail, l'IA recalcule les délais et propose un calendrier actualisé que l'utilisateur est libre d'accepter ou de refuser.

### 3.3 Construction et visualisation des parcours

* **Feuille de route visuelle :** Chaque projet est représenté par un chemin graphique composé d'étapes successives affichant leur statut (*Terminée*, *En cours*, *À venir*) et leurs jalons éventuels.

* **Validation flexible à la création :** L'utilisateur peut accepter le parcours proposé en bloc, examiner/modifier les étapes une par une, ou retravailler l'ensemble avant activation.

* **Pondération invisible de la progression (Q57–Q58, Q93) :** L'IA attribue automatiquement un poids à chaque étape et action selon la charge de travail qu'elle représente. Ce calcul reste totalement invisible pour l'utilisateur, qui ne voit qu'un indicateur global d'avancement clair et cohérent.

### 3.4 Étapes, actions et génération progressive (Règles Q87–Q99)

* **Génération progressive une par une (Q87–Q88) :** L'IA ne génère pas toutes les petites actions dès le départ. Elle génère **uniquement la prochaine action** en tenant compte de l'avancement réel, et l'affiche automatiquement dès que la précédente est validée (sans validation administrative intermédiaire).

* **Règle stricte de rattachement — Zéro action flottante (Q92–Q93) :** **Aucune action ne peut flotter indépendamment du parcours d'un projet.** Toute action (générée par l'IA ou créée manuellement par l'utilisateur) doit obligatoirement être rattachée à une étape existante (actuelle ou future) ou justifier la création d'une nouvelle étape. Toutes les actions du parcours contribuent à la progression globale.

* **Action sur la proposition de l'IA (Q89–Q91) :** Face à la prochaine action affichée, l'utilisateur peut à tout moment :

  1. La **modifier** directement (titre/description) ou créer sa propre action.

  2. Demander à l'IA de la **remplacer** par une autre proposition.

  3. Cliquer sur *« Décomposer davantage »* pour la diviser en actions plus petites.

  * *Mémorisation des refus (Q90) :* Lorsqu'une proposition d'action est refusée/remplacée, elle est conservée dans un historique intelligent (avec la raison éventuelle du refus) afin d'améliorer les futures suggestions de l'IA.

* **Capture et filtrage anti-dispersion des idées supplémentaires (Q94–Q99) :**

  * *Capture rapide en session (Q97) :* Pendant qu'il travaille, l'utilisateur peut noter rapidement une idée surgissante sans interrompre sa session.

  * *Analyse différée et non intrusive (Q98–Q99) :* L'IA analyse les idées en attente à un moment pertinent (sans couper le travail en cours) et les présente **une seule idée à la fois**, en attendant la décision de l'utilisateur avant de passer à la suivante.

  * *Tri par pertinence (Q94) :* Si l'idée est pertinente pour l'objectif du projet, l'IA propose de l'intégrer à une étape existante ou d'en faire une nouvelle étape. Si elle risque de créer de la dispersion, elle est mise de côté dans l'historique du projet sans encombrer le parcours actif.

  * *Réexamen ultérieur (Q95–Q96) :* L'IA peut proposer proactivement de réexaminer une idée mise de côté si le contexte évolue (ou l'utilisateur peut le demander). Toute réintégration nécessite obligatoirement l'accord explicite de l'utilisateur.

### 3.5 Exécution d'une action et espace de travail

* **Écran de session interactif :** Affiche l'action en cours, ses sous-étapes temporaires (check-list éphémère d'exécution), le minuteur, le bouton de capture rapide d'idée et l'accès à l'aide IA.

* **Durée et Minuteur :** L'IA estime une durée courte et réaliste adaptée à l'action et pré-règle le minuteur. L'utilisateur peut modifier cette durée avant de lancer la session.

* **Definition of Done (DoD) à 80 % :** Pour chaque action, l'IA définit un résultat attendu et quelques critères simples indiquant quand le travail est suffisant. L'utilisateur reste seul juge pour valider *« Fait à 80 % — C'est suffisant ! »*.

* **Fin de minuteur & Interruptions :**

  * *À la fin du temps :* L'IA croise les sous-étapes cochées et un bref bilan guidé pour recommander de **Terminer (80 %)**, **Continuer** ou **Reporter**.

  * *Interruption volontaire :* Choix entre *Pause* (reprise immédiate), *Reprendre plus tard* (sauvegarde de l'avancement) ou *Terminer la session*.

  * *Changement libre de projet :* L'utilisateur peut basculer vers un autre projet à tout moment ; l'avancement, les sous-étapes cochées et le temps passé sont sauvegardés automatiquement.

### 3.6 Évolution, reprise et achèvement des projets

* **Modification du parcours en cours de route :** L'utilisateur peut modifier manuellement les étapes, demander une révision à l'IA ou accepter des suggestions proactives de l'IA (validation en bloc, au détail ou après retouche). **Les étapes déjà terminées restent intactes par défaut** pour préserver l'historique.

* **Reprise après interruption prolongée :** Si un projet est délaissé, Focus80 accueille l'utilisateur en 3 temps : *Reconnexion* (rappel de l'objectif et du chemin parcouru), *Point de situation* (quelques questions courtes si le temps écoulé le justifie) et *Reprise progressive* (proposition d'une petite action facile).

* **Achèvement (Correction Q74) :** Lorsque la dernière étape est terminée, l'IA réalise un **bilan final** avec l'utilisateur pour vérifier si le résultat attendu est atteint et proposer d'éventuels ajustements. L'utilisateur confirme ensuite la réussite pour clôturer le projet.

* **Statuts en V1 vs Évolutions (Q80–Q82) :** En V1, un projet n'a que deux statuts (*Actif* ou *Terminé*). La mise en pause, la réévaluation d'abandon avec l'IA, la suppression/archivage de projets abandonnés et la réouverture sous forme de nouvelles phases chronologiques sont reportés après la V1.

---

## 4. Check-in énergie et adaptation

> **Arbitrage vital (Q100) :** Le check-in énergie et état mental est indispensable à l'usage quotidien et est **pleinement intégré dès la V1**.

### 4.1 Déclenchement adaptatif et non intrusif (Q101–Q104)

* **Déclenchement adaptatif :** Le check-in n'est pas un verrou bloquant systématique. Focus80 le propose au premier lancement de la journée, puis évalue de manière adaptative s'il est pertinent de proposer une actualisation selon l'heure, le temps écoulé et les changements d'activité.

* **Actualisation libre :** L'utilisateur peut mettre à jour son état à tout moment de la journée.

* **Gestion des ignorances :** Si l'utilisateur ignore ou annule une proposition in-app, Focus80 reporte discrètement toute nouvelle proposition pendant au moins 2 heures. Après ce délai, au plus une autre proposition peut être présentée, et uniquement lors d'un nouvel événement éligible au premier plan ou d'un changement de contexte pertinent — jamais à chaque écran ou action. L'accès manuel au check-in reste toujours disponible. Les rappels de check-in utilisent uniquement l'in-app en V1 ; aucune notification système de rappel de check-in n'est envoyée.

### 4.2 Double dimension évaluée

1. **Énergie physique :** Échelle simple de 1 à 5 (1 = Épuisé à 5 = Excellent).

2. **État mental :** Sélection multiple parmi des états prédéfinis (ex. : *Serein, Motivé, Stressé, Dispersé, Découragé*), permettant d'exprimer des états mixtes (ex. : *Motivé mais stressé*).

### 4.3 Influence sur les recommandations et droit au repos (Q105–Q108)

* **Arbitrage entre priorité et état réel (Q105–Q106) :** L'IA croise les priorités/échéances des projets avec l'énergie physique et l'état mental. En cas de conflit (ex. : projet urgent mais énergie très basse ou forte dispersion), l'IA arbitre selon les conséquences d'un report et les possibilités d'adaptation, formule une **recommandation argumentée**, et laisse l'utilisateur décider.

* **Adaptation sur 3 axes :** Quantité de travail, nature de l'action (simple/mécanique vs exigeante) et rythme/durée des sessions.

* **Recommandation de repos complet (Q107–Q108) :** Selon l'état de fatigue ou de saturation mentale, Focus80 peut recommander une action normale, une action très légère, ou **de ne pas travailler (repos complet)**.

  * Si l'utilisateur accepte le repos, la journée est considérée comme terminée (zéro culpabilisation), les actions non réalisées sont conservées intactes, et l'utilisateur reste libre de revenir travailler spontanément plus tard.

---

## 5. Intelligence artificielle

L'IA agit comme un **copilote bienveillant, structurant et non intrusif** :

* **Entretien et structuration :** Poser des questions ciblées **une par une** (souvent sous forme de QCM courts pour éviter la fatigue rédactionnelle) lors de la création de projet, des blocages en session, de l'analyse des idées en attente ou des bilans.

* **Génération progressive & DoD :** Construire des étapes pondérées, générer uniquement la prochaine action avec ses critères d'achèvement à 80 %, et redécouper une action à la demande (*« Décomposer davantage »*).

* **Filtrage anti-dispersion :** Analyser les idées capturées en cours de projet (en différé, une par une) pour les rattacher au parcours si pertinentes ou les archiver dans l'historique du projet sinon.

* **Recommandation dynamique de projet :** Croiser **Importance, Proximité de l'échéance, Temps écoulé depuis la dernière activité, Avancement** et **État énergétique du jour** pour suggérer le projet le plus pertinent (avec explication courte et apprentissage des refus).

* **Analyses périodiques bienveillantes (Q117) :** Identifier les tendances, les difficultés récurrentes et les facteurs facilitants ou bloquants pour aider l'utilisateur à mieux se connaître, sans jamais le juger ni le noter.

* **Modalités d'interaction (Q118) :** Communication **textuelle et vocale** dès la V1 — l'utilisateur peut saisir au clavier, dicter vocalement ses idées/réponses et écouter les réponses de l'IA.

* **Fournisseur IA V1 :** Groq est le fournisseur retenu, avec le modèle `openai/gpt-oss-20b` uniquement si sa disponibilité sur le plan Free est confirmée dans le compte du propriétaire. L'usage reste limité au plan Free, sans passage automatique à une offre payante. Les requêtes d'inférence ne sont pas conservées par défaut ; Groq peut toutefois conserver des journaux jusqu'à 30 jours pour la fiabilité ou la lutte contre les abus, et le traitement/la conservation des données se fait aux États-Unis. Le propriétaire accepte ce traitement par défaut et souhaite activer Zero Data Retention (ZDR) si disponible sur son compte Free. La disponibilité du modèle sur Free et l'état effectif de ZDR doivent être vérifiés dans le compte du propriétaire avant intégration ; l'issue #54 reste ouverte jusqu'à ces vérifications.

* **Secret du fournisseur IA :** Le secret requis est nommé `GROQ_API_KEY` et le propriétaire le provisionne dans les environnements cibles. Ne jamais demander ni enregistrer sa valeur dans le dépôt ou GitHub.

---

## 6. Interface et expérience utilisateur (UX)

### 6.1 Grands espaces, navigation et écrans principaux (Q111–Q113)

* **Navigation permanente (Q113) :** Une barre ou un menu de navigation permanent donne accès aux grandes rubriques de l'application à tout moment.

* **Écran principal adaptatif avec liberté totale (Q111–Q112) :** Après le check-in, Focus80 adapte automatiquement la vue d'accueil selon le contexte et l'état de l'utilisateur parmi trois modes :

  1. *Mode Action :* Une seule prochaine action clairement affichée pour démarrer sans friction.

  2. *Vue Quotidienne :* Vue d'ensemble avec projet recommandé argumenté, prochaine action et priorités.

  3. *Assistant IA :* Échange guidé pour orienter et débloquer l'utilisateur.

  * **Liberté de bascule :** L'utilisateur peut passer librement d'une vue à l'autre à tout moment d'un simple geste.

* **Autres écrans principaux :**

  * *Vue d'ensemble des Projets :* Liste des projets actifs et terminés par domaines de vie, avec progression globale.

  * *Vue Parcours Projet :* Feuille de route graphique complète des étapes (terminées, en cours, à venir), jalons, prochaine action unique et accès à l'historique du projet (actions réalisées, idées mises de côté).

  * *Espace de Travail (Session Focus) :* Action en cours, DoD à 80 %, sous-étapes temporaires, minuteur réglable, capture rapide d'idée et aide IA.

  * *Tableau de Bord Personnel :* Progression, actions réalisées, régularité et analyses périodiques de l'IA.

### 6.2 Notifications et personnalisation (Q114, Q119)

* **Notifications intelligentes et non insistantes (Q114) :** Pas de harcèlement ni de rappels rigides. L'IA choisit uniquement les moments contextuellement pertinents pour suggérer une action, un check-in ou une reprise.

* **Personnalisation progressive (Q119) :** Quelques réglages essentiels sont disponibles dès la V1 (domaines de vie, voix/texte, etc.). Au fil de l'usage, l'IA apprend les préférences de l'utilisateur et lui propose des ajustements soumis à son accord.

---

## 7. Suivi, progression et mémoire utilisateur

### 7.1 Suivi et tableau de bord (Q117)

* **Tableau de bord personnel (V1) :** Visualisation claire de la progression des projets, des actions réalisées (y compris à 80 %), de la régularité et de l'évolution dans le temps, dans une **logique bienveillante de compréhension de soi et non de performance**.

* **Analyses périodiques de l'IA (V1) :** Synthèses régulières mettant en lumière les schémas de fonctionnement de l'utilisateur (moments favorables, sources de blocage récurrentes) et proposant des pistes d'adaptation.

### 7.2 Données et mémoire durable maîtrisable (Q120)

* **Mémoire durable :** Focus80 conserve le contexte utile sur la durée (projets, parcours, historique des actions réalisées et refusées, idées archivées, journaux d'énergie/état mental, préférences apprises) afin d'affiner la pertinence de l'IA.

* **Contrôle total par l'utilisateur :** L'utilisateur dispose d'un accès transparent lui permettant de **consulter, corriger et supprimer** à tout moment les informations mémorisées par l'IA.

---

## 8. Périmètre fonctionnel : V1 vs Évolutions futures

Conformément à l'approche progressive validée (Q50, Q80–Q82, Q100, Q110, Q115–Q116, Q121), Focus80 V1 est une **application personnelle et autonome** centrée sur l'avancement des projets et la régulation par l'énergie.

### 8.1 Périmètre de la V1 (Produit minimum réellement utilisable)

* **Usage personnel et autonome (Q115, Q121) :** Utilisation individuelle, sans fonctionnalités collaboratives et sans dépendance à des intégrations externes (pas de connexion agenda requise en V1).

* **Onboarding accompagné par l'IA (Q122) :** Création immédiate du premier projet et découverte progressive des fonctions au moment opportun.

* **Check-in Énergie & État mental adaptatif (Q100–Q108) :** Énergie physique (1–5) + sélection multiple d'états mentaux, déclenchement adaptatif non insistant, arbitrage priorité/état et recommandation de repos complet.

* **Gestion multi-projets & Parcours visuel :** Création semi-guidée par IA (questions une par une), domaines de vie personnalisables, importance et échéances facultatives (avec proposition de réajustement après repos), feuille de route graphique et progression pondérée invisible.

* **Moteur d'exécution « Focus80 » (Q87–Q99) :**

  * Génération progressive et affichage automatique d'une **seule prochaine action** à la fois (zéro action flottante hors étape).

  * Criteria DoD à 80 % et validation définitive *« Fait à 80 % — C'est suffisant ! »*.

  * Modification manuelle, création d'action rattachée à une étape, remplacement (avec mémorisation des refus) et bouton *« Décomposer davantage »*.

  * Session interactive avec sous-étapes temporaires, minuteur réglable, gestion des interruptions et bascule libre entre projets.

  * Capture rapide d'idées en session, analyse différée une par une par l'IA (intégration au parcours ou archivage dans l'historique du projet) et réexamen sur validation.

* **Recommandation dynamique de projet & Écran adaptatif (Q111–Q113) :** Navigation permanente, accueil adaptatif avec bascule libre entre vues, recommandation argumentée et notifications contextuelles douces.

* **Interactions Texte & Voix (Q118) :** Saisie texte, dictée vocale et synthèse vocale des réponses de l'IA.

* **Suivi, Bilan de clôture & Mémoire maîtrisable (Q74, Q117, Q119–Q120) :** Tableau de bord personnel, analyses périodiques de l'IA, bilan final assisté avant clôture d'un projet (statuts *Actif* et *Terminé*), personnalisation progressive et mémoire consultable/modifiable/supprimable.

### 8.2 Fonctionnalités volontairement reportées (Évolutions futures)

* **Intégration de l'Agenda (Q13–Q16, Q121) :** Lecture des créneaux occupés, estimation automatique des disponibilités, inscription automatique ou validée des sessions de travail dans l'agenda externe et replanification dynamique en cas d'imprévu.

* **Espace Intendance & Combos Plaisir (Q38–Q43, Q116) :** Gestion séparée des tâches courantes et routines hors projets (courses, ménage, administratif) et bibliothèque personnelle d'associations tâche contraignante + activité agréable.

* **Cycles de vie avancés des projets (Q30–Q31, Q76–Q82) :** Mise en pause d'un projet, réévaluation d'abandon avec l'IA, suppression/archivage de projets abandonnés, et réouverture d'un projet terminé sous forme de nouvelles phases chronologiques.

* **Bilan quotidien du soir, Journal personnel & Coffre à victoires global (Q44–Q47) :** Bilan du soir dédié (mode express/approfondi) et récapitulatifs hebdomadaires/mensuels globaux.

* **Partage et collaboration (Q115) :** Partage de certains projets ou travail collaboratif à plusieurs participants.

---

## 9. Points restant à préciser avec l'agent PM

Conformément à la méthodologie définie (Q109–Q110), les choix techniques (stack, architecture logicielle, base de données, infrastructure, API) ainsi que le découpage en user stories, critères d'acceptation et plans de tests seront définis directement avec l'agent PM et l'agent développeur au démarrage du projet.

Sur le plan fonctionnel, voici les détails pratiques restant à préciser lors du grooming initial avec l'agent PM :

1. **Portée du seuil recommandé de projets actifs (#56) :** Le nombre retenu est de 5 projets actifs ; sa portée (globale ou autre) et sa formulation côté utilisateur restent à décider avant d'implémenter le signal. L'issue #56 reste ouverte ; ne pas déduire de la valeur seule le périmètre de comptage.

2. **Réglages essentiels de la V1 :** Lister précisément les quelques paramètres exposés dès la V1 dans l'écran de réglages (ex. : personnalisation des domaines de vie, activation/désactivation des notifications contextuelles, préférences vocales).

3. **Consultation de l'historique projet en V1 :** Définir l'ergonomie simple permettant de consulter au sein d'un projet les actions déjà terminées, les propositions d'actions refusées et les idées mises de côté (avant l'arrivée du Coffre à victoires global en V2).

4. **Vérifications du compte Groq avant l'intégration IA (#54, #8) :** Le propriétaire doit confirmer que `openai/gpt-oss-20b` est disponible sur son plan Free et vérifier si ZDR y est disponible et effectivement activé. L'issue #54 reste ouverte jusqu'à ces vérifications ; l'issue #8 reste bloquée et n'est pas débloquée par ces décisions documentées.\n# Focus80 — Document de Référence Fonctionnel (`plan.md`)

Ce document consolide l'intégralité des décisions fonctionnelles du brainstorming (Questions 1 à 122), incluant toutes les corrections et précisions apportées en cours de conception. Il constitue la référence unique du produit Focus80 pour accompagner le démarrage du développement avec l'agent PM et l'agent développeur.

---

## 1. Présentation générale

### 1.1 Présentation de Focus80

Focus80 est une application d'accompagnement intelligent conçue pour aider à faire avancer des projets importants dans la durée, sans surcharge cognitive ni culpabilisation. Contrairement à un gestionnaire de tâches classique (to-do list) qui accumule des listes interminables, Focus80 agit comme un copilote structurant qui transforme des objectifs complexes en parcours progressifs et adapte le travail quotidien à l'état physique et mental de l'utilisateur.

### 1.2 Problématique et public ciblé

* **Public ciblé :** Personnes présentant un TDAH ou rencontrant des difficultés de concentration, de priorisation, d'initiation à l'action (procrastination), de perfectionnisme paralysant et de surcharge cognitive.

* **Problématiques résolues :**
  * La perte de vue d'ensemble lorsque l'on rentre trop vite dans les détails.
  * La paralysie face à une montagne de tâches ou d'actions à réaliser.
  * L'abandon des projets en cours de route par dispersion ou découragement.
  * Le perfectionnisme qui empêche de clôturer une tâche.
  * L'inadéquation entre les objectifs prévus et l'énergie réelle disponible au quotidien.

### 1.3 Philosophie et principes fondamentaux

* **Le principe « Fait à 80 %, c'est suffisant ! » :** Cœur identitaire de l'application. Une action suffisamment avancée pour remplir son objectif est validée définitivement avec la même gratification qu'une réalisation à 100 %, luttant ainsi contre le perfectionnisme.

* **Une seule prochaine action à la fois :** L'utilisateur garde une vision globale du parcours (les grandes étapes), mais ne voit qu'une seule action concrète à réaliser à l'instant T, générée progressivement par l'IA.

* **L'IA comme copilote, jamais comme autorité :** L'IA structure, analyse, recommande et décompose, mais l'utilisateur conserve toujours le dernier mot. Aucune décision n'est imposée.

* **Bienveillance et zéro culpabilisation :** Pas de retard affiché en rouge, pas d'injonction à la productivité. Une journée de repos recommandée et acceptée n'est jamais considérée comme un échec.

* **Approche progressive :** Éviter de tout concevoir ou planifier d'entrée de jeu ; les projets et les réglages se construisent et s'affinent au fur et à mesure de l'utilisation.

---

## 2. Vision fonctionnelle globale

### 2.1 Vue d'ensemble et grands modules

L'application s'articule autour de **deux grands espaces de vie distincts** afin d'éviter la pollution mentale (seul l'Espace Projets est inclus en V1) :

1. **L'Espace Projets (Cœur de Focus80 — V1) :** Dédié aux objectifs importants (à finalité précise ou continus), organisés par domaines de vie et structurés en parcours d'étapes.

2. **L'Espace Intendance (Reporté après la V1) :** Dédié aux tâches courantes du quotidien (courses, ménage, administratif) et aux *Combos plaisir*, pour qu'elles n'encombrent pas les projets tout en étant prises en compte dans la charge mentale et temporelle.

Autour de l'Espace Projets gravitent **cinq moteurs fonctionnels** :

* **Le Moteur de Parcours & Exécution :** Création assistée par IA, feuille de route visuelle, génération progressive et affichage d'une seule prochaine action, capture d'idées, minuteur et validation à 80 %.

* **Le Check-in Énergie & Régulation :** Évaluation adaptative de l'énergie physique et de l'état mental pour ajuster le projet recommandé, la quantité, la nature et le rythme du travail (y compris la recommandation de repos).

* **Le Moteur de Recommandation & Équilibrage :** Sélection intelligente du projet à privilégier pour éviter la dispersion ou l'oubli d'un projet.

* **Le Tableau de Bord & Analyse Bienveillante :** Suivi visuel des progrès et analyses périodiques de l'IA orientées vers la compréhension de soi (sans logique de performance).

* **La Mémoire Durable & Maîtrisable :** Historique des projets, des idées mises de côté, des actions refusées et des préférences utilisateur, consultable et modifiable à tout moment.

### 2.2 Parcours général de l'utilisateur

1. **Première utilisation (Onboarding) :** Démarrage immédiat accompagné par l'IA, sans longue configuration initiale : création guidée du premier projet et présentation progressive des fonctions essentielles au moment opportun.

2. **Ouverture quotidienne :** Déclenchement adaptatif du **Check-in Énergie** (énergie physique 1–5 + état(s) mental(aux)).

3. **Arrivée sur l'Écran Principal Adaptatif :** Focus80 adapte la vue affichée selon le contexte et l'état de l'utilisateur (Mode action unique, Vue quotidienne avec projet recommandé, ou Assistant IA), tout en laissant une liberté totale pour basculer d'une vue à l'autre.

4. **Passage à l'action (Session de travail) :** L'utilisateur accepte la recommandation (ou choisit un autre projet). Il travaille dans l'espace interactif (action en cours, sous-étapes temporaires, critères DoD à 80 %, minuteur) avec la possibilité de capturer rapidement toute nouvelle idée sans quitter sa session.

5. **Clôture de l'action :** Validation via *« Fait à 80 % — C'est suffisant ! »* (ou fin du minuteur avec recommandation de l'IA). L'IA génère et affiche automatiquement la prochaine action en tenant compte de l'avancement réel.

---

## 3. Gestion des projets

### 3.1 Typologie et organisation des projets

* **Deux types de projets pris en charge :**
  * *Projets à finalité :* Objectif avec un résultat concret marquant la fin (ex. : créer une application, rénover une pièce, obtenir une certification).
  * *Projets continus :* Démarche d'amélioration sans date de fin précise (ex. : condition physique, apprentissage). Suivis via des étapes à long terme, des cycles intermédiaires renouvelables et un suivi continu des progrès.

* **Domaines de vie :** Les projets peuvent être rattachés à des domaines prédéfinis mais personnalisables (*Professionnel, Personnel & Famille, Maison & Quotidien, Santé & Bien-être*). Focus80 veille à un équilibre dynamique entre ces domaines (alerte douce et ajustement des recommandations en cas de déséquilibre prolongé).

* **Seuil suggéré de projets actifs :** La valeur retenue est de **5 projets actifs**. La portée du seuil (globale, tous domaines confondus, ou autre périmètre) reste à décider ; ne pas déduire de cette valeur seule le périmètre de comptage. Une fois la portée décidée, le dépassement peut déclencher une suggestion douce de rééquilibrage et rendre les recommandations quotidiennes plus sélectives. Le seuil reste indicatif : il ne bloque jamais la création ni l'activité des projets. La mise en pause reste reportée en V2.

### 3.2 Création assistée et définition des objectifs

* **Création semi-guidée :** L'utilisateur décrit son projet librement avec ses propres mots (même de façon désordonnée). L'IA analyse le texte, identifie les informations manquantes et pose uniquement les questions nécessaires, **une par une**.

* **Importance et Échéances :**
  * *Importance :* L'IA propose un niveau de priorité parmi **Secondaire, Important, Prioritaire**, avec une brève justification ; l'utilisateur valide ou modifie librement à tout moment. Une valeur absente reste neutre et non classée. Les valeurs existantes sont conservées sans conversion automatique ni reclassement rétroactif ; leur conversion n'a lieu qu'à la suite d'une modification explicite par l'utilisateur.
  * *Échéances :* Facultatives. L'IA peut suggérer une date limite globale réaliste ainsi que des jalons intermédiaires par étape. L'utilisateur accepte, modifie ou supprime chaque date individuellement.
  * *Réajustement des dates après repos (Q109) :* Lorsqu'une journée de repos décale le travail, l'IA recalcule les délais et propose un calendrier actualisé que l'utilisateur est libre d'accepter ou de refuser.

### 3.3 Construction et visualisation des parcours

* **Feuille de route visuelle :** Chaque projet est représenté par un chemin graphique composé d'étapes successives affichant leur statut (*Terminée*, *En cours*, *À venir*) et leurs jalons éventuels.

* **Validation flexible à la création :** L'utilisateur peut accepter le parcours proposé en bloc, examiner/modifier les étapes une par une, ou retravailler l'ensemble avant activation.

* **Pondération invisible de la progression (Q57–Q58, Q93) :** L'IA attribue automatiquement un poids à chaque étape et action selon la charge de travail qu'elle représente. Ce calcul reste totalement invisible pour l'utilisateur, qui ne voit qu'un indicateur global d'avancement clair et cohérent.

### 3.4 Étapes, actions et génération progressive (Règles Q87–Q99)

* **Génération progressive une par une (Q87–Q88) :** L'IA ne génère pas toutes les petites actions dès le départ. Elle génère **uniquement la prochaine action** en tenant compte de l'avancement réel, et l'affiche automatiquement dès que la précédente est validée (sans validation administrative intermédiaire).

* **Règle stricte de rattachement — Zéro action flottante (Q92–Q93) :** **Aucune action ne peut flotter indépendamment du parcours d'un projet.** Toute action (générée par l'IA ou créée manuellement par l'utilisateur) doit obligatoirement être rattachée à une étape existante (actuelle ou future) ou justifier la création d'une nouvelle étape. Toutes les actions du parcours contribuent à la progression globale.

* **Action sur la proposition de l'IA (Q89–Q91) :** Face à la prochaine action affichée, l'utilisateur peut à tout moment :
  1. La **modifier** directement (titre/description) ou créer sa propre action.
  2. Demander à l'IA de la **remplacer** par une autre proposition.
  3. Cliquer sur *« Décomposer davantage »* pour la diviser en actions plus petites.
  * *Mémorisation des refus (Q90) :* Lorsqu'une proposition d'action est refusée/remplacée, elle est conservée dans un historique intelligent (avec la raison éventuelle du refus) afin d'améliorer les futures suggestions de l'IA.

* **Capture et filtrage anti-dispersion des idées supplémentaires (Q94–Q99) :**
  * *Capture rapide en session (Q97) :* Pendant qu'il travaille, l'utilisateur peut noter rapidement une idée surgissante sans interrompre sa session.
  * *Analyse différée et non intrusive (Q98–Q99) :* L'IA analyse les idées en attente à un moment pertinent (sans couper le travail en cours) et les présente **une seule idée à la fois**, en attendant la décision de l'utilisateur avant de passer à la suivante.
  * *Tri par pertinence (Q94) :* Si l'idée est pertinente pour l'objectif du projet, l'IA propose de l'intégrer à une étape existante ou d'en faire une nouvelle étape. Si elle risque de créer de la dispersion, elle est mise de côté dans l'historique du projet sans encombrer le parcours actif.
  * *Réexamen ultérieur (Q95–Q96) :* L'IA peut proposer proactivement de réexaminer une idée mise de côté si le contexte évolue (ou l'utilisateur peut le demander). Toute réintégration nécessite obligatoirement l'accord explicite de l'utilisateur.

### 3.5 Exécution d'une action et espace de travail

* **Écran de session interactif :** Affiche l'action en cours, ses sous-étapes temporaires (check-list éphémère d'exécution), le minuteur, le bouton de capture rapide d'idée et l'accès à l'aide IA.

* **Durée et Minuteur :** L'IA estime une durée courte et réaliste adaptée à l'action et pré-règle le minuteur. L'utilisateur peut modifier cette durée avant de lancer la session.

* **Definition of Done (DoD) à 80 % :** Pour chaque action, l'IA définit un résultat attendu et quelques critères simples indiquant quand le travail est suffisant. L'utilisateur reste seul juge pour valider *« Fait à 80 % — C'est suffisant ! »*.

* **Fin de minuteur & Interruptions :**
  * *À la fin du temps :* L'IA croise les sous-étapes cochées et un bref bilan guidé pour recommander de **Terminer (80 %)**, **Continuer** ou **Reporter**.
  * *Interruption volontaire :* Choix entre *Pause* (reprise immédiate), *Reprendre plus tard* (sauvegarde de l'avancement) ou *Terminer la session*.
  * *Changement libre de projet :* L'utilisateur peut basculer vers un autre projet à tout moment ; l'avancement, les sous-étapes cochées et le temps passé sont sauvegardés automatiquement.

### 3.6 Évolution, reprise et achèvement des projets

* **Modification du parcours en cours de route :** L'utilisateur peut modifier manuellement les étapes, demander une révision à l'IA ou accepter des suggestions proactives de l'IA (validation en bloc, au détail ou après retouche). **Les étapes déjà terminées restent intactes par défaut** pour préserver l'historique.

* **Reprise après interruption prolongée :** Si un projet est délaissé, Focus80 accueille l'utilisateur en 3 temps : *Reconnexion* (rappel de l'objectif et du chemin parcouru), *Point de situation* (quelques questions courtes si le temps écoulé le justifie) et *Reprise progressive* (proposition d'une petite action facile).

* **Achèvement (Correction Q74) :** Lorsque la dernière étape est terminée, l'IA réalise un **bilan final** avec l'utilisateur pour vérifier si le résultat attendu est atteint et proposer d'éventuels ajustements. L'utilisateur confirme ensuite la réussite pour clôturer le projet.

* **Statuts en V1 vs Évolutions (Q80–Q82) :** En V1, un projet n'a que deux statuts (*Actif* ou *Terminé*). La mise en pause, la réévaluation d'abandon avec l'IA, la suppression/archivage de projets abandonnés et la réouverture sous forme de nouvelles phases chronologiques sont reportés après la V1.

---

## 4. Check-in énergie et adaptation

> **Arbitrage vital (Q100) :** Le check-in énergie et état mental est indispensable à l'usage quotidien et est **pleinement intégré dès la V1**.

### 4.1 Déclenchement adaptatif et non intrusif (Q101–Q104)

* **Déclenchement adaptatif :** Le check-in n'est pas un verrou bloquant systématique. Focus80 le propose au premier lancement de la journée, puis évalue de manière adaptative s'il est pertinent de proposer une actualisation selon l'heure, le temps écoulé et les changements d'activité.

* **Actualisation libre :** L'utilisateur peut mettre à jour son état à tout moment de la journée.

* **Gestion des ignorances :** Si l'utilisateur ignore ou annule une proposition in-app, Focus80 reporte discrètement toute nouvelle proposition pendant au moins 2 heures. Après ce délai, au plus une autre proposition peut être présentée, et uniquement lors d'un nouvel événement éligible au premier plan ou d'un changement de contexte pertinent — jamais à chaque écran ou action. L'accès manuel au check-in reste toujours disponible. Les rappels de check-in utilisent uniquement l'in-app en V1 ; aucune notification système de rappel de check-in n'est envoyée.

### 4.2 Double dimension évaluée

1. **Énergie physique :** Échelle simple de 1 à 5 (1 = Épuisé à 5 = Excellent).

2. **État mental :** Sélection multiple parmi des états prédéfinis (ex. : *Serein, Motivé, Stressé, Dispersé, Découragé*), permettant d'exprimer des états mixtes (ex. : *Motivé mais stressé*).

### 4.3 Influence sur les recommandations et droit au repos (Q105–Q108)

* **Arbitrage entre priorité et état réel (Q105–Q106) :** L'IA croise les priorités/échéances des projets avec l'énergie physique et l'état mental. En cas de conflit (ex. : projet urgent mais énergie très basse ou forte dispersion), l'IA arbitre selon les conséquences d'un report et les possibilités d'adaptation, formule une **recommandation argumentée**, et laisse l'utilisateur décider.

* **Adaptation sur 3 axes :** Quantité de travail, nature de l'action (simple/mécanique vs exigeante) et rythme/durée des sessions.

* **Recommandation de repos complet (Q107–Q108) :** Selon l'état de fatigue ou de saturation mentale, Focus80 peut recommander une action normale, une action très légère, ou **de ne pas travailler (repos complet)**.
  * Si l'utilisateur accepte le repos, la journée est considérée comme terminée (zéro culpabilisation), les actions non réalisées sont conservées intactes, et l'utilisateur reste libre de revenir travailler spontanément plus tard.

---

## 5. Intelligence artificielle

L'IA agit comme un **copilote bienveillant, structurant et non intrusif** :

* **Entretien et structuration :** Poser des questions ciblées **une par une** (souvent sous forme de QCM courts pour éviter la fatigue rédactionnelle) lors de la création de projet, des blocages en session, de l'analyse des idées en attente ou des bilans.

* **Génération progressive & DoD :** Construire des étapes pondérées, générer uniquement la prochaine action avec ses critères d'achèvement à 80 %, et redécouper une action à la demande (*« Décomposer davantage »*).

* **Filtrage anti-dispersion :** Analyser les idées capturées en cours de projet (en différé, une par une) pour les rattacher au parcours si pertinentes ou les archiver dans l'historique du projet sinon.

* **Recommandation dynamique de projet :** Croiser **Importance, Proximité de l'échéance, Temps écoulé depuis la dernière activité, Avancement** et **État énergétique du jour** pour suggérer le projet le plus pertinent (avec explication courte et apprentissage des refus).

* **Analyses périodiques bienveillantes (Q117) :** Identifier les tendances, les difficultés récurrentes et les facteurs facilitants ou bloquants pour aider l'utilisateur à mieux se connaître, sans jamais le juger ni le noter.

* **Modalités d'interaction (Q118) :** Communication **textuelle et vocale** dès la V1 — l'utilisateur peut saisir au clavier, dicter vocalement ses idées/réponses et écouter les réponses de l'IA.

* **Fournisseur IA et modèle V1 (#54) :** Groq est le fournisseur retenu avec le modèle Production **`openai/gpt-oss-20b`**, confirmé disponible sur le plan Free (avec vérification de l'accès effectif via `GET https://api.groq.com/openai/v1/models` au branchement). L'usage reste strictement limité au plan Free, sans passage automatique à une offre payante. Les requêtes d'inférence ne sont pas conservées par défaut ; Groq peut toutefois conserver des journaux jusqu'à 30 jours pour la fiabilité ou la lutte contre les abus, et le traitement/la conservation des données se fait aux États-Unis. Le propriétaire accepte ce traitement par défaut et souhaite activer Zero Data Retention (ZDR) si disponible sur son compte Free (l'état effectif de ZDR reste à vérifier en console sur le compte du propriétaire).

* **Quotas Free Tier et garde-fous applicatifs (`openai/gpt-oss-20b`) :**
  * *Quotas officiels Free Tier :* **30 RPM** (requêtes/min), **1 000 RPD** (requêtes/jour), **8 000 TPM** (tokens/min, entrée + sortie cumulées) et **200 000 TPD** (tokens/jour, entrée + sortie cumulées). Bien que la fenêtre de contexte technique du modèle soit de 131 072 tokens, le plafond de **8 000 TPM** constitue la contrainte réelle d'envoi.
  * *Garde-fous d'appels :* Garder les prompts compacts et ciblés (viser 1 000 à 2 500 tokens max d'entrée en n'envoyant que le projet actif, l'étape courante et l'historique utile), borner systématiquement `max_completion_tokens` (ex. 400 à 800 tokens selon le cas d'usage), éviter les appels parallèles ou en rafale (viser une marge de sécurité autour de 10–15 RPM et 5 000–6 000 TPM max), mettre en cache ce qui n'a pas changé pour préserver les 200 000 TPD, et gérer proprement les réponses `429 Too Many Requests` (`retry-after` / `x-ratelimit-*`) avec un backoff maîtrisé et un message clair sans boucle de retry agressive.

* **Secret du fournisseur IA :** Le secret requis est nommé `GROQ_API_KEY`. Le propriétaire le provisionne dans `.env.local` pour le développement local, puis sur le serveur qui gère le backend en production. Ne jamais demander ni enregistrer sa valeur dans le dépôt ou GitHub.

---

## 6. Interface et expérience utilisateur (UX)

### 6.1 Grands espaces, navigation et écrans principaux (Q111–Q113)

* **Navigation permanente (Q113) :** Une barre ou un menu de navigation permanent donne accès aux grandes rubriques de l'application à tout moment.

* **Écran principal adaptatif avec liberté totale (Q111–Q112) :** Après le check-in, Focus80 adapte automatiquement la vue d'accueil selon le contexte et l'état de l'utilisateur parmi trois modes :
  1. *Mode Action :* Une seule prochaine action clairement affichée pour démarrer sans friction.
  2. *Vue Quotidienne :* Vue d'ensemble avec projet recommandé argumenté, prochaine action et priorités.
  3. *Assistant IA :* Échange guidé pour orienter et débloquer l'utilisateur.
  * **Liberté de bascule :** L'utilisateur peut passer librement d'une vue à l'autre à tout moment d'un simple geste.

* **Autres écrans principaux :**
  * *Vue d'ensemble des Projets :* Liste des projets actifs et terminés par domaines de vie, avec progression globale.
  * *Vue Parcours Projet :* Feuille de route graphique complète des étapes (terminées, en cours, à venir), jalons, prochaine action unique et accès à l'historique du projet (actions réalisées, idées mises de côté).
  * *Espace de Travail (Session Focus) :* Action en cours, DoD à 80 %, sous-étapes temporaires, minuteur réglable, capture rapide d'idée et aide IA.
  * *Tableau de Bord Personnel :* Progression, actions réalisées, régularité et analyses périodiques de l'IA.

### 6.2 Notifications et personnalisation (Q114, Q119)

* **Notifications intelligentes et non insistantes (Q114) :** Pas de harcèlement ni de rappels rigides. L'IA choisit uniquement les moments contextuellement pertinents pour suggérer une action, un check-in ou une reprise.

* **Personnalisation progressive (Q119) :** Quelques réglages essentiels sont disponibles dès la V1 (domaines de vie, voix/texte, etc.). Au fil de l'usage, l'IA apprend les préférences de l'utilisateur et lui propose des ajustements soumis à son accord.

---

## 7. Suivi, progression et mémoire utilisateur

### 7.1 Suivi et tableau de bord (Q117)

* **Tableau de bord personnel (V1) :** Visualisation claire de la progression des projets, des actions réalisées (y compris à 80 %), de la régularité et de l'évolution dans le temps, dans une **logique bienveillante de compréhension de soi et non de performance**.

* **Analyses périodiques de l'IA (V1) :** Synthèses régulières mettant en lumière les schémas de fonctionnement de l'utilisateur (moments favorables, sources de blocage récurrentes) et proposant des pistes d'adaptation.

### 7.2 Données et mémoire durable maîtrisable (Q120)

* **Mémoire durable :** Focus80 conserve le contexte utile sur la durée (projets, parcours, historique des actions réalisées et refusées, idées archivées, journaux d'énergie/état mental, préférences apprises) afin d'affiner la pertinence de l'IA.

* **Contrôle total par l'utilisateur :** L'utilisateur dispose d'un accès transparent lui permettant de **consulter, corriger et supprimer** à tout moment les informations mémorisées par l'IA.

---

## 8. Périmètre fonctionnel : V1 vs Évolutions futures

Conformément à l'approche progressive validée (Q50, Q80–Q82, Q100, Q110, Q115–Q116, Q121), Focus80 V1 est une **application personnelle et autonome** centrée sur l'avancement des projets et la régulation par l'énergie.

### 8.1 Périmètre de la V1 (Produit minimum réellement utilisable)

* **Usage personnel et autonome (Q115, Q121) :** Utilisation individuelle, sans fonctionnalités collaboratives et sans dépendance à des intégrations externes (pas de connexion agenda requise en V1).

* **Onboarding accompagné par l'IA (Q122) :** Création immédiate du premier projet et découverte progressive des fonctions au moment opportun.

* **Check-in Énergie & État mental adaptatif (Q100–Q108) :** Énergie physique (1–5) + sélection multiple d'états mentaux, déclenchement adaptatif non insistant, arbitrage priorité/état et recommandation de repos complet.

* **Gestion multi-projets & Parcours visuel :** Création semi-guidée par IA (questions une par une), domaines de vie personnalisables, importance (Secondaire / Important / Prioritaire) et échéances facultatives (avec proposition de réajustement après repos), feuille de route graphique et progression pondérée invisible.

* **Moteur d'exécution « Focus80 » (Q87–Q99) :**
  * Génération progressive et affichage automatique d'une **seule prochaine action** à la fois (zéro action flottante hors étape).
  * Critères DoD à 80 % et validation définitive *« Fait à 80 % — C'est suffisant ! »*.
  * Modification manuelle, création d'action rattachée à une étape, remplacement (avec mémorisation des refus) et bouton *« Décomposer davantage »*.
  * Session interactive avec sous-étapes temporaires, minuteur réglable, gestion des interruptions et bascule libre entre projets.
  * Capture rapide d'idées en session, analyse différée une par une par l'IA (intégration au parcours ou archivage dans l'historique du projet) et réexamen sur validation.

* **Recommandation dynamique de projet & Écran adaptatif (Q111–Q113) :** Navigation permanente, accueil adaptatif avec bascule libre entre vues, recommandation argumentée et notifications contextuelles douces.

* **Interactions Texte & Voix (Q118) :** Saisie texte, dictée vocale et synthèse vocale des réponses de l'IA.

* **Suivi, Bilan de clôture & Mémoire maîtrisable (Q74, Q117, Q119–Q120) :** Tableau de bord personnel, analyses périodiques de l'IA, bilan final assisté avant clôture d'un projet (statuts *Actif* et *Terminé*), personnalisation progressive et mémoire consultable/modifiable/supprimable.

### 8.2 Fonctionnalités volontairement reportées (Évolutions futures)

* **Intégration de l'Agenda (Q13–Q16, Q121) :** Lecture des créneaux occupés, estimation automatique des disponibilités, inscription automatique ou validée des sessions de travail dans l'agenda externe et replanification dynamique en cas d'imprévu.

* **Espace Intendance & Combos Plaisir (Q38–Q43, Q116) :** Gestion séparée des tâches courantes et routines hors projets (courses, ménage, administratif) et bibliothèque personnelle d'associations tâche contraignante + activité agréable.

* **Cycles de vie avancés des projets (Q30–Q31, Q76–Q82) :** Mise en pause d'un projet, réévaluation d'abandon avec l'IA, suppression/archivage de projets abandonnés, et réouverture d'un projet terminé sous forme de nouvelles phases chronologiques.

* **Bilan quotidien du soir, Journal personnel & Coffre à victoires global (Q44–Q47) :** Bilan du soir dédié (mode express/approfondi) et récapitulatifs hebdomadaires/mensuels globaux.

* **Partage et collaboration (Q115) :** Partage de certains projets ou travail collaboratif à plusieurs participants.

---

## 9. Points restant à préciser avec l'agent PM

Conformément à la méthodologie définie (Q109–Q110), les choix techniques (stack, architecture logicielle, base de données, infrastructure, API) ainsi que le découpage en user stories, critères d'acceptation et plans de tests seront définis directement avec l'agent PM et l'agent développeur au démarrage du projet.

Sur le plan fonctionnel, voici les détails pratiques restant à préciser lors du grooming initial avec l'agent PM :

1. **Portée du seuil recommandé de projets actifs (#56) :** Le nombre retenu est de 5 projets actifs ; sa portée (globale ou autre) et sa formulation côté utilisateur restent à décider avant d'implémenter le signal. L'issue #56 reste ouverte ; ne pas déduire de la valeur seule le périmètre de comptage.

2. **Réglages essentiels de la V1 :** Lister précisément les quelques paramètres exposés dès la V1 dans l'écran de réglages (ex. : personnalisation des domaines de vie, activation/désactivation des notifications contextuelles, préférences vocales).

3. **Consultation de l'historique projet en V1 :** Définir l'ergonomie simple permettant de consulter au sein d'un projet les actions déjà terminées, les propositions d'actions refusées et les idées mises de côté (avant l'arrivée du Coffre à victoires global en V2).

4. **Vérification de l'option ZDR sur le compte Groq (#54) :** Le modèle `openai/gpt-oss-20b` est confirmé en Free Tier avec ses quotas (30 RPM, 1 000 RPD, 8 000 TPM, 200 000 TPD) et `GROQ_API_KEY` est provisionnée dans `.env.local` puis sur le serveur backend en production. Il reste uniquement à vérifier en console Groq si l'option ZDR (Zero Data Retention) est disponible et activée sur le compte Free du propriétaire.