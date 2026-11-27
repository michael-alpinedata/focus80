# Backlog Focus80 V1

Stack retenue : application mobile Expo avec React Native et TypeScript, Supabase/PostgreSQL pour les données et l'authentification, et une version web via Expo. Les tâches sont formulées pour être confiées séparément ; leur numérotation suggère un ordre de réalisation, sans remplacer le contexte décrit dans chaque tâche.

## 1. Initialiser le projet Expo avec un test passant
Goal: Créer une application Expo TypeScript vide dont le test de démarrage passe.
Description: Initialiser le dépôt applicatif avec Expo, TypeScript et les scripts de développement et de test nécessaires. Garder l'écran initial minimal, ajouter un test de fumée pertinent et vérifier qu'il passe ; ne pas implémenter de fonctionnalité Focus80.

## 2. Configurer Supabase pour le développement
Goal: Permettre à l'application de se connecter à Supabase sans exposer de secrets.
Description: Ajouter la configuration du client Supabase et documenter les variables d'environnement nécessaires pour le développement local et le web. Vérifier que les clés privées ne sont jamais intégrées au client ni suivies par Git.

## 3. Ajouter l'authentification et l'isolation des données
Goal: Limiter les données Focus80 à l'utilisateur authentifié.
Description: Ajouter un parcours simple de connexion et de déconnexion avec Supabase Auth, puis appliquer des règles Row Level Security aux données utilisateur. Choisir une méthode d'authentification simple adaptée au mobile et vérifier qu'un compte ne peut ni lire ni modifier les données d'un autre.

## 4. Gérer les domaines de vie
Goal: Permettre de consulter et personnaliser les domaines associés aux projets.
Description: Fournir les domaines initiaux Professionnel, Personnel & Famille, Maison & Quotidien et Santé & Bien-être, ainsi que leur création, modification et désactivation par l'utilisateur. Conserver les associations existantes si un domaine est renommé ou désactivé.

## 5. Créer et gérer les projets
Goal: Permettre à l'utilisateur de créer, consulter et modifier ses projets Focus80.
Description: Ajouter les champs essentiels d'un projet : titre, description, type (à finalité ou continu), domaine, importance, échéance facultative et statut actif ou terminé. Enregistrer les projets dans Supabase et permettre leur modification sans perdre leur historique.

## 6. Construire le parcours d'un projet
Goal: Permettre de créer et organiser les étapes d'un projet.
Description: Ajouter les étapes rattachées à un projet, leur statut, leur ordre et leurs jalons facultatifs. Permettre à l'utilisateur de créer, modifier, réordonner et terminer une étape, sans créer d'actions indépendantes du parcours.

## 7. Calculer la progression pondérée
Goal: Afficher une progression globale cohérente à partir des étapes et actions terminées.
Description: Faire attribuer par l'IA un poids lié à la charge de travail représentée par chaque étape et action, puis calculer la progression du projet sans exposer les pondérations dans l'interface. Ajouter des tests couvrant notamment les parcours sans poids défini et les étapes terminées.

## 8. Créer un accès serveur sécurisé à l'IA
Goal: Centraliser les appels IA sans exposer de clé fournisseur dans l'application.
Description: Mettre en place une fonction serveur Supabase pour appeler un fournisseur de modèles choisi au démarrage de l'implémentation. Définir des entrées et sorties typées, traiter explicitement les erreurs et ne transmettre que les données nécessaires à chaque demande.

## 9. Guider la création d'un projet avec l'IA
Goal: Transformer la description libre d'un projet en informations structurées avec l'accord de l'utilisateur.
Description: Ajouter un échange qui identifie les informations manquantes et pose une question ciblée à la fois, éventuellement sous forme de choix courts, puis propose les champs du projet à confirmer ou modifier. Inclure une proposition d'importance justifiée et des échéances facultatives, sans créer le projet avant validation explicite.

