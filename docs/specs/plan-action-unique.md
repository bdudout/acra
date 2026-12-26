# Un seul plan d'action — expression de besoin

Décisions de cadrage du 2026-12-26. Complète `docs/ARCHITECTURE.md` §6 (plan d'action unifié).

## 1. L'idée

ACRA couvre toute la gestion des risques : analyses, conformité, contrôles, audits, incidents, fournisseurs.
Chacun de ces sujets aboutit à la même chose : **quelque chose à faire, par quelqu'un, pour une date**.

Avec l'IA, on produit plus d'analyses et plus de contrôles, donc plus de constats. Sans précaution, chaque constat
ouvre son propre mini-plan. ACRA doit faire l'inverse : **plus de constats, mais un seul plan d'action**.

**Accroche** : « Risques, conformité, incidents. Un seul plan d'action. »

## 2. Pour qui

| Qui | Problème aujourd'hui | Ce qu'il doit obtenir |
|---|---|---|
| Risque, conformité, contrôle, audit | Ils créent une action par constat, sans voir qu'elle existe déjà ailleurs | Compléter l'action déjà ouverte, sans en créer une autre |
| Responsable d'actions | Il reçoit des demandes de plusieurs équipes, sur le même sujet, à des dates différentes | Une seule action, avec tout ce qu'on lui demande et pourquoi |
| Direction | Le nombre d'actions grossit sans dire ce qui avance | Une feuille de route macro, par trimestre |

## 3. Ce qu'ACRA fait, et ne fait pas

ACRA porte la **vision macro** : quoi, pourquoi, qui, quand, où on en est. Le détail des tâches reste dans l'outil de
projet, et le budget dans l'outil comptable. ACRA garde la référence de chacun et exporte la feuille de route.
Hors périmètre : tâches et sous-tâches, temps passé, synchronisation automatique avec un outil de projet.

## 4. État des lieux (avant ce lot)

- ✅ Une liste commune réunit toutes les origines (`/actions`), avec « Mes actions » et un récapitulatif par e-mail.
- ✅ Une action peut techniquement avoir plusieurs origines (`PlanActionLien`).
- ❌ Seul l'écran de conformité propose de rattacher une action existante. Les risques en créent toujours une nouvelle.
- ❌ Une action liée à un risque **et** à une exigence apparaît deux fois dans la liste.
- ❌ Un constat, une anomalie, un incident ou une mesure reste une ligne séparée, même couvert par une action.
- ❌ Un ajustement ne laisse pas de trace : ni demandeur, ni raison, ni signal au responsable.
- ❌ Pas de feuille de route sur l'ensemble des actions, pas d'export, pas de référence vers les outils de suivi.

## 5. Règles

**R1 — Compléter avant de créer.** À la création d'une action (risque, conformité, proposition d'un assistant IA),
ACRA montre les actions ouvertes proches. L'utilisateur peut compléter l'une d'elles ou créer quand même. ACRA propose,
il ne fusionne jamais seul.

**R2 — Ajustement.** Compléter une action y ajoute un ajustement : intitulé, raison, origine, demandeur, date souhaitée.
Le titre, le responsable et l'échéance de l'action ne changent pas tout seuls. Une action terminée que l'on complète
repasse « En cours ».

**R3 — Une action, une ligne.** Quel que soit le nombre d'origines, une action occupe une ligne et compte pour une. Le
filtre par origine la trouve par chacune de ses origines. Un constat, une anomalie, un incident ou une mesure rattaché à
une action n'a plus de ligne à lui : il devient une origine de l'action. L'objet source, son statut et sa vérification
ne changent pas.

**R4 — Le responsable sait.** Un ajustement est signalé « nouveau » dans « Mes actions » et dans le récapitulatif.
Option de l'organisation, éteinte par défaut : *le responsable doit accepter l'ajustement*. Allumée, l'ajustement est
« proposé » jusqu'à sa réponse ; un refus demande un motif. Sans responsable désigné, l'ajustement est retenu
directement.

**R5 — Macro et référencée.** Une action peut porter une référence interne, des identifiants externes (comptabilité,
budget, ticket) et un lien vers l'outil de projet.

**R6 — Feuille de route.** Vue par trimestre de toutes les actions visibles, avec les mêmes filtres que la liste. Export
Excel de la liste filtrée : actions, ajustements, références.

**R7 — Droits.** Rien ne s'élargit. Une origine que la personne ne peut pas lire n'est pas nommée ; si l'action qui
couvre un constat ne lui est pas visible, le constat garde sa ligne. Les actions d'analyses privées restent masquées,
y compris dans les suggestions.

## 6. Critères d'acceptation

