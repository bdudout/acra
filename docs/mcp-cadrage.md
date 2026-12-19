# MCP — Expression de besoins & cadrage

> Statut : **cadrage validé** ; **phases 1-4b implémentées** (§10.1 socle ; §10.2
> contexte ; §10.3 propositions + validation UI + `propose_risk` ; §10.5 édition
> assistée — `propose_measure`, `propose_plan_action` ancré à une origine).
> Propositions **toujours ancrées** à un objet concret (§6).
> La surface MCP reste **gardée** par l'interrupteur d'instance `mcpEnabled`
> (SUPER_ADMIN, désactivé par défaut — cf. `/admin/instance`). **Aucune écriture
> directe par la machine** : les `propose_*` déposent des propositions validées en
> UI (`/mcp-propositions`).

## 1. Objectif

Permettre à une organisation d'utiliser **son propre agent / LLM souverain** pour
**accélérer la complétion** d'une analyse EBIOS RM et de la conformité dans ACRA,
via le protocole **MCP (Model Context Protocol)** — sans jamais compromettre la
souveraineté des données, le RBAC, l'isolation multi-organisation ni la
traçabilité.

## 2. Décisions de cadrage (arrêtées)

| Choix | Décision | Conséquence |
|---|---|---|
| **Rôle** | ACRA = **serveur MCP** | ACRA *expose* des outils ; l'org branche SON client/agent. ACRA n'émet **aucun** appel sortant vers un LLM. |
| **Portée** | **Lecture + écritures VALIDÉES** | Les outils d'écriture produisent des **propositions** (brouillons) validées par un humain dans l'UI — jamais de mutation finale directe. |
| **Identité / auth** | **Clé d'API + scope `mcp`** | Réutilise l'infra existante (clés org-scopées, scopes, révocation, `lastUsedAt`, audit). Un nouveau scope `mcp` distinct de `read`/`write`/`provision`. |
| **Cas d'usage initiaux** | Intake assisté · Édition assistée · Recommandations | (Le reporting pur n'est pas prioritaire ; la lecture sert de **contexte** aux flux ci-dessus.) |

## 3. Principes non négociables

1. **Souveraineté des données** : ACRA est serveur ; c'est l'org qui choisit et
   héberge le LLM/agent. ACRA **ne transmet jamais** de données à un LLM externe
   de sa propre initiative. Le SUPER_ADMIN active MCP en conscience (`mcpEnabled`,
   OFF par défaut) et documente le modèle utilisé (interne & souverain recommandé).
2. **Aucune écriture finale par la machine** : toute mutation passe par une
   **proposition** revue et validée par un humain habilité dans l'UI (préserve le
   workflow d'approbation, le RBAC et l'auditabilité).
3. **Isolation multi-organisation** : chaque appel est borné à l'organisation de la
   clé d'API — mêmes gardes que l'API v1 / les routes org-scopées (cf.
   `docs/ARCHITECTURE.md` §5 et les tests IDOR). Aucun accès transverse.
4. **Traçabilité** : **chaque invocation d'outil** est journalisée (clé/agent,
   outil, arguments résumés, organisation, horodatage) et transférable au SIEM.
5. **Moindre privilège** : outils de lecture et d'écriture séparés ; le scope `mcp`
   n'accorde que la surface MCP, pas l'API v1 générale.
6. **Réversibilité** : révocation immédiate (désactiver `mcpEnabled`, ou révoquer la
   clé / son scope `mcp`).

## 4. Architecture cible

- **Serveur MCP** exposé par l'instance ACRA (endpoint dédié, ex. `/api/mcp`),
  transport **HTTP streamable** (standard MCP actuel) — l'agent de l'org s'y
  connecte en **Bearer clé d'API** (scope `mcp`).
