# Puits de données GRC « golden » et reporting sur trois axes — cadrage

> Statut : **cadrage validé dans ses grandes lignes** (décisions de Brice du
> 2026-11-14, §2). Aucune implémentation. Complète, sans les remplacer :
> `docs/specs/reporting-grc-besoins.md` (§6 : rapport, édition, cycle de validation),
> `docs/mcp-cadrage.md` (§6 : écritures validées), `docs/specs/import-universel-*.md`
> et `docs/specs/strategie-cyber-it-resilience.md`.

## 1. Vision

ACRA est une **interface de visualisation d'un puits de données cyber / IT /
résilience / métier**. Trois exigences structurent tout le reste :

1. **Entrée** — la donnée qui entre est *golden* : validée, et validée à quatre yeux
   quand elle est reportée à un régulateur ou qu'elle porte un risque majeur.
2. **Interfaces** — l'import et l'export passent par un **petit nombre de portes au
   format unique** (MCP, API, fichiers), pas par une jungle d'outils et de routes.
3. **Sortie** — la même donnée alimente **trois axes de reporting** :
   - **stratégique** : direction générale, directions métier, risk manager, RSSI, DPO ;
   - **opérationnel** : chaque personne chargée d'une action d'un plan d'action ;
   - **réglementaire** : régulateurs, clients, contreparties.

Contrainte transverse : **ne pas alourdir**. Chaque lot doit retirer ou unifier au
moins autant qu'il ajoute (routes, outils, écrans).

## 2. Décisions (2026-11-14)