1. Depuis un risque, taper « Déployer le MFA » alors que « Déploiement du MFA » est ouverte propose de la compléter.
2. Après complément depuis un risque puis une exigence, la liste montre **une** ligne, deux origines, deux ajustements.
3. Les compteurs ne comptent l'action qu'une fois.
4. Le responsable voit « 2 nouveaux ajustements » ; le signal disparaît une fois la fiche ouverte par lui.
5. Option allumée : l'ajustement attend la réponse du responsable ; un autre utilisateur sans droit ne peut pas répondre.
6. L'export Excel contient les lignes filtrées, et elles seules.
7. Un utilisateur sans accès à une analyse privée n'en voit ni l'action, ni le nom, ni la suggestion.

## 7. Contrat technique

### Données (migration additive)
- `PlanAction` : `referenceInterne String?`, `identifiantsExternes Json?`, `lienExterne String?`.
- `PlanActionAjustement` : `id`, `planActionId` (cascade), `intitule`, `motif?`, `lienType?`, `lienTargetId?`,
  `lienRef?`, `lienLabel?`, `echeanceSouhaitee?`, `statut` (`PROPOSE | RETENU | FAIT | REFUSE`), `demandeurId?`,
  `demandeurNom?`, `vuLe?`, `decideLe?`, `decideParId?`, `motifRefus?`, `createdAt`.
- `OrganizationConfig.ajustementsAccordPorteurActive Boolean @default(false)`, sur le modèle de
  `plansPrivesSecondeLigneActive`.

### Liens exacts vers l'objet couvert
`AUDIT` : `targetId` = constat. `INCIDENT` : `targetId` = incident. `CONTROLE` : `targetId` = contrôle, `ref` =
exécution en anomalie. `ANALYSE` : `targetId` = analyse, `ref` = mesure. Un lien sans `ref` (ancien) ne couvre aucune
ligne précise : la ligne source reste.

### API (`/api/organizations/[orgId]/plans-actions`)
- `GET /proches?titre=…` → `{ actions: [{ id, titre, porteur, echeance, statut, score }] }`, 5 au plus, non terminées.
- `GET /[id]` → `{ plan: { …champs, liens: [{ id, type, label, href }], ajustements: […] }, droits: { modifier, repondre } }`.
- `POST /[id]/ajustements` `{ intitule, motif?, echeanceSouhaitee?, lien? }` → 201 `{ ajustement }`. Ajoute aussi le lien
  s'il manque.
- `PATCH /[id]/ajustements/[ajId]` `{ statut, motifRefus? }` → `{ ajustement }`.
- `POST /[id]/vu` → `{ ok: true }`, sans effet si la personne n'est pas le responsable.
- `PATCH /[id]` accepte en plus `referenceInterne`, `identifiantsExternes`, `lienExterne` (https).
- `GET /api/actions` : chaque item gagne `origines: [{ origine, libelle, lien }]`, `planActionId: string | null`,
  `ajustements: { total, nouveaux, proposes }`. `origine` et `lien` restent ceux de l'origine principale.
- `GET /api/actions/export` : mêmes filtres que la liste → `.xlsx`.
- `POST /api/risk-items/[id]/actions` et `POST /api/analyses/[id]/risques/[riskId]/plans` acceptent `completer: <planActionId>`
  (l'intitulé et la description deviennent l'ajustement) : même droit que créer, plus lecture de l'action complétée.
- Acceptation d'une proposition IA `plan_action` : accepte `completer: <planActionId>`.

## 8. Feuille de route

Chaque étape a une condition de sortie. On ne passe à la publication que si toutes sont remplies.

| Étape | Contenu | Terminé quand |
|---|---|---|
| 1. Une action, une ligne | Données, ajustements, suggestions, droits, export, récapitulatif | Critères 2, 3, 6 et 7 vérifiés par des tests, sur base réelle pour les droits |
| 2. Les écrans | Compléter une action, fiche, feuille de route, rattachement d'un constat, option de l'administrateur | Critères 1, 4 et 5 rejoués dans le navigateur, avec un responsable et un gestionnaire |
| 3. Le message | Accueil, README, image de partage, en cinq langues | Chaque promesse de l'accueil correspond à une fonction livrée |
| 4. Les images | Nouvelles illustrations, captures à jour, vidéos | Images intégrées et relues en clair, en sombre et sur téléphone |
| 5. La recette | Suite complète, parcours par rôle, relecture des droits, mise à jour depuis la version en ligne | Aucun défaut bloquant ouvert |
| 6. La publication | Version 1.0.8, puis acra-cyber.com | Accord explicite, contrôle du serveur, vérification en ligne |

**Ordre à respecter** : l'accueil ne part pas en ligne avant les étapes 1 et 2, car il annonce ce qu'elles apportent.

**Ensuite, selon les retours** : regrouper des doublons déjà existants, mesurer combien d'actions ont été complétées
plutôt que créées, synchronisation avec un outil de projet.