- **Gating** : l'endpoint refuse tout si `mcpEnabled` est faux (helper
  `isMcpEnabled`, déjà en place) ; puis auth clé d'API + scope `mcp` ; puis
  résolution du périmètre org (identique à `authenticateApiRequest`).
- **Rate limiting** : réutiliser `lib/rate-limit` (clé `mcp:<keyId>`).
- **Audit** : `auditLog('MCP_TOOL_INVOKED', …)` par appel.

## 5. Périmètre initial — outils MCP

> **Grammaire unique (lot G5, 2026-11)** — spec `docs/specs/puits-donnees-golden-reporting.md` §7. Les outils sont
> exposés sous sept verbes : `list_<domaine>` (liste, enveloppe commune), `get_<objet>`, `import_preview`,
> `import_submit` (lot → tampon), `propose_<objet>` (→ tampon), `export_report` (édition arrêtée d'un rapport du
> catalogue, lecture seule, `auditLog EXPORT`), `recommend_<sujet>`. Table ancien → canonique : `lib/mcp/grammaire.ts`
> (`CORRESPONDANCE`) ; les anciens noms ci-dessous restent des **alias dépréciés** pendant une version (même handler,
> réponse d'origine non enveloppée). Registre des domaines (descriptions list_/get_) : `lib/mcp/domaines.ts` ;
> enveloppe `{ data, page, taille, total, asOf, qualite, source }` : `lib/mcp/enveloppe.ts`.
>
> | Ancien | Canonique | Ancien | Canonique |
> |---|---|---|---|
> | `read_referentiels` | `list_referentiels` | `read_incidents` | `list_incidents` |
> | `read_taxonomie` | `get_taxonomie` | `read_tic_register` | `list_registre_tic` |
> | `read_sector_examples` | `list_exemples_secteur` | `read_resilience` | `list_resilience` |
> | `read_risk_posture` | `get_posture_risque` | `read_strategies` | `list_strategies` |
> | `read_analyses` | `list_analyses` | `read_strategie` | `get_strategie` |
> | `read_projet` | `get_projet` | `read_notification_regimes` | `list_regimes_notification` |
> | `read_plans_actions` | `list_plans_actions` | `read_incident_types` | `list_incidents_types` |
> | `read_risk_register` | `list_risques` | `read_dora_fields` | `list_champs_dora` |
> | `read_conformite` | `list_conformite` | `read_catalogue` | `list_catalogue` |
> | `read_controles` | `list_controles` | `read_resilience_tests` | `list_tests_resilience` |
> | `read_audits` | `list_audits` | `analyse_import_preview` | `import_preview` |
> | `propose_risk` | `propose_risque` | `propose_analysis_import` | `import_submit` |
> | `propose_measure` | `propose_mesure` | — | `export_report` (nouveau) |
>
> Inchangés : `propose_plan_action`, `propose_conformite`, `propose_projet360`, `propose_nouvelle_analyse`,
> `propose_pssi`, `recommend_risks_scenarios`, `recommend_control_plan`.

> Convention : outils **`read_*`** (lecture, contexte) et **`propose_*`** (écriture
> = proposition validée). Entrées typées (JSON Schema), sorties déterministes,
> erreurs sans fuite de données.

### Lecture (contexte, org-scopée)
- `read_referentiels` — liste des référentiels de l'org (+ exigences d'un référentiel).
- `read_taxonomie` — taxonomie des risques disponible.
- `read_sector_examples` — exemples sectoriels (valeurs métier, biens supports, sources de risque…).
- `read_risk_posture` — synthèse risques / conformité / plans d'action (lecture seule).

### Intake assisté (proposition)
- `propose_referentiel_from_text` — à partir d'un texte de **PSSI** fourni par
  l'agent : propose un **référentiel interne** (exigences structurées) → brouillon
  validable. *(Rappel : c'est l'org qui fait analyser sa PSSI par son LLM ; ACRA
  reçoit le résultat structuré, pas le LLM.)*