| # | Sujet | Décision |
|---|---|---|
| D1 | Quatre yeux | Obligatoire pour : incident majeur (déclaration), registre d'informations TIC, fonctions critiques ou importantes, risques reportés au régulateur, **risques majeurs / critiques** (notamment en fin de validation d'une analyse). |
| D2 | Niveaux N1 / N2 / N3 | N1 et N2 sont traités **en autonomie** (pas de double validation) ; le **N3 remonte** en validation, en surveillance et dans le reporting de direction. « À terme par une IA » : voir §4.3. |
| D3 | Arrêtés | **À la demande + fréquence par défaut propre à chaque rapport** (RAD mensuel, DORA annuel sauf certains tests, etc.). |
| D4 | MCP | Un **tampon** accueille toute donnée arrivant par MCP et la garde **en attente de validation** (voir §5). |
| D5 | Vocabulaire | « RIL » abandonné (terme historique) : on dit **DPO** (en français : DPD / délégué à la protection des données). |
| D6 | Champs neutres | Commentaires et pièces jointes ne font pas redescendre une donnée validée en `BROUILLON` (§4.1). |
| D7 | Signalement et revue | Tout utilisateur peut **signaler** une donnée qu'il juge fausse ; un **contrôle régulier** demande de revérifier les données réputées de qualité variable (§4.4). Mécanisme à affiner. |
| D8 | Questionnaires clients | Format au choix de l'équipe, le plus scalable et pratique (§6.4). |
| D9 | Seuils N3 par défaut | Équivalent **majeur / critique** de chaque échelle, quel que soit le secteur (§4.3). |
| D10 | Configuration du quatre yeux | Section « Contrôle quatre yeux » de la configuration, **3 niveaux** : `ACTIF` (tout le périmètre D1), `LIMITE` (l'ADMIN coche les actions couvertes), `DESACTIVE`. **Désactivé par défaut.** |
| D11 | Risques d'analyse | Validés **au global** (l'analyse entière) par le **RM ou le RSSI**, pas risque par risque ; le propriétaire de l'analyse reste exclu. Option configurable « validation RM/RSSI systématique » contre la **sous-déclaration** des risques : chaque analyse passe par le RM ou le RSSI, quel que soit le niveau de ses risques. |
| D12 | Registre des risques | Quatre yeux calculé sur la cotation **résiduelle** ; la validation qualité d'un risque du registre revient **toujours** au RM ou au RSSI (choix de la direction des risques) ; écriture ouverte à tous sauf LECTEUR (à affiner). |
| D13 | Divers | Analyse gelée : la validation qualité reste possible ; criticité d'un constat d'audit de 1 à 4 (4 = la plus haute). |
| D14 | Options par typologie (2026-11-14) | **Chaque règle ci-dessous est une option** (modèle à 3 niveaux : défaut probable, réglage ADMIN de l'org, politique d'instance si pertinent), pour servir TPE, PME, ETI régulée, secteur public, groupe multi-org : |
| D14a | Champs neutres de l'incident | Défaut : qualification, changement de statut et clôture **neutres** ; gravité et classement « majeur » **non neutres** ; taxonomieCode non neutre (décision du 2026-11-14) : la catégorie forme un groupe à part (`CATEGORIE`), hors « qualification ». Liste des champs neutres réglable par l'ADMIN. |
| D14b | Arrêté réglementaire | Défaut : bloqué par une donnée en BROUILLON (au moins une validation), même quatre yeux désactivé ; option pour n'afficher qu'un avertissement (petites structures non régulées). |
| D14c | Dossier de comité | Ajouter conformité et incidents ; sections cochables par l'ADMIN. |
| D14d | Disponibilité des arrêtés | Arrêtés réglementaires disponibles dès que le module réglementaire concerné (ex. DORA) est actif, sans exiger le module Rapports GRC. |
| D14e | Journal des arrêtés bloqués | Une seule entrée au moment du blocage (pas une par jour). |
| D14f | Approbation d'une analyse | Option « bloquer l'approbation tant que la validation globale RM/RSSI n'est pas faite », **désactivée par défaut**. |
| D14g | Signalement inter-organisations | Laissé en l'état (le signaleur d'une autre org ne voit pas la demande) ; à revoir avec le multi-org. |
| D15 | Arbitrages du 2026-11-14 (questionnaire) | Toutes les valeurs ci-dessous sont des **défauts réglables par l'ADMIN** (D14) : |
| D15a | Revue périodique (G6) | **Désactivée par défaut**. Domaines du 1er lot : registre des risques (résiduelle), tiers et usages TIC, registre d'informations TIC, fonctions critiques ou importantes. Fréquences : risques et tiers 12 mois, registre TIC avant chaque arrêté annuel, fonctions critiques 12 mois. Sources à fiabilité variable : saisie libre, import de fichier, MCP accepté, déclaratif. Revue prioritaire dès **2 signalements en 12 mois** (seuil réglable). Plafond **10 données / personne / semaine** (réglable). Échéance dépassée : la donnée reste validée, marquée « revue en retard », relance. Relais si le propriétaire est parti : dernier valideur, puis ADMIN. |
| D15b | Sources de confiance | L'ADMIN peut déclarer qu'une **typologie de donnée arrivant par un canal** (MCP, API, import) est réputée fiable : elle sort de la revue périodique. |
| D15c | Objets sans propriétaire actif | Panneau ADMIN listant les données dont le propriétaire a quitté l'org, avec réattribution en masse. |
| D15d | Incidents non clos | Pas une revue de fiabilité : **alerte d'ancienneté** (défaut 12 mois, réglable) vers le responsable (« Mes actions ») et le pilotage. |
| D15e | Preuve attendue | Sur les actions des plans d'action (`PlanAction`) ; un type (document, capture, attestation, rapport, autre) + texte libre. Clôture sans preuve jointe : **avertissement** par défaut, option « bloquant » par org. |
| D15f | Questionnaires (G7) | Priorité : clients financiers soumis à DORA (tiers TIC) et due diligence grands comptes. Correspondance : identifiant de référentiel, sinon plein texte local (aucune IA externe). Validation avant envoi : **option par org**, défaut statut « validé » simple. Bibliothèque au niveau de l'org avec héritage du groupe. Gabarits publics : seulement à licence claire, sans complexité. |
| D15g | Suite | Ordre : G6 → G7 → convergence des imports → arrêtés restants (en premier : déclaration d'incident majeur DORA). Anciennes routes d'import gardées en alias une version. « Mes actions » multi-org après G6. |
| D15h | Dimanche et publication | jsdom majeur dans la PR Dependabot groupée si les tests passent. **Pas de publication** après la fusion : tests plus complets, README et démo d'abord. Tests planifiés quotidiens **laissés en pause**. Demande « 5 pistes » du 06/11 : lecture + proposition de tri. |

## 3. Existant utile (à réutiliser, pas à doubler)

- **Double validation** : `src/lib/double-validation.ts` + modèle `DemandeValidation`
  (types `ACCEPTATION_RISQUES_ANALYSE`, `ACCEPTATION_RISQUE_REGISTRE`,
  `SUPPRESSION_CONTRAT_TIC`), activée par `OrganizationConfig.doubleValidationActive`.
- **Propositions MCP ancrées** : modèle `McpProposal` (statut
  `EN_ATTENTE | ACCEPTEE | REJETEE`, ancre `targetType/targetId`, `payload`,
  `appliedId`), file `/mcp-propositions`.
- **Imports** : `AnalysisImport` (idempotence, `source = API_V2 | EXCEL_WEB | MCP`),
  aperçu `analysis-imports/preview`, profils d'import universel (lots I1–I7).
- **Instantanés** : `ConformiteSnapshot`, historique RAS / RAD mensuel
  (`src/lib/appetit-historique.ts`), éditions de rapport (concept posé dans
  `reporting-grc-besoins.md` §6.1, pas encore généralisé).
- **Plans d'action unifiés** : `PlanAction` + liens polymorphes, vue `/plans-actions`.

Constat (revue du 2026-11-13) : 14 routes d'import, 26 points d'export, 33 outils MCP
dont la grammaire n'est pas homogène, trois contrats publics (REST v1, REST v2, MCP)
décrits séparément.

## 4. Entrée : donnée « golden »

### 4.1 Statut qualité unique

Chaque objet reportable porte un **statut qualité** commun, lisible partout (liste,
fiche, export, MCP) :

| Statut | Sens | Qui le pose |
|---|---|---|
| `BROUILLON` | saisi ou importé, non relu | auteur, import, MCP accepté |
| `VALIDE` | relu par une personne habilitée | 1 valideur |
| `VALIDE_4_YEUX` | relu par deux personnes distinctes (D1) | 2 valideurs distincts, auteur exclu |

Règles :
- Un objet **modifié après validation** redescend en `BROUILLON` (sauf champs
  déclarés neutres : commentaires, pièces jointes).
- Les **éditions réglementaires** (§6.3) n'embarquent que des objets `VALIDE_4_YEUX`
  pour les catégories de D1 ; sinon l'édition est bloquée avec la liste des objets
  manquants (un clic vers chacun).
- Les éditions stratégiques et opérationnelles affichent la part de données non
  validées (« 12 % en brouillon ») sans bloquer.
- Implémentation : **généraliser** `DemandeValidation` (nouveaux types, valideur
  distinct de l'auteur, journal d'audit) plutôt qu'un nouveau mécanisme.

### 4.2 Périmètre du quatre yeux (D1)

| Objet | Déclencheur |
|---|---|
| Incident | qualifié **majeur** (DORA / NIS2) avant toute édition de déclaration |
| Registre d'informations TIC | toute édition destinée à l'autorité |
| Fonction critique ou importante | création, déqualification |
| Risque | niveau **majeur / critique**, ou marqué « reporté au régulateur » ; à la fin de la validation d'une analyse, les risques majeurs / critiques passent tous en quatre yeux |
| Acceptation de risque | existant (`ACCEPTATION_RISQUES_ANALYSE`, `ACCEPTATION_RISQUE_REGISTRE`) |

Configurable selon le modèle à 3 niveaux : défaut = périmètre ci-dessus quand
`doubleValidationActive` est vrai ; remplacé par D10 : niveaux ACTIF / LIMITE / DESACTIVE,
**désactivé par défaut** (décision du 2026-11-14) ; le SUPER_ADMIN peut forcer.

### 4.3 N1 / N2 autonomes, N3 remonte (D2)

- **N1** (opérationnel) et **N2** (contrôle permanent) : saisie, exécution et
  constats **sans double validation** ; le statut passe à `VALIDE` par le simple
  geste de clôture de leur propriétaire.
- **N3** (risques majeurs, écarts significatifs, constats d'audit, dépassements
  d'appétence) : **remontée** automatique dans trois circuits — validation (§4.1),
  surveillance (tableau de bord « à arbitrer ») et reporting de direction (§6.1).
- Règle de remontée = **règle déterministe configurable**, testée en fonction pure.
  Seuils par défaut (D9) : l'**équivalent majeur / critique** de chaque échelle —
  risque de niveau majeur ou critique, incident majeur, dépassement du seuil RAS
  (pas de la simple alerte), anomalie sur un contrôle clé, recommandation d'audit de
  priorité la plus haute. Comme les échelles sont propres à l'organisation, le seuil
  se lit sur l'échelle de l'org (les deux niveaux supérieurs), pas sur une valeur
  absolue ; l'ADMIN peut l'abaisser.
- « À terme par une IA » : la règle est conçue pour pouvoir être **assistée** plus
  tard (suggestion de classement N1/N2/N3), mais **aucune donnée n'est envoyée à
  une API d'IA externe** (décision immuable). Une assistance future passerait par le
  MCP côté client de l'utilisateur, avec le tampon de §5 et une validation humaine.

### 4.4 Signalement et revue périodique (D7 — à affiner)

**Signaler une donnée** : sur toute fiche, un bouton « Signaler une erreur » (motif
court obligatoire : inexacte, obsolète, doublon, autre). Effets :
- la donnée garde son statut mais porte un **drapeau « contestée »** visible dans les
  listes, les éditions et l'enveloppe MCP/API (`qualite.contestees`) ;
- le propriétaire de la donnée (à défaut, le valideur) reçoit une tâche dans
  « Mes actions » : corriger (→ `BROUILLON` puis revalidation) ou **rejeter le
  signalement** avec une justification ;
- une donnée contestée **bloque** une édition réglementaire comme une donnée non
  validée ; elle est seulement signalée dans les éditions stratégiques et
  opérationnelles.
- Pas de nouvelle table si possible : le signalement est un `Commentaire` typé ou une
  `DemandeValidation` de type `REVUE_DONNEE` (à trancher au lot G2).

**Revue périodique** : un job planifié (cron existant) crée des demandes de
revérification pour les données dont la **fiabilité est réputée variable** :
- par **source** : saisie libre, import fichier, MCP accepté, déclaratif métier
  (questionnaire), plutôt que constat de contrôle ou d'audit ;
- par **âge** : validée il y a plus de N mois (défaut par domaine : risques et tiers
  12 mois, registre TIC avant chaque arrêté annuel, fonctions critiques 12 mois) ;
- par **historique** : déjà signalée ou corrigée plusieurs fois.

Chaque critère alimente un indice de fiabilité simple (pur, testé), sans IA. Le job
regroupe les demandes par propriétaire (une tâche « Revoir 7 données » plutôt que 7
notifications) et respecte un plafond hebdomadaire par personne, pour ne pas
alourdir. Fréquences et critères suivent le modèle de configuration à 3 niveaux.

Questions à trancher avant le lot : périmètre exact des domaines couverts au premier
lot ; qui revoit quand le propriétaire a quitté l'organisation (défaut : le valideur,
puis l'ADMIN).

## 5. MCP : « proposer » et « zone d'attente » → un seul tampon (D4)

**Aujourd'hui, deux notions distinctes :**
- `propose_*` dépose **un objet unitaire** ancré à un objet existant
  (`McpProposal`), revu dans `/mcp-propositions` ;
- l'import (`analyse_import_preview`, `propose_analysis_import`) traite **un lot**
  (une analyse entière, un fichier) avec un aperçu, puis une création directe.

**Cible : un seul tampon MCP**, qui généralise `McpProposal` :

| Champ | Rôle |
|---|---|
| `nature` | `UNITAIRE` (un risque, une mesure, une action…) ou `LOT` (import d'analyse, d'incidents, de registre…) |
| `ancre` | obligatoire pour `UNITAIRE` (inchangé) ; pour `LOT`, l'organisation ou l'objet parent (ex. analyse cible) |
| `payload` | brouillon typé assaini ; pour un lot, le résultat de l'aperçu (lignes, rejets, correspondances) |
| `statut` | `EN_ATTENTE → ACCEPTEE (totale ou partielle) / REJETEE / EXPIREE` |
| `qualite` | statut posé à l'acceptation : `BROUILLON` par défaut ; jamais `VALIDE_4_YEUX` directement |
| `idempotence` | clé fournie par le client (reprise de `AnalysisImport`) |

Règles :
- **Rien de ce qui arrive par MCP n'est écrit directement** dans le puits : tout
  passe par le tampon, y compris les lots.
- L'acceptation réutilise les chemins existants (RBAC de l'ancre, audit, gel
  d'analyse) ; un lot peut être accepté ligne par ligne.
- Les données acceptées entrent en `BROUILLON` ; elles suivent ensuite le circuit
  normal (§4). Le MCP ne peut **jamais** produire de donnée « golden » seul.
- Expiration configurable (défaut 30 jours) avec relance (cron existant).
- L'écran `/mcp-propositions` devient « File d'entrée » : filtres nature / type /
  ancre / émetteur ; aucun nouvel écran.

## 6. Sortie : trois axes de reporting

### 6.1 Catalogue de rapports par axe

Le catalogue de `reporting-grc-besoins.md` §6.2 est **conservé** et rangé par axe ;
les exports existants y sont rattachés (un export = un rapport du catalogue ou un
extrait de données, jamais une route isolée).

| Axe | Destinataires | Rapports (exemples, existants en gras) |
|---|---|---|
| Stratégique | DG, directions métier, RM, RSSI, DPO | **Dossier de comité**, **feuille de route stratégique (S4)**, **RAS / RAD**, rapport « une page » direction, posture de risque, maturité, ROPA (DPO) |
| Opérationnel | chaque porteur d'action | « Mes actions » (§6.2), avancement d'un plan, anomalies de contrôle à traiter, recommandations d'audit à lever |
| Réglementaire | régulateurs, clients, contreparties | **Registre d'informations TIC (DORA)**, **déclarations d'incident (DORA / NIS2 / RGPD)**, **rapport annuel de contrôle interne**, **SoA ISO/IEC 27001:2022**, suivi régulateur, questionnaires clients |

### 6.2 Axe opérationnel : « Mes actions »

Une seule vue par personne, toutes origines confondues (analyse, conformité, contrôle,
audit, incident, stratégie) : échéance, retard, preuve attendue, lien vers l'objet
d'origine. Réutilise `PlanAction` et `gatherActionItems` ; envoi d'un récapitulatif
périodique (cron existant) avec lien authentifié, pas de pièce jointe.

Livré (G5, 2026-11-14) : bascule « Toutes / Mes actions » (`?mine=1`) sur la vue des
actions existante, bloc « Validations à faire ». « À moi » = porteur (texte libre) égal
au nom ou à l'e-mail de l'utilisateur (option D14 `mesActions.correspondance` :
NOM_OU_EMAIL par défaut, EMAIL_SEUL) ; la partie locale de l'e-mail ne compte que si
elle contient un séparateur (« rssi@ » ne capte pas « RSSI »). Périmètre :
**l'organisation courante** (comme la vue des actions). « Preuve attendue » non affichée :
aucun modèle d'action ne porte ce champ (migration à décider).

### 6.3 Arrêtés (D3)

- Une **édition** (`reporting-grc-besoins.md` §6.1) est un instantané figé, jamais
  recalculé après validation.
- Chaque rapport du catalogue a une **fréquence par défaut**, modifiable par l'ADMIN :

| Rapport | Fréquence par défaut |
|---|---|
| RAD / RAS (appétence) | mensuelle |
| Dossier de comité | trimestrielle |
| Registre d'informations TIC (DORA) | annuelle |
| Rapport annuel de contrôle interne | annuelle |
| Tests de résilience (DORA) | selon le programme de tests (certains tests hors cycle annuel) |
| Déclaration d'incident | à l'événement |
| « Mes actions » | hebdomadaire |

- Un arrêté **à la demande** reste toujours possible ; une édition planifiée est
  générée en brouillon et **jamais diffusée sans validation humaine** (inchangé).
- Les intitulés et sections d'un rapport réglementaire sont repris des textes
  officiels (EUR-Lex pour DORA — Règlement (UE) 2022/2554 et ses normes techniques ;
  version citée), jamais traduits par nous.

### 6.4 Questionnaires clients et contreparties (D8)

Choix retenu, le plus scalable : **ne pas coder un format par questionnaire**, mais
une **bibliothèque de réponses** réutilisable alimentée par les données du puits.

1. **Bibliothèque de réponses** : réponses types (texte + preuves) rattachées aux
   exigences des référentiels déjà livrés (ISO/IEC 27001:2022, DORA, NIS2…), aux
   contrôles et à la SoA ; chaque réponse a un statut qualité et une date de revue
   (revue périodique §4.4). Elle réutilise `QuestionnaireModele` /
   `QuestionnaireReponse` (spec `questionnaires-controle.md`) en sens inverse :
   c'est l'organisation qui répond.
2. **Entrée** : le questionnaire du client est importé **dans son propre fichier**
   (xlsx/csv) via un **profil de l'import universel** (colonne question, colonne
   réponse, colonne commentaire) ; un profil est enregistré par client et réutilisé
   l'année suivante.
3. **Pré-remplissage** : correspondance question → réponse de la bibliothèque, par
   identifiant de référentiel quand le questionnaire en cite un, sinon par
   **recherche plein texte locale** (sans IA externe) ; les questions sans
   correspondance sont listées pour réponse manuelle, qui enrichit la bibliothèque.
4. **Sortie** : le fichier du client est rendu **dans son format d'origine**, colonnes
   réponse remplies ; une édition figée (§6.3) garde la trace de ce qui a été envoyé
   et à qui. Les réponses envoyées à l'extérieur exigent le statut `VALIDE`.
5. Des **gabarits publics** (par ex. CAIQ de la Cloud Security Alliance) peuvent être
   livrés comme profils d'import pré-réglés, sous réserve de leur licence ; aucun
   questionnaire sous licence payante n'est embarqué.

## 7. Interfaces : une grammaire unique

### 7.1 Verbes MCP

| Verbe | Effet | Exemples cibles |
|---|---|---|
| `list_<domaine>` | liste paginée, filtres communs | `list_risques`, `list_incidents` |
| `get_<objet>` | un objet complet | `get_analyse`, `get_strategie` |
| `import_preview` | aperçu d'un lot sans écriture | profils d'import universel |
| `import_submit` | dépose le lot dans le **tampon** (§5) | idem |
| `propose_<objet>` | dépose un objet unitaire dans le **tampon** | `propose_risque`, `propose_action` |
| `export_report` | produit une édition d'un rapport du catalogue | code du rapport + période + format |
| `recommend_<sujet>` | suggestion sans écriture | inchangé |

Les 33 outils actuels sont **mappés** sur cette grammaire ; les anciens noms restent
des **alias pendant une version**, signalés comme dépréciés, puis supprimés.

### 7.2 Enveloppe commune (MCP, API v1/v2, exports JSON)

```json
{
  "data": [ ... ],
  "page": 1, "taille": 50, "total": 312,
  "asOf": "2026-11-14T08:00:00Z",
  "qualite": { "brouillon": 12, "valide": 280, "valide4yeux": 20 },
  "source": { "organisation": "…", "edition": "…|null" }
}
```

### 7.3 Un registre, trois contrats

Un **registre unique des domaines** (nom, schéma, filtres, droits, statut qualité)
génère les outils MCP, la description OpenAPI de l'API publique et les colonnes des
exports tabulaires. Les routes d'import convergent vers le moteur de profils de
l'import universel (une porte par format, pas par objet).

#### Plan de convergence des imports (rédigé 2026-11-14, non implémenté)

Repérage du code : le chiffre « 14 » du cadrage comptait aussi les imports MCP,
`pssi-import.server` et `historic-import` ; il reste **9 routes d'import dédiées**
hors import universel (`analysis-imports/*`, `v2/analysis-imports/*`). Aucune n'a
aujourd'hui de profil équivalent, et toutes écrivent directement (aucune ne passe par
le tampon `McpProposal`).