## 10. Proposer et faire valider un parcours initial
Goal: Aider l'utilisateur à définir les étapes d'un projet sans imposer de plan.
Description: Demander à l'IA une proposition d'étapes et de jalons adaptée au projet, puis afficher les étapes pour acceptation globale, modification individuelle ou retouche de l'ensemble. L'utilisateur garde le dernier mot ; enregistrer le parcours après confirmation et permettre de continuer sans proposition IA.

## 11. Générer la prochaine action avec son DoD
Goal: Proposer une seule prochaine action liée à une étape active.
Description: Demander à l'IA une action concrète, une estimation courte et des critères de fin suffisants à 80 %, en tenant compte de l'avancement du projet. Refuser toute proposition sans étape de rattachement et ne pas générer les actions futures à l'avance.

## 12. Modifier ou créer une action manuellement
Goal: Laisser l'utilisateur adapter la prochaine action à sa situation.
Description: Permettre de modifier le titre et la description de l'action proposée, ou d'en créer une manuellement avec ses critères de fin. Exiger dans les deux cas son rattachement à une étape existante ou à une nouvelle étape confirmée par l'utilisateur.

## 13. Remplacer une action et mémoriser le refus
Goal: Remplacer une proposition d'action tout en conservant son historique.
Description: Ajouter une option pour demander une autre proposition et enregistrer l'action refusée, ainsi qu'une raison facultative, dans l'historique du projet. Utiliser cet historique comme contexte pour améliorer les suggestions ultérieures et vérifier qu'une proposition refusée ne redevient pas l'action active par erreur.

## 14. Décomposer une action
Goal: Permettre de demander à l'IA une action plus petite et plus facile à commencer.
Description: Ajouter une commande « Décomposer davantage » qui propose des actions rattachées à la même étape. Faire confirmer la proposition par l'utilisateur et ne laisser qu'une seule prochaine action active.

## 15. Démarrer une session de travail
Goal: Fournir un espace de travail concentré autour de l'action en cours.
Description: Afficher l'action, son DoD à 80 %, une liste temporaire de sous-étapes cochables et un minuteur réglable avant le démarrage. Garder les sous-étapes propres à la session plutôt que de les ajouter au parcours permanent.

## 16. Sauvegarder interruptions et changements de projet
Goal: Permettre de quitter une session et de la reprendre sans perdre son avancement.
Description: Proposer les choix Pause (reprise immédiate), Reprendre plus tard et Terminer la session, puis enregistrer automatiquement les sous-étapes cochées et le temps passé. Permettre de changer de projet pendant une session sans effacer l'avancement sauvegardé.

## 17. Valider une action à 80 %
Goal: Terminer définitivement une action lorsque l'utilisateur juge le résultat suffisant.
Description: Ajouter la validation « Fait à 80 % — C'est suffisant ! », enregistrer la date et mettre à jour l'avancement de l'étape et du projet. Après validation, présenter automatiquement la prochaine action disponible ou un état clair si l'étape est terminée.

## 18. Capturer rapidement une idée
Goal: Permettre de noter une idée sans interrompre une session de travail.
Description: Ajouter une capture courte accessible depuis l'espace de travail et enregistrer l'idée dans le contexte du projet actif. Ne pas déclencher d'analyse IA ni détourner l'utilisateur de sa session au moment de la capture.

## 19. Examiner les idées en attente
Goal: Trier les idées capturées une par une avec l'accord de l'utilisateur.
Description: À un moment pertinent, présenter une seule idée à la fois et demander à l'IA si elle semble liée au parcours ou devrait être mise de côté dans l'historique du projet. Proposer une étape existante ou nouvelle pour une idée retenue, et exiger une confirmation avant toute intégration.

## 20. Enregistrer le check-in énergie et état mental
Goal: Permettre à l'utilisateur de renseigner son état du jour sans bloquer l'application.
Description: Ajouter une note d'énergie physique de 1 à 5 et une sélection multiple parmi des états mentaux prédéfinis, par exemple serein, motivé, stressé, dispersé et découragé. Enregistrer chaque check-in avec sa date et permettre à l'utilisateur de mettre à jour son état à tout moment, puis de consulter ou corriger ses entrées.