- `propose_analysis_intake_from_text` — à partir d'une **présentation projet** :
  pré-remplit **atelier 1** (valeurs métier, biens supports, périmètre) → brouillon.

### Édition assistée (proposition)
- `propose_risk` / `propose_measure` / `propose_plan_action` /
  `propose_conformite_treatment` — crée une **proposition** de création/mise à jour,
  matérialisée dans une **file de propositions** revue en UI. Assainissement via les
  libs existantes (`import-sanitize`, validateurs `*.ts`).

### Recommandations (proposition)
- `recommend_risks_scenarios` — propose des risques/scénarios recommandés (secteur,
  contexte, référentiels) → importables après validation.

## 6. Modèle « écritures validées »

Les outils `propose_*` **n'écrivent pas** l'objet final : ils créent une
**proposition** (brouillon typé, modèle **`McpProposal` dédié**), présentée dans une
**file de validation** de l'UI où un utilisateur habilité **accepte ou rejette**. À
l'acceptation, l'objet réel est créé via les chemins existants (mêmes validations,
mêmes audits).

**Ancrage obligatoire — « une proposition ne tombe pas du ciel ».** Toute
proposition référence un **objet CONCRET et existant** via `targetType` +
`targetId`. L'ensemble d'ancres est celui du **plan d'action unifié**
(`PlanActionLien`) : **`ANALYSE | RISQUE | CONFORMITE | CONTROLE | AUDIT |
INCIDENT`**. À l'acceptation, le serveur : (1) **résout l'ancre** — vérifie qu'elle
existe et appartient à l'**organisation** de la clé (sinon 404, sans divulgation) ;
(2) applique le **RBAC de l'ancre** (qui peut éditer le parent peut valider — une
proposition n'élève jamais les droits) ; (3) crée l'enfant **intégré à l'ancre**
(risque/mesure → dans l'analyse ; plan d'action → `PlanAction` + `PlanActionLien`
vers l'ancre ; traitement de conformité → sur l'exigence, etc.).

Actuellement : `propose_risk` et `propose_measure` s'ancrent à une **ANALYSE**. Les
outils org-scopés à venir (`propose_plan_action`, `propose_conformite_treatment`,
`recommend_*`) réutiliseront le même mécanisme d'ancre.

## 7. Sécurité & gouvernance (récapitulatif)

- Activation **SUPER_ADMIN** (`mcpEnabled`, OFF par défaut) — **fait**.
- Auth **clé d'API + scope `mcp`** ; org-scope strict ; rate limiting ; révocation.
- **Human-in-the-loop** imposé côté serveur (propositions, pas de mutation directe).
- **Journalisation** par appel + transfert SIEM ; tests IDOR à étendre aux outils MCP.
- **Localisation des données** : LLM/agent **interne & souverain** recommandé ; le
  toggle et cette doc rendent le choix explicite et tracé.

## 8. Bonnes pratiques MCP retenues

- **Outils peu nombreux et bien décrits** (nom explicite, description, schéma
  d'entrée typé) ; séparation lecture / écriture ; **moindre privilège**.
- **Idempotence** et **pagination** pour les lectures ; **propositions** (non
  destructives) pour les écritures.
- **Erreurs déterministes** sans divulgation d'existence de ressources hors périmètre.
- **Versionnage** de la surface d'outils ; **découvrabilité** via le protocole.
- **Transport HTTP streamable** authentifié ; pas d'exécution de code arbitraire.

## 9. Ce qui est déjà en place / reste à faire

- ✅ Interrupteur d'instance `mcpEnabled` (SUPER_ADMIN, OFF par défaut) + helper
  `isMcpEnabled` (fail-closed) + UI `/admin/instance`.
- ✅ **(Phase 1)** Scope `mcp` sur les clés d'API (`API_SCOPES`, case à cocher UI +
  i18n) et garde d'auth MCP (`lib/mcp/auth.server.ts` : `mcpEnabled` + clé + scope
  `mcp`, moindre privilège vis-à-vis de l'API v1).