**Prérequis P0 (avant toute bascule)** — le moteur de profils (`import-profile.ts`,
`import-v2-profil.ts`, `analysis-import.ts`) est limité aux analyses EBIOS : un profil
déclare des feuilles dont le `role` est un `HistoricSheetType` fermé. Ajouter au profil
un champ `objet` (ANALYSE | REGISTRE_RISQUES | INCIDENTS | ENTITES | PROCESSUS |
CONTRATS_TIC | USAGES_TIC) et un **exécuteur par objet** qui réutilise la fonction
métier existante de la route (pas de réécriture de la logique). Option de dépôt dans le
tampon (`import_submit`, G4a) en plus de l'écriture directe après aperçu.

| # | Route actuelle (`src/app/api/`) | Objet | Profil cible | Taille | Point d'attention |
|---|---|---|---|---|---|
| 1 | `import` | analyse EBIOS (JSON/CSV) | `builtin-dossier-securite-ebios` (existant) | M | retirer la route et ses appelants ; statut EN_COURS, `checkAnalyseCreation` |
| 2 | `processus/import` | processus | `processus` (à créer) | S | dédoublonnage confirmé ligne à ligne ; module registre des risques |
| 3 | `tier-registry/usages/import` | qualification des usages TIC | `usages-tic` (à créer) | S | mise à jour seule : ne crée ni tiers, ni offre, ni usage |
| 4 | `incidents/import` | incidents (CSV) | `incidents` (à créer) | M | module incidents, rôle 2ᵉ ligne, rattachement d'entité ; réutiliser `preparerImportIncidents` |
| 5 | `reglementaire/registre-tic/import` | contrats TIC | `contrats-tic` (à créer) | M | lien au tiers sur LEI identique seulement, sur demande ; module réglementaire |
| 6 | `referentiel-entites/import` | entités (+ connecteur REST/LDAP) | `entites` (à créer) | M | l'annuaire fait foi (champs verrouillés) ; le connecteur reste à part, seul le fichier converge |
| 7 | `v1/import` | registre des risques + contrôles (API publique) | `registre-risques` + `controles` (à créer) | L | contrat public à conserver (alias une version) ; org de la clé API ; idempotence ; demande d'acceptation |
| 8 | `analyses/[id]/import-cyber` | reprise interne analyse cyber → Projet 360 | **hors convergence** (copie interne, pas un fichier) | — | garde `guardDirectRisk` |
| 9 | `organizations/[orgId]/conformite/import` | reprise interne de conformité | **hors convergence** (copie interne) | — | conformité au niveau organisation, référentiel CUSTOM refusé |