## 21. Déclencher le check-in de façon adaptative
Goal: Proposer une actualisation pertinente sans répétitions insistantes.
Description: Proposer le check-in au premier lancement de la journée et selon le temps écoulé ou les changements d'activité. Si l'utilisateur l'ignore, reporter discrètement la proposition sans bloquer l'accès ni la répéter de façon insistante.

## 22. Recommander un projet de manière explicable
Goal: Aider l'utilisateur à choisir un projet en tenant compte de ses priorités et de son état.
Description: Classer les projets actifs selon l'importance, la proximité de l'échéance, le temps depuis la dernière activité, l'avancement et l'état énergétique et mental du jour. Afficher une justification courte, mémoriser les refus pour améliorer les recommandations futures, laisser choisir un autre projet et ne rien imposer.

## 23. Créer la navigation et les modes d'accueil
Goal: Permettre de naviguer dans l'application et de choisir facilement son mode d'accueil.
Description: Ajouter une navigation permanente vers les projets, le tableau de bord, les réglages et l'assistant. Après le check-in, sélectionner par défaut le mode Action, Vue quotidienne ou Assistant IA adapté au contexte, tout en laissant l'utilisateur basculer librement entre eux sur téléphone et navigateur.

## 24. Afficher les projets et leur feuille de route
Goal: Donner une vue d'ensemble des projets et du parcours de chacun.
Description: Présenter les projets actifs et terminés par domaine avec leur progression, puis une feuille de route graphique montrant les étapes terminées, en cours et à venir. Afficher une seule prochaine action et un historique projet simple distinguant actions terminées, propositions refusées et idées mises de côté.

## 25. Construire le tableau de bord personnel
Goal: Montrer l'évolution de l'utilisateur sans classement ni pression de performance.
Description: Afficher la progression des projets, les actions terminées y compris à 80 %, et la régularité au fil du temps. Ajouter une synthèse IA périodique des tendances et facteurs facilitants ou bloquants, formulée sans note ni jugement.

## 26. Donner le contrôle sur la mémoire utilisateur
Goal: Permettre de consulter, corriger et supprimer les informations mémorisées.
Description: Créer une vue regroupant les données conservées pour les projets, les refus, les idées mises de côté, les check-ins et les préférences. Permettre leur correction ou leur suppression et vérifier que la suppression s'applique aussi aux données persistées côté serveur.

## 27. Clôturer un projet avec un bilan final
Goal: Confirmer avec l'utilisateur qu'un projet est terminé avant de le clôturer.
Description: Lorsque la dernière étape est achevée, proposer un bilan final pour vérifier le résultat attendu et discuter d'éventuels ajustements. Passer le projet au statut terminé seulement après confirmation explicite de l'utilisateur.

## 28. Ajouter la dictée et la lecture vocale
Goal: Permettre d'interagir avec l'assistant par texte et par voix sur mobile et web.
Description: Ajouter la dictée des entrées utilisateur et la lecture vocale des réponses de l'assistant, en adaptant l'intégration aux capacités natives et navigateur. Afficher clairement les erreurs ou l'indisponibilité des fonctions vocales et conserver la saisie texte comme alternative.

## 29. Ajouter des notifications contextuelles non insistantes
Goal: Permettre de proposer une reprise ou un check-in au moment opportun.
Description: Ajouter des notifications configurables pour les suggestions de check-in ou de reprise, sans rappels rigides ni répétitions intrusives. Vérifier les comportements et permissions sur iOS, Android et web, et laisser l'utilisateur désactiver ces notifications.

## 30. Accompagner la première utilisation
Goal: Démarrer immédiatement le premier projet et présenter les fonctions progressivement.
Description: À la première ouverture, guider l'utilisateur vers la création de son premier projet avec l'IA sans imposer une longue configuration préalable. Présenter les fonctions essentielles au moment où elles deviennent utiles et ne jamais bloquer l'accès à l'application si l'utilisateur reporte une étape.

## 31. Gérer les cycles des projets continus
Goal: Suivre les projets d'amélioration continue sans leur imposer une date de fin.
Description: Permettre de structurer un projet continu avec des étapes à long terme et des cycles intermédiaires renouvelables. Conserver l'historique des cycles terminés tout en permettant de poursuivre le suivi du projet.

