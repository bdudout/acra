# Préparation NIS 2 — cadrage (2026-12-27)

**But.** Une organisation sait en deux minutes si NIS 2 la concerne, où elle en est et quoi faire ensuite. Un seul écran, qui
s'appuie sur l'existant. Rien d'obligatoire : une organisation non concernée ne voit rien de plus.

**Sources.** Directive (UE) 2022/2555 ; loi n° 2026-1234 du 23/12/2026 (art. 9 à 19 et 40) ; ANSSI, ReCyF v2.5 du 17/03/2026
(version de travail). Décrets d'application attendus : l'écran le dit et n'invente ni délai d'enregistrement, ni formulaire.

## Règles
- **R1 Statut par organisation** (une entité juridique = une réponse, jamais héritée) : à déterminer, non concernée,
  importante, essentielle. Aide de 4 questions au plus (type d'entité, secteur, effectif, chiffre d'affaires et bilan) →
  suggestion motivée avec l'article ; l'utilisateur confirme ou choisit autre chose. ACRA ne décide jamais seule.
- **R2 Parcours en 6 étapes**, chacune avec un état (à faire, en cours, fait) et UN lien vers l'écran existant :
  1. Statut confirmé. 2. Enregistrement auprès de l'ANSSI (date de pré-enregistrement, contact). 3. Direction : date
  d'approbation des mesures, date de la dernière formation. 4. Mesures de sécurité : évaluation ReCyF. 5. Incidents : module
  actif, contact ANSSI connu, dernier exercice. 6. Plan d'action : écarts ReCyF non couverts par une action.
  États calculés depuis les données existantes ; seuls les dates et contacts des étapes 2, 3 et 5 se saisissent ici.
- **R3 Proportionnalité.** Entité importante : objectifs 1 à 15 comptés ; 16 à 20 affichés « facultatifs pour vous », hors
  du taux de cet écran. Entité essentielle : 1 à 20. L'évaluation enregistrée n'est jamais modifiée par le statut.
- **R4 Un autre référentiel suffit.** L'organisation qui suit déjà ISO/IEC 27001 n'est pas forcée de tout refaire : l'étape 4
  accepte de désigner le référentiel suivi ; le lien avec les mesures NIS 2 reste indicatif.
- **R5 DORA.** Entité financière : bandeau « DORA s'applique d'abord », étapes 3 à 5 renvoyées vers DORA.
- **R6 Droits.** Lecture : mêmes rôles que l'écran Conformité. Modification : `peutGererConformite` (rôle effectif dans
  l'organisation). Toute modification est tracée dans l'audit. Isolation stricte entre organisations.
- **R7 Option.** Modèle à 3 niveaux : `nis2Active` (défaut : oui) réglable par l'ADMIN, imposable par l'instance. Le lien
  n'apparaît dans le menu et sur Conformité que si l'organisation a un statut NIS 2, un secteur visé ou une évaluation ReCyF.
- **R8 Groupe.** Un gestionnaire voit la liste des organisations de son périmètre : statut, avancement, prochaine étape.
- **R9 Données minimales.** Pas d'adresses IP ni de secrets : seulement dates, nom et adresse e-mail professionnelle du contact.

## Précisions après audit (2026-12-27)
- **Sans statut, mais avec des obligations** : bureau d'enregistrement ou agent (art. 14, 20 à 24 → statut et enregistrement) ;
  défense, sécurité, répression pénale, diplomatie, juridictions (art. 16, 18, 19 → pas d'enregistrement).
- **ReCyF obligatoire** (art. 18, al. 3) : administration essentielle ou importante. Un autre référentiel laisse l'étape 4 « en cours ».
- **Règlement d'exécution (UE) 2024/2690** : remplace, pour les services qu'il cite, les objectifs du décret et le ReCyF
  (art. 15, al. 2 : dérogation aux al. 6 et 7 de l'art. 16), pas tout l'art. 16.
- **Écart couvert** : action ouverte, dérogation active ou risque accepté. En suivi par entité, dans la même entité seulement.
- **« Non concernée »** : rien dans le menu ; lien « Revoir le statut NIS 2 » sur Conformité pour les gestionnaires.
- **Groupe** : 50 organisations par page ; seuls nom, statut, avancement et prochaine étape sont transmis.

## Hors périmètre
Télédéclaration, enregistrement en ligne, détail des 152 moyens de conformité (accord de l'ANSSI requis), autres pays.

## Critères d'acceptation
Un non-spécialiste confirme son statut en moins de 2 minutes ; chaque étape dit quoi faire ensuite ; aucune saisie en double ;
le lecteur ne modifie rien ; une organisation non concernée n'a aucun écran supplémentaire ; mobile, sombre, 5 langues.