Ordre proposé : P0, puis 2 et 3 (petits, valident l'exécuteur par objet), 4, 5, 6,
1, 7 en dernier (contrat public). Chaque bascule : la route existante devient un alias
qui appelle le profil (réponse inchangée) pendant une version, tests de non-régression
de la route + IDOR, puis retrait.

## 8. Lots (ordre validé le 2026-11-14)

| Lot | Contenu | Retire / unifie |
|---|---|---|
| G1 | Ce cadrage | — |
| G2 | Statut qualité + quatre yeux D1 (généralisation de `DemandeValidation`), règle N3, signalement de donnée | aucune nouvelle file : réutilise les demandes de validation |
| G3 | Éditions arrêtées + catalogue de rapports par axe, fréquences par défaut — **livré en partie (2026-11-14)** : catalogue `rapport-catalogue.ts`, arrêtés R-RAD / R-TIC / R-COM, section Catalogue de /rapports ; reste les arrêtés des autres rapports | rattache les 26 exports au catalogue |
| G4 | Grammaire MCP + tampon unique + convergence des imports — **livré en partie (2026-11-14)** : tampon (G4a), File d'entrée (G4b), grammaire + enveloppe + registre + export_report (G4c), enveloppe opt-in API v1 + OpenAPI généré (G4e) ; reste la convergence des imports (plan §7.3) | 33 outils → ~12 verbes ; 14 routes d'import → moteur de profils |
| G5 | « Mes actions » + récapitulatif périodique — **livré (2026-11-14)** : bascule ?mine=1 + validations à faire (G5a), récapitulatif e-mail (G5b) | remplace les listes d'actions dispersées |
| G6 | Revue périodique des données à fiabilité variable (§4.4) | tâches regroupées par personne dans « Mes actions » |
| G7 | Questionnaires clients : bibliothèque de réponses + profils d'import (§6.4) | réutilise questionnaires et import universel |

Chaque lot : TDD, i18n ×5, RBAC, isolation multi-organisation, tests IDOR sur toute
nouvelle route, modèle de configuration à 3 niveaux.

## 9. Points ouverts

- Signalement et revue périodique (§4.4) : support technique (commentaire typé ou
  demande de validation), domaines du premier lot, relais quand le propriétaire est
  parti — à réfléchir avant G6.
- Questionnaires (§6.4) : vérifier la licence des gabarits publics avant de les livrer.