## 32. Faire valider les échéances proposées
Goal: Permettre à l'utilisateur de décider des dates proposées par l'IA.
Description: Pour un projet, proposer une échéance globale réaliste et des jalons par étape, tous facultatifs. Permettre d'accepter, modifier ou supprimer chaque date séparément avant de l'enregistrer.

## 33. Réajuster les dates après une journée de repos
Goal: Proposer un calendrier actualisé sans déplacer les échéances automatiquement.
Description: Après une journée de repos acceptée qui décale le travail, demander à l'IA de recalculer les échéances et jalons concernés. Présenter les changements à l'utilisateur, qui peut les accepter ou les refuser sans perdre les dates actuelles.

## 34. Réviser un parcours en cours de projet
Goal: Permettre de faire évoluer les étapes sans altérer l'historique accompli.
Description: Permettre de modifier les étapes manuellement, demander une révision à l'IA ou examiner ses suggestions proactives. Proposer une validation globale, étape par étape ou après retouche, et préserver les étapes terminées par défaut.

## 35. Accompagner la reprise après une longue interruption
Goal: Aider l'utilisateur à reprendre un projet délaissé sans jugement.
Description: Lorsqu'un projet est repris après une longue interruption, rappeler l'objectif et le chemin parcouru, puis poser quelques questions courtes si le contexte le justifie. Proposer ensuite une petite action de reprise adaptée et laisser l'utilisateur décider de continuer.

## 36. Guider la décision à la fin du minuteur
Goal: Aider l'utilisateur à décider quoi faire lorsque le temps de session est écoulé.
Description: À la fin du minuteur, croiser les sous-étapes cochées avec un bref bilan guidé et demander à l'IA de recommander Terminer à 80 %, Continuer ou Reporter. L'utilisateur décide toujours ; ne pas valider ni reporter une action automatiquement.

## 37. Aider à débloquer une session de travail
Goal: Donner accès à l'assistant IA depuis l'espace de travail lorsqu'un utilisateur bloque.
Description: Permettre de demander de l'aide sur l'action en cours sans quitter la session, avec des questions ciblées posées une par une. L'assistant peut clarifier ou proposer une adaptation, mais toute modification durable de l'action ou du parcours reste soumise à l'utilisateur.

## 38. Adapter la quantité et la nature du travail à l'énergie
Goal: Recommander un effort réaliste, y compris le repos complet, à partir du check-in.
Description: Croiser l'énergie et les états mentaux avec les projets, priorités et échéances pour recommander une quantité de travail, une action simple ou exigeante et une durée de session adaptées. Permettre de recommander une action normale, très légère ou le repos complet ; si le repos est accepté, considérer la journée terminée sans perdre les actions prévues et laisser l'utilisateur revenir spontanément.

## 39. Rééquilibrer doucement les projets et domaines de vie
Goal: Signaler les déséquilibres prolongés sans bloquer la création ou l'activité.
Description: Définir avec le responsable produit un seuil suggéré de projets actifs, puis signaler doucement son dépassement et les déséquilibres durables entre domaines de vie. Utiliser ces signaux pour rendre les recommandations plus sélectives et proposer un rééquilibrage, sans imposer de limite ni ajouter la mise en pause des projets.

## 40. Réexaminer les idées mises de côté
Goal: Permettre de reconsidérer une idée archivée lorsque le contexte évolue.
Description: Permettre à l'utilisateur de demander le réexamen d'une idée mise de côté et autoriser l'IA à le proposer si le contexte du projet change. Toute réintégration dans une étape existante ou nouvelle nécessite l'accord explicite de l'utilisateur.

## 41. Gérer les préférences et réglages essentiels
Goal: Laisser l'utilisateur maîtriser les réglages V1 et les préférences apprises.
Description: Fournir des réglages simples pour les domaines de vie, les notifications contextuelles et les préférences texte ou voix. Permettre à l'IA de proposer des ajustements de préférences appris au fil de l'usage, mais ne les appliquer qu'après accord de l'utilisateur.