- ✅ **(Phase 1)** Endpoint serveur MCP (`app/api/mcp/route.ts`, JSON-RPC 2.0,
  transport requête→réponse JSON) + cœur protocole **pur** (`lib/mcp/protocol.ts` :
  initialize / ping / tools/list / tools/call) + enregistrement des outils
  (`lib/mcp/tools.server.ts`).
- ✅ **(Phase 1)** Journalisation `MCP_TOOL_INVOKED` (+ SIEM) par appel + rate limit
  `mcp:<keyId>`.
- ✅ **(Phase 1)** Premier outil `read_referentiels` (lecture org-scopée) — validation
  de bout en bout.
- ✅ **(Phase 2)** Outils de contexte : `read_taxonomie` (vocabulaire méthode),
  `read_sector_examples` (catalogue sectoriel livré), `read_risk_posture` (synthèse
  org-scopée, lecture seule) — `lib/mcp/tools-context.server.ts`.
- ✅ **(Phase 3)** File de **propositions** (`McpProposal` + migration) + parcours de
  validation UI (`/mcp-propositions`, `McpProposalsQueue`, API `mcp-proposals` :
  accept/reject sous RBAC de l'analyse cible) + audit `MCP_PROPOSAL_REVIEWED`.
- ✅ **(Phase 3)** Premier outil d'écriture validée `propose_risk` (dépose une
  proposition, ne crée jamais le risque directement).
- ✅ **(Phase 4)** `propose_measure` (proposition de mesure de traitement,
  analyse-scopée) + application à l'acceptation (crée une `Mesure` sous le RBAC de
  l'analyse cible). La file de validation gère désormais risques ET mesures.
- ✅ **(Phase 4b)** `propose_plan_action` — ancré à une origine concrète (RISQUE/
  CONFORMITE/CONTROLE/AUDIT/INCIDENT/ANALYSE, existence vérifiée en org) ; à
  l'acceptation, crée un `PlanAction` + son **lien polymorphe** sous le RBAC de
  gouvernance (`ADMIN/RSSI/RISK_MANAGER/DIRECTION_METIER`), comme `/plans-actions`.
  Vérification d'ancre centralisée (`lib/mcp/anchors.server.ts`).
- ✅ **(Phase 5, 2026-10)** `recommend_risks_scenarios` — recommandations **calculées par ACRA** (catalogue
  sectoriel des secteurs de l'organisation + exemples du secteur / sous-secteur de l'analyse), **lecture seule,
  sans LLM**, hors éléments déjà au registre / dans l'analyse (`lib/mcp/tools-recommend.server.ts`).
- ✅ **(Phase 5)** Traitement de conformité : couvert par `propose_plan_action` (ancre `CONFORMITE`) et
  `propose_conformite` (statut) ; une **dérogation** ou une **acceptation de risque** n'est volontairement pas
  proposable par un agent (décisions de gouvernance à workflow formel).
- ✅ **(Phase 5)** Interrupteur **par organisation** `mcpActive` (ADMIN, `/configuration` › Fonctionnalités, défaut
  désactivé) en plus de l'interrupteur d'instance : `403 mcp_org_disabled` sinon (`lib/mcp/auth.server.ts`).
- ✅ **(Phase 5)** Matrice d'isolation (cliquet) `mcp-isolation-matrix.test.ts` : tout outil exposé est déclaré
  avec son test de preuve ; aucun outil n'accepte d'`organizationId`.
