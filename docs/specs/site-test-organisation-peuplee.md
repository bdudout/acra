# Site de test public : organisation de test peuplée et fonctionnalités ouvertes

> Spec du 2026-12-18 (demande du 2026-12-17, site de test acra-cyber.com). Statut : **à valider** (§ 11).
>
> ⚠️ **Base de lecture.** Le répertoire de travail local est en retard de 20 commits sur
> `origin/claude/dazzling-edison-qzmwlg`. La purge des organisations de démo a changé dans ces
> commits (`021f97a4`, `47cb4091` : purge par sous-arbre, tiers, garde de schéma). Les références à
> la purge ci-dessous citent la version **distante** ; le reste a été vérifié dans le répertoire local.

---

## 1. Objectif et non-objectifs

**Objectif.** Un testeur qui s'inscrit sur le site public choisit le **nom**, le **secteur** et le
**grand type d'architecture** de son organisation de test. Il arrive ensuite dans une organisation
**déjà remplie de données fictives cohérentes** : analyse, risques, mesures, contrôles, tiers et
contrats TIC, incidents, registres, plans d'action. Il voit tout de suite à quoi ressemble l'outil
dans son contexte, avec beaucoup plus de modules ouverts qu'aujourd'hui.

**Non-objectifs.**
- Pas de nouveau contenu métier : le générateur **assemble** les catalogues existants (packs
  sectoriels, exemples d'ateliers, patterns, incidents types, RoPA). Il n'écrit aucun texte en dur.
- Pas de génération en production : l'organisation peuplée n'existe que sur une instance de démo
  prouvée (`isDemoInstance()`).
- Pas d'envoi sortant réel, pas de MCP, pas d'API publique, pas de SSO pour les testeurs.
- Pas de traduction « maison » de contenu réglementaire : seuls les catalogues déjà alignés
  (EUR-Lex / ISO) sont repris, avec leur version citée.
- Pas de refonte du formulaire d'inscription au-delà de 2 champs.

---

## 2. Parcours utilisateur de bout en bout

| Étape | Écran | Champs | Clics |
|---|---|---|---|
| 1 | `/auth/register` | nom, **nom de l'organisation** (existe déjà), e-mail, mot de passe, confirmation, **secteur** (liste), **type d'architecture** (6 cartes, la 1ʳᵉ présélectionnée), case « remplir avec des données d'exemple » (cochée) | 1 (Créer) |
| 2 | Vérification d'e-mail (OTP existant) | code | 1 |
| 3 | Connexion | e-mail, mot de passe | 1 |
| 4 | Premier accès : écran d'attente « Préparation de votre espace… » (2 à 5 s), lancé automatiquement | 0 | 0 |
| 5 | Tableau de bord de l'organisation, bandeau « Données fictives » et visite guidée en 4 points (analyse, registre, tiers, plan d'action) | 0 | 0 à 4 |

Total : **8 champs** (5 aujourd'hui + secteur + architecture + case), **3 clics** jusqu'au tableau
de bord, comme aujourd'hui. L'aide des cartes d'architecture reprend `patternHelp()` (`src/lib/patterns-archi.ts`).

**Variante « organisation vide » (conservée).** Case décochée → comportement actuel : organisation
vide, le bouton « Charger un exemple » de `/analyses` (`AnalysesClient.tsx` → `/api/demo/load-example`)
reste disponible. Le secteur choisi est quand même enregistré (`Organization.secteursActivite`) pour
que les catalogues de suggestions soient prêts. Le testeur peut peupler plus tard depuis la même
page (bouton « Remplir avec des données d'exemple », une seule fois par organisation).

**Pourquoi générer au premier accès et pas à l'inscription.** L'organisation est créée **avant** la
vérification d'e-mail (`src/app/api/auth/register/route.ts`, l. 106-108). Générer 300 lignes pour un
compte non vérifié offrirait un levier d'abus. Le choix est donc **mémorisé** à l'inscription et
exécuté au premier accès authentifié et vérifié.

---

## 3. Mécanisme existant à réutiliser

| Besoin | Existant (vérifié) | Usage dans cette spec |
|---|---|---|
| Garde d'instance | `isDemoInstance()` (`src/lib/demo-server.ts`) | seul prédicat des nouvelles routes |
| Inscription | `resolveSignupDecision` (`src/lib/demo.ts`), `POST /api/auth/register` (zod, rate limit 5/h/IP l. 25, plafond `demoOrgCapReached`) | + 3 champs zod facultatifs |
| Création d'org | `createDemoOrgForUser` (`demo-server.ts`) : ADMIN `SUBTREE`, n'active que `derogationsActive` | applique le profil de modules démo (§ 6) |
| Exemple d'analyse | `createExampleAnalyse` (`src/lib/demo-example.ts`) : transaction, verrou `FOR UPDATE`, idempotence par nom, plafond `maxAnalysesPerOrg` | **modèle** à généraliser ; contenu en dur en français (CHU), donc non réutilisable tel quel pour 5 langues |
| Réglages démo | `DemoConfig` / `resolveDemoConfig` (`demo.ts`), `Configuration.demoConfig`, `/admin/demo` | + réglages de génération (§ 4.5) |
| Secteurs | `SECTOR_CODES` (20 codes, `src/lib/sector-suggestions.ts`), `sector-selection.ts` (`MAX_SECTORS = 3`) | liste du formulaire |
| Contenu par secteur | `listSectorSuggestions(secteur, locale, patterns)` : socle transversal (75 éléments) + pack sectoriel de 48 à 84 éléments (processus, risques, contrôles, KRI, missions d'audit, tests de résilience), ×5 langues | registre, contrôles, KRI, audits, processus |
| Import du catalogue | `POST /api/catalogue-suggestions` (création `processus`, `controle`, `auditMission`, `testResilience`, `kri`, `riskItem` avec `catalogueKey`) | extraire la logique de création en fonction serveur réutilisable |
| Exemples d'ateliers 1-5 | `sectorExemplesFor(secteur, catégorie, locale, sousSecteur, patterns)` (`exemples-sectoriels.ts`, 18 familles) + `exemples-sectoriels-ext.ts` | contenu de l'analyse générée |
| Architecture | `ARCHI_PATTERNS` (25 patterns, 5 familles, `patterns-archi.ts`), `PATTERN_ITEMS` (301 exemples ×5, `exemples-patterns.ts`), `patternExemplesFor`, `normalizePatterns`, `Analyse.patternsArchi` | les « types d'architecture » sont des **ensembles de patterns** |
| Gabarits sectoriels | `GABARITS` / `planGabarit` (`src/lib/gabarits.ts`, 8 gabarits : modules, régimes de notification, vocabulaire) | réglage des modules et régimes selon le secteur |
| Incidents | `INCIDENT_TYPES` (99), `incidentTemplate(key, locale)` (`incident-types-catalogue.ts`) | incidents fictifs |
| RoPA | `ROPA_TEMPLATES` (12) + `ROPA_SECTOR_TEMPLATES` (8, `ropa-catalogue.ts`) | traitements fictifs |
| Purge | `purgeExpiredDemoOrgs`, `purgeOrgSubtree`, `selectPurgeUnits`, `DEMO_PURGE_FK_GEREES` (version distante) | aucune nouvelle table : la garde de schéma suffit |
| Seed réaliste | `prisma/seed-demo-realistic.ts` (3 organisations, ENISA 2025) | source d'inspiration pour les incidents ; **non réutilisé** (crée des comptes, mot de passe en dur) |

---

## 4. Modèle de données et générateur

### 4.1 Données ajoutées (une migration, colonnes sans accent)

```prisma
model Organization {
  // …
  donneesFictives Boolean @default(false) // organisation peuplée par le générateur de démo
  exempleProfil   Json?                   // { secteur, archi, locale, version, statut: EN_ATTENTE|GENERE|ECHEC, generatedAt }
}
```

Marquage au niveau de l'**organisation** et non de chaque ligne : toute donnée d'une organisation de
test est fictive, y compris ce que le testeur ajoute. Aucune nouvelle table, donc aucune nouvelle clé
étrangère à traiter dans la purge.

### 4.2 Catalogue des types d'architecture : `src/lib/demo-archi-profils.ts` (pur)

Constante `ARCHI_PROFILS` : identifiant → liste de codes de `ARCHI_PATTERNS` (≤ `PATTERNS_ARCHI_MAX`
par défaut : `PATTERNS_MAX_DEFAULT = 12`). Libellés et aides ×5 dans les fichiers i18n (contenu technique, non réglementaire).
Voir § 5.

### 4.3 Générateur pur : `src/lib/demo-org-generator.ts`

```ts
export function planDemoOrg(input: {
  secteur: SectorCode; archi: ArchiProfilId; locale: CatalogueLocale; nomOrg: string; now: Date
}): DemoOrgPlan
```

- **Aucun accès DB, aucun aléa** : même entrée, même plan (tri stable, sélection par index).
  Les dates sont relatives à `now` (incidents de J-200 à J-10, échéances de J+30 à J+180).
- Les références internes du plan sont des **clés locales** (`ref: 'risk:3'`). Le serveur les
  convertit en identifiants neufs (`cuid` Prisma, `randomBytes` pour les références JSON d'atelier,
  comme `demo-example.ts`).
- Sources : `listSectorSuggestions(secteur, locale, patterns)`, `sectorExemplesFor(…)`,
  `patternExemplesFor(patterns, catégorie, locale)`, `incidentTemplate`, `ROPA_TEMPLATES`,
  `planGabarit`. **Aucune chaîne en dur** hors noms de tiers génériques (§ 4.4).
- Contrôles de cohérence intégrés (et testés) : chaque lien pointe vers un élément du plan ; chaque
  plafond de § 4.6 est respecté ; aucun texte ne contient un nom de la liste interdite (§ 7).

### 4.4 Ce que le plan contient (par organisation)

| Objet | Source | Volume max |
|---|---|---|
| Réglages d'org (modules, régimes, secteur) | profil démo (§ 6) + `GABARITS` | 1 |
| Entités (direction, site) | 3 entités génériques traduites (« Direction des opérations », « Site principal »…) | 3 |
| Analyse EBIOS RM, 5 ateliers, `patternsArchi` = profil | `sectorExemplesFor` + `patternExemplesFor` (3 à 5 éléments par catégorie) | 1 |
| Processus | catalogue `PROCESS` | 10 |
| Risques du registre (`RiskItem`), cotés | catalogue `RISK`, cotation déterministe | 15 |
| Contrôles + 3 exécutions passées chacun | catalogue `CONTROL` (rattachés aux processus) | 15 / 45 |
| KRI + 6 mesures mensuelles | catalogue `KRI` | 6 / 36 |
| Mission d'audit + 2 constats | catalogue `AUDIT` | 2 / 4 |
| Incidents (dont 1 notifiable si le régime est actif) | `INCIDENT_TYPES` filtrés par secteur | 6 |
| Tiers, offres, contrats TIC, usages, bénéficiaires | selon l'architecture (hébergeur, infogérant, éditeur SaaS, mainteneur télémaintenance…), noms **génériques** « Prestataire A — Hébergement » | 5 / 8 / 5 / 8 / 5 |
| Conformité : référentiel intégré activé + statuts | `builtinCatalogue()` (`referentiel-catalogue.ts`), version citée | 1 réf., 30 statuts |
| Traitements RoPA | `ROPA_TEMPLATES` + gabarits sectoriels | 5 |
| Plans d'action liés (risque, conformité, incident, contrôle) | dérivés des écarts du plan | 10 |
| Dérogation (statut « soumise ») | 1 écart de conformité | 1 |

### 4.5 Couche serveur : `src/lib/demo-org-generator.server.ts`

`applyDemoOrgPlan(userId, orgId)` :
1. garde `isDemoInstance()` ; rôle **effectif** ADMIN dans l'org (`getEffectiveRoleForOrg`) ;
2. **une seule transaction** interactive, verrou `SELECT … FROM "Organization" WHERE id = … FOR UPDATE`
   (même verrou que `createExampleAnalyse`) ;
3. **idempotence** : si `exempleProfil.statut === 'GENERE'`, renvoie `{ alreadyExisted: true }` sans
   rien écrire ; rejoue possible après `ECHEC` (rien n'a été écrit, transaction annulée) ;
4. calcule le plan (`planDemoOrg`) avec `exempleProfil` ; écrit tout ; pose `donneesFictives = true`
   et `statut = 'GENERE'` dans la même transaction ;
5. `auditLog('DEMO_ORG_GENERATED', { orgId, secteur, archi, lignes })` ; `touchOrgActivity`.

Route `POST /api/demo/generate-org` : `withAccess({ org: 'active', allow: isAdminRole, rateLimit: { bucket: 'demo-generate' } })`,
précédée de `isDemoInstance()` comme `load-example`. Appelée automatiquement par l'écran d'attente.

Réglages super-admin ajoutés à `DemoConfig` (défauts dans `DEMO_DEFAULTS`) :
`generationExemple: 'PER_ORG' | 'FORCE_ON' | 'FORCE_OFF'` (défaut `PER_ORG` = la case du formulaire décide ;
type `ModulePolicy` de `lib/module-policy.ts` réutilisé) et `maxLignesGenerees` (défaut 400).

### 4.6 Plafonds anti-abus

| Règle | Valeur | Où |
|---|---|---|
| Taille du plan | ≤ 400 lignes, JSON d'atelier ≤ 256 Ko | test pur sur les 20 × 6 combinaisons + garde serveur |
| Générations | 1 par organisation (idempotent), rate limit 3/h par compte | `exempleProfil.statut`, bucket `demo-generate` |
| Organisation de test | 1 par compte (inscription) ; sous-organisations ≤ 5 par racine en démo | `createDemoOrgForUser` ; **nouvelle** garde sur `POST /api/organizations/[orgId]/entites` (aucun plafond trouvé aujourd'hui) |
| Organisations actives | 200 (`DEMO_DEFAULTS.maxActiveOrgs`) | existant ; s'applique avant la génération |
| Analyses | 50 par org (`maxAnalysesPerOrg`) | existant ; l'analyse générée compte |
| Inscriptions | 5/h par IP | existant |

---

## 5. Catalogue des secteurs et architectures

**Secteurs : les 20 de `SECTOR_CODES`**, tous déjà couverts par un pack (comptes mesurés le
2026-12-18 avec `listSectorSuggestions`) :

| Secteur | Éléments propres | Gabarit appliqué |
|---|---|---|
| FINANCE | 66 (dont 28 contrôles, 2 tests de résilience) | BANQUE |
| ASSURANCE | 84 | ASSURANCE |
| SANTE | 72 | SANTE |
| PROTECTION_SOCIALE | 60 | NIS2 *(à confirmer)* |
| PUBLIC | 48 | PUBLIC |
| SAAS | 48 | SAAS |
| SERVICES | 49 | CABINET |
| POSTAL | 50 | NIS2 *(à confirmer)* |
| ENERGIE, TELECOM, TRANSPORT, DEFENSE | 48 à 50 | NIS2 |
| INDUSTRIE, COMMERCE, EDUCATION, AGRICOLE, IMMOBILIER, MEDIA, TOURISME, ASSOCIATIONS | 48 à 52 | PME |

Tous les secteurs reçoivent le socle transversal (75 éléments). Le libellé de secteur de l'analyse
générée vient de `secteurDepuisCodes()` (`src/lib/secteur-catalogue.ts`), qui renvoie `null` pour
les codes ambigus : COMMERCE (2 libellés) et ENERGIE (2 libellés) reçoivent un libellé explicite
(« Commerce / Distribution », « Énergie / Utilities ») ; ASSURANCE n'a pas de libellé propre et passe
par « Banque / Finance » + sous-secteur `banque-assurance`. Un test vérifie que `sectorExemplesFor`
renvoie du contenu pour chacun des 20 codes (non vérifié à ce jour pour SERVICES et COMMERCE).

**Types d'architecture proposés (6)**, chacun = un ensemble de patterns existants :

| Id | Libellé (fr) | Patterns |
|---|---|---|
| `TPE_BUREAUTIQUE` | Petite structure, bureautique et services en ligne | SI_TPE, BUREAUTIQUE, CLOUD_SAAS, SAUVEGARDE, ACCES_DISTANT |
| `SI_CLASSIQUE` | SI d'entreprise hébergé sur site | SI_STANDARD, ZONE_CONFIANCE, DMZ, EXPOSITION_INTERNET, ACCES_DISTANT, SI_ADMINISTRATION, BUREAUTIQUE, SAUVEGARDE, SUPERVISION |
| `CLOUD_FIRST` | Cloud d'abord (SaaS, IaaS, applications exposées) | CLOUD_SAAS, CLOUD_IAAS_PAAS, EXPOSITION_INTERNET, API_PARTENAIRES, APPLICATIONS_MOBILES, ACCES_DISTANT, IA_SERVICES |
| `INFOGERE` | SI hybride infogéré | EXTERNALISATION_DONNEES, TELEMAINTENANCE, INTERCO_TIERS, ECHANGE_FICHIERS, CLOUD_SAAS, SI_STANDARD, ACCES_DISTANT |
| `INDUSTRIEL` | Site industriel (OT) relié au SI de gestion | SI_INDUSTRIEL, SI_ISOLE, TELEMAINTENANCE, ZONE_MOINDRE_CONFIANCE, SI_STANDARD, FLUX_INTERNES_DC |
| `SENSIBLE` | SI sensible ou réglementé | SI_SENSIBLE, SI_ISOLE, ZONE_CONFIANCE, SI_ADMINISTRATION, SUPERVISION, SI_PATRIMONIAL, INTERCO_TIERS |

**Ce que la combinaison change.** Le secteur fixe les processus, risques, contrôles, KRI, audits,
incidents, RoPA, modules et régimes. L'architecture fixe les biens supports, sources de risque,
actions élémentaires et mesures de l'analyse (`PATTERN_ITEMS`), les contrôles rattachés à un pattern
(`CatalogueItem.patterns`), et la **forme de l'écosystème** : nombre et nature des tiers et contrats
TIC (ex. `CLOUD_FIRST` → 3 éditeurs SaaS et 1 hébergeur IaaS ; `INDUSTRIEL` → mainteneur en
télémaintenance et intégrateur OT ; `TPE_BUREAUTIQUE` → 2 tiers seulement). 20 × 6 = 120 combinaisons,
toutes couvertes par un test de cohérence.

---

## 6. Fonctionnalités ouvertes aux testeurs

Principe : un **profil de modules démo** pur, `DEMO_ORG_CONFIG` (`src/lib/demo-org-config.ts`),
appliqué par `createDemoOrgForUser` via `upsertOrgConfig`. Il remplace l'unique `derogationsActive: true`
d'aujourd'hui. Les trois niveaux restent ceux de `CLAUDE.md` : défaut (`DEFAULT_ORG_CONFIG`, inchangé
pour la production) → valeur d'org posée par le profil démo, modifiable ensuite par l'ADMIN-testeur dans
`/configuration` → politique d'instance `Configuration.modulesPolicy` (`FORCE_OFF` possible par le
SUPER_ADMIN, résolu par `getOrgConfig`).

| Module / fonction | Démo | Raison |
|---|---|---|
| Registre des risques, incidents, contrôle permanent, audit interne, KRI, réglementaire (DORA), appétence, rapports GRC, registre IA, homologations, RoPA sous-traitant, Projet 360, stratégie, seconde ligne | **activé** | consultation et saisie locales, sans sortie |
| Dérogations, acceptation des risques | **activé** | parcours de traitement des écarts |
| `petiteStructure` | **activé** | un testeur seul doit pouvoir cumuler RSSI / gestionnaire des risques pour approuver (`exerceRole`) ; interaction avec `interdireAutoApprobation` **à vérifier** |
| Campagnes RCSA, questionnaires | activé, **destinataires limités aux membres de l'org** | les envois de questionnaires partent par e-mail |
| Recertification des accès | désactivé | n'a d'intérêt qu'avec plusieurs comptes, génère des relances |
| Quatre yeux, double validation | désactivé (réglable) | bloquant pour un testeur seul |
| MCP (`mcpActive`, `Configuration.mcpEnabled`) | **désactivé** | clé d'accès machine, surface d'abus ; déjà OFF par défaut |
| API publique v1 (`Configuration.apiEnabled`) | **désactivé** | déjà OFF par défaut (503) ; l'ADMIN-testeur peut pourtant **créer** une clé (`POST /api/config/api-keys`, `isAdminRole`) : masquer l'écran en démo |
| Webhooks (`POST /api/config/webhooks`, `isAdminRole`) | **bloqué en démo** | envoi HTTP sortant réel vers une URL choisie par le testeur (protégé contre les adresses internes par `safeHttpsRequest`, mais relais vers Internet) ; **aucune garde démo aujourd'hui** |
| Connecteur d'entités REST/LDAP (`POST /api/organizations/[orgId]/entites/sync`) | **bloqué en démo** | appel sortant ; aucune garde démo trouvée |
| SSO, SIEM | inaccessibles | `requireInstanceAdmin` : le testeur n'est jamais SUPER_ADMIN |
| Invitations de collègues (`org-invitation.server.ts`) | **limité** : 3 par org | e-mail vers une adresse libre ; aucune garde démo trouvée |
| Import de fichiers (xlsx/csv/json, documents) | activé | limite existante 25 Mo par document (`MAX_DOCUMENT_SIZE`) ; ajouter en démo un plafond de stockage par org (50 Mo), **aucun quota par org trouvé** |
| Exports Word / PDF / PowerPoint / Excel | activé | données fictives, filigrane (§ 7) |
| Exports réglementaires (registre d'informations DORA ITS, déclaration d'incident, RoPA art. 30) | **refusés** sur une org `donneesFictives` | cf. question 2 |

Les blocages « en démo » sont des garde-fous d'instance (pas des modules) : une fonction pure
`demoBloque(fonction, demoConfig)` avec défaut `true`, surchargée par le SUPER_ADMIN dans `demoConfig`.

---

## 7. Sécurité et abus

- **Isolation** : chaque écriture porte l'`organizationId` de l'org du testeur ; aucun tiers,
  service ou contrat partagé avec une autre organisation (`Tier.rootOrganizationId` = org du
  testeur). Un test d'intégration vérifie qu'aucune ligne générée ne référence une autre org.
  La route `demo/generate-org` rejoint les tests d'isolation entre organisations existants
  (ex. `src/__tests__/unit/api/validations-isolation.test.ts`).
- **Aucun envoi sortant réel** : webhooks, connecteur d'entités et clés d'API bloqués (§ 6) ;
  e-mails limités à l'adresse vérifiée du compte et aux membres de l'org ; aucun appel externe dans
  le générateur.
- **Données fictives visibles** : bandeau « Données fictives » (composant `DemoBanner` existant), badge
  dans l'en-tête des pages registre / tiers / incidents ; filigrane « Données fictives » sur les exports
  (`export-pdf`, `analyse-docx`, `analyse-pptx`, xlsx).
- **Exclusions** : `donneesFictives = true` ⇒ refus des exports réglementaires, de `/api/v1/**` et
  `/api/mcp` (déjà fermés au niveau instance, défense en profondeur dans `api-auth.server` et
  `mcp/auth.server`).
- **Aucun nom réel** : noms de tiers génériques ; liste de noms interdits testée (prestataires et
  éditeurs connus, nom du groupe postal) — le test lit la liste depuis un fichier de test, **le nom du
  groupe postal n'apparaît ni dans le code applicatif ni dans le contenu généré**. Le formulaire
  rappelle « n'utilisez pas le nom d'une entreprise réelle ».
- **Fichiers** : 25 Mo par document (existant), 50 Mo par org en démo (nouveau), imports limités par
  les plafonds existants (`MAX_IMPORT = 200` pour les risques types, non vérifié pour l'import universel).
- **Purge complète** : aucune nouvelle table. La **garde de schéma** de la purge
  (`src/__tests__/unit/lib/demo-purge.test.ts`, bloc « purge démo — garde de schéma (clés
  étrangères) », liste `DEMO_PURGE_FK_GEREES` dans `demo.ts`, version distante) échoue si une clé
  bloquante vers `Organization` n'est pas traitée : elle protège toute évolution future. Le test DB
  `src/__tests__/db/demo-purge.db.test.ts` est **étendu** : une org entièrement générée est purgée
  sans reste (comptage par table avant / après).

---

## 8. Purge : impact du volume

- Volume : ≤ 400 lignes par org × 200 orgs = **≤ 80 000 lignes**, plus les données saisies.
  Négligeable pour PostgreSQL (non mesuré sur le VPS).
- `purgeOrgSubtree` supprime un sous-arbre en une transaction ; avec ~400 lignes, la plupart en
  cascade depuis `Analyse` et `Organization`, la durée attendue est de l'ordre de la seconde
  (**à mesurer** dans le test DB, seuil d'alerte 5 s par org).
- Le cron horaire (`/api/cron/demo-purge`) traite les orgs une à une ; un échec n'arrête pas les
  suivantes (`failed`, version distante). Pas de changement nécessaire.
- Le journal d'audit (`AuditLog.organizationId`) n'est pas purgé avec l'org (comportement actuel,
  **non vérifié** dans la version distante) : l'événement `DEMO_ORG_GENERATED` ne contient que des codes.

---

## 9. Plan de tests (TDD, test d'abord)

| Niveau | Fichier | Ce qui est vérifié |
|---|---|---|
| Unitaire pur | `unit/lib/demo-archi-profils.test.ts` | 6 profils, codes valides (`isPatternCode`), ≤ 12 patterns, libellés ×5 |
| Unitaire pur | `unit/lib/demo-org-generator.test.ts` | 120 combinaisons × 5 langues : plafonds, liens internes résolus, déterminisme, dates relatives, aucun nom interdit, aucune chaîne vide, secteur reconnu par `secteurFamily` |
| Unitaire pur | `unit/lib/demo-org-config.test.ts` | profil démo : MCP OFF, modules ouverts, `FORCE_OFF` d'instance prioritaire (`resolveModuleActivation`) |
| Unitaire pur | `unit/lib/demo.test.ts` (étendu) | nouveaux réglages `DemoConfig`, `demoBloque` |
| Route | `unit/api/demo-generate-org.route.test.ts` | 403 hors démo, 401, 403 non ADMIN, 429, idempotence, `FORCE_OFF` |
| Route | `unit/api/auth-register.route.test.ts` (étendu) | champs facultatifs validés, code secteur / architecture inconnu refusé, case décochée |
| Route | webhooks, api-keys, entites/sync, invitations | 403 `demo_bloque` en démo, inchangé hors démo |
| Intégration DB | `db/demo-org-generator.db.test.ts` | transaction unique (échec simulé ⇒ zéro ligne), identifiants neufs entre deux orgs, isolation, concurrence (2 appels ⇒ 1 génération) |
| Intégration DB | `db/demo-purge.db.test.ts` (étendu) | org générée purgée sans reste, durée mesurée |
| Composant | `unit/components/RegisterPage.test.tsx`, `DemoPreparation.test.tsx` | champs, case, écran d'attente, erreur et reprise |
| E2E Playwright | `e2e/demo-org-peuplee.spec.ts` | inscription → vérification → tableau de bord peuplé ; variante vide |
| Rejeu navigateur | skill `acra-scenarios` / `acra-qa` | 3 combinaisons (FINANCE × CLOUD_FIRST, INDUSTRIE × INDUSTRIEL, ASSOCIATIONS × TPE_BUREAUTIQUE) en fr et en, mobile 375 px |

---

## 10. Découpage en lots

| Lot | Contenu | Dépend de | Taille | Autonomie |
|---|---|---|---|---|
| **P1** | Garde-fous sortants en démo : webhooks, connecteur d'entités, écran des clés d'API, 3 invitations max, plafond de 5 sous-organisations | — | S | oui (sécurité, aucun choix produit) |
| **P2** | Profil de modules démo `DEMO_ORG_CONFIG` appliqué à la création d'org (+ `petiteStructure`) | — | S | oui |
| **P3** | `ARCHI_PROFILS` + correspondance code secteur → libellé reconnu + i18n ×5 | — | S | oui |
| **P4** | Générateur pur `planDemoOrg` + test des 120 combinaisons | P3 | L | oui |
| **P5** | Migration `donneesFictives` / `exempleProfil`, couche serveur transactionnelle, route `generate-org`, extraction de la création depuis `catalogue-suggestions`, tests DB et purge | P4 | M | oui, migration additive (expand seulement) |
| **P6** | Parcours : 3 champs d'inscription, écran d'attente, visite guidée en 4 points, bouton « Remplir » pour l'org vide, E2E | P3, P5 | M | après réponse aux questions 1 et 4 |
| **P7** | Marquage « données fictives » (bandeau, badges, filigrane) et exclusions (exports réglementaires, API v1, MCP) | P5 | M | après réponse à la question 2 |
| **P8** | Réglages super-admin dans `/admin/demo` (`generationExemple`, `maxLignesGenerees`, blocages) | P1, P5 | S | oui |
| **P9** | Recette : rejeu navigateur, mesure de purge, notes de version | P6, P7 | S | oui |

P1, P2 et P3 sont livrables séparément tout de suite. P1 a de la valeur même sans le reste : il ferme
des sorties réelles déjà ouvertes aux testeurs aujourd'hui.

---

## 11. Questions ouvertes

1. **Moment du choix.** Secteur et architecture dans le formulaire d'inscription (8 champs) ou sur un
   écran dédié après la première connexion ? *Recommandation : dans le formulaire, avec génération au
   premier accès vérifié ; un seul écran, aucun clic de plus.*
2. **Exports réglementaires des données fictives** : refus strict ou export avec filigrane
   « Données fictives — non déclarable » ? *Recommandation : filigrane. Le testeur veut voir le rendu
   du registre d'informations DORA ; l'API v1 et le MCP restent fermés.*
3. **Valeurs mesurées fictives.** Les catalogues interdisent toute exécution, valeur de KRI ou notation
   inventée. Les autoriser **uniquement** dans une org `donneesFictives` ? *Recommandation : oui, sinon
   les tableaux de bord restent vides et la démonstration perd son intérêt.*
4. **Langue des données générées** : figée à la langue choisie à l'inscription (comme les imports du
   catalogue) ? *Recommandation : oui ; pas de régénération multilingue.*
5. **Invitations de collègues** : autoriser 3 invitations par org de test ou interdire ?
   *Recommandation : 3, pour tester la validation à deux sans ouvrir de relais d'e-mails.*
6. **Gabarit des secteurs POSTAL et PROTECTION_SOCIALE** : NIS2 ou un gabarit dédié ?
   *Recommandation : NIS2 maintenant ; un gabarit dédié pourra venir avec le pack postal (lots P1–P10 de
   `pack-services-postaux-multi-activites.md`).*