- ✅ **(Lot S5a, 2026-11)** Lectures des domaines GRC (`lib/mcp/tools-domaines.server.ts`) : `read_plans_actions`
  (store unifié `gatherActionItems` : origine, statut, priorité, retard, famille TIC), `read_risk_register` (RiskItem :
  famille TIC, statut, palier, provenance), `read_conformite` (référentiels activés, taux par suivi, écarts libellés),
  `read_controles` (bibliothèque, campagnes, anomalies), `read_audits` (missions, constats ouverts), `read_incidents`
  (statut, perte nette, classe DORA et échéances de déclaration), `read_tic_register` (registre d'informations DORA,
  usages de services TIC des fonctions critiques ou importantes, **sans points d'accès**), `read_resilience` (RTO/RPO/
  tolérance, écarts, tests de l'année, scénarios sévères, risques TIC proposés). Gardes : module actif (`getOrgConfig`)
  et **RBAC du rôle porté par la clé** = rôle effectif de son créateur dans l'organisation (`lib/mcp/acteur.server.ts`,
  `getEffectiveRoleForOrg` ; clé sans membre actif → refus), visibilité 1re ligne des résultats (`accesResultats`).
  Pagination bornée (100). Requêtes légères extraites des routes et partagées : `risk-items-liste.server`,
  `incidents-liste.server`, `controles-liste.server`, `audit-missions.server`. Preuve d'isolation :
  `mcp-tools-domaines.test.ts` (faux prisma vérifiant `organizationId` sur chaque requête).
- ✅ **(Lot S5b, 2026-11)** Lecture de la stratégie (`lib/mcp/tools-strategie.server.ts`) : `read_strategies` (liste de l'org :
  type, période, statut, version, référence interne, identifiants externes, validation, nombre d'axes ; archivées exclues
  sauf `inclureArchivees` ; 50 au plus, `tronque`) et `read_strategie` (cadre complet : axes, objectifs avec KRI de l'org,
  rattachements avec titre de la source, écart avec le cadre validé, 20 dernières évolutions sans auteur : le MCP n'expose
  aucun nom d'utilisateur). Gardes : module `strategieActive` + `peutVoirStrategie` sur le rôle porté par la clé ; titres
  des sources via `gatherActionItems` (visibilité 1re ligne : source invisible = sans titre) ; autre org = `strategie_introuvable`.
  Preuve d'isolation : `mcp-tools-strategie.test.ts`.
- ⬜ Propositions `propose_strategie` / `propose_axe` / `propose_rattachement` (S6).
- ⬜ Intake assisté depuis un document (PSSI, présentation de projet) : à arbitrer (cf. spec § B.2.3).

## 10. Phasage proposé

1. **Socle** : scope `mcp`, endpoint MCP gardé (`mcpEnabled` + clé + org-scope),
   audit, rate limit, un premier outil `read_referentiels` (validation de bout en bout).
2. **Lecture de contexte** : `read_taxonomie`, `read_sector_examples`, `read_risk_posture`.
3. **File de propositions** (modèle + UI de validation) + `propose_risk`.
4. **Intake assisté** : `propose_referentiel_from_text`, `propose_analysis_intake_from_text`.
5. **Édition assistée & recommandations** : `propose_measure`, `propose_plan_action`,
   `propose_conformite_treatment`, `recommend_risks_scenarios`.

## 11. Points de vigilance

- **Volume/DoS** : cap des tailles d'entrée et de propositions (réutiliser
  `import-sanitize` : `capArr`, `clampInt`).
- **Prompt/tool injection** : le contenu fourni par l'agent est **de la donnée**,
  jamais des instructions pour ACRA ; assainir avant persistance.
- **Cohérence RBAC** : la validation d'une proposition applique le RBAC de la
  ressource cible (une proposition n'élève jamais les droits).
- **Souveraineté** : documenter et rappeler que brancher un LLM externe sur MCP
  ferait sortir des données — responsabilité de l'exploitant, hors défaut.

---

Voir aussi : `docs/ARCHITECTURE.md` (patterns d'auth, org-scope), mémoire projet
`idees-ai-intake` (idées d'intake), `docs/CHANTIERS-EN-COURS.md` (chantier « IA gouvernée »).
