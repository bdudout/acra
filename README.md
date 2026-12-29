<div align="center">

<img src="public/logo-mark.png" alt="ACRA Logo" width="120" />

# ACRA — Augmented Cyber (& Business) Risk Analysis

**Risques, conformité, incidents : un seul plan d'action.** La plateforme open-source de gestion des risques cyber et métier, et de GRC — EBIOS RM, ISO/IEC 27005, ISO 31000, NIST SP 800-30, projets 360

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Méthodes](https://img.shields.io/badge/Méthodes-EBIOS%20RM%20·%20ISO%2027005%20·%20ISO%2031000%20·%20NIST%20800--30-red)](#-méthodes-danalyse-configurables-multi-méthode)
[![GRC](https://img.shields.io/badge/GRC-3%20lignes%20de%20défense-green)](#️-module-grc--gouvernance-risques--conformité)

**🌐 Langue / Language :** 🇫🇷 Français · [🇬🇧 English](README.en.md) · [🇩🇪 Deutsch](README.de.md) · [🇪🇸 Español](README.es.md) · [🇮🇹 Italiano](README.it.md)

💡 **Une idée, un besoin, un bug ?** [Proposez une fonctionnalité ou signalez un problème](https://github.com/bdudout/acra/issues/new/choose) directement sur GitHub — chaque proposition est lue.

</div>

---

## 🎯 Présentation

**ACRA — Augmented Cyber (& Business) Risk Analysis —** est une plateforme web auto-hébergée de **gestion des risques cyber et métier (risque opérationnel, projets, fraude, externalisation) et de GRC** — l'analyse EBIOS RM n'en est qu'une des méthodes. Elle permet à une équipe sécurité — même sans expertise pointue — de conduire des analyses de risques selon la méthode de son choix, puis de piloter la conformité, les contrôles, les incidents et les plans d'action dans un même outil :

- **Analyse de risques multi-méthode** : **EBIOS Risk Manager** (ANSSI, défaut), **ISO/IEC 27005:2022**, **ISO 31000:2018** et **NIST SP 800-30 Rev. 1** ;
- **GRC complète, organisée en trois lignes de défense** : registre des risques, conformité multi-référentiels, **maturité** (profils cibles CMMI), dérogations, contrôle permanent, audit interne, incidents (DORA), KRI, registre RGPD, plan d'action unifié, pilotage et dossiers de comité.

Chaque module est activable par organisation : un cabinet peut s'en tenir à l'analyse de risques, un grand groupe activer toute la chaîne de gouvernance.

### Le but : un seul plan d'action

Risque, exigence de conformité, incident, fournisseur : tout finit par une action à mener. Avec l'IA, les analyses et les contrôles se multiplient, et les constats aussi. Sans précaution, chacun ouvre son propre mini-plan.

ACRA fait l'inverse : **plus de constats, pas plus de plans**.

- **Compléter avant de créer** : quand une action proche existe déjà, ACRA la propose. Vous y ajoutez un *ajustement*, avec sa raison et son demandeur.
- **Une action, une ligne** : elle garde toutes ses origines (risque, exigence, constat, incident) et n'est comptée qu'une fois.
- **Le responsable voit tout** : une seule feuille de route, avec ce qui lui est demandé, pourquoi et pour quand. L'organisation peut exiger son accord avant de retenir un ajustement.
- **La vision macro seulement** : le détail des tâches reste dans votre outil de projet, le budget dans votre outil comptable. ACRA garde leurs références et exporte la feuille de route vers Excel.

En amont, un **assistant méthodologique** guide l'analyse pas à pas, avec des exemples cliquables. En aval, les exports (PDF, Word, PowerPoint, Excel) sont prêts pour le comité ou l'auditeur. Le besoin détaillé : [Un seul plan d'action](docs/specs/plan-action-unique.md).

### Pour qui ?

| Profil | Usage |
|--------|-------|
| 🔒 RSSI & Risk Managers | Piloter les analyses, approuver, superviser le portefeuille de risques |
| 🔍 Analystes sécurité | Conduire les ateliers, documenter les scénarios, planifier les mesures |
| 🏢 DSI & Directions | Lire les synthèses, suivre le traitement, valider les budgets mesures |
| ✅ Conformité, contrôle permanent, audit | Évaluer les référentiels, piloter la maturité, tester les contrôles, suivre les constats |
| 🗄️ DPO | Tenir le registre des traitements (RGPD art. 30), repérer les AIPD |
| 🎓 Étudiants & formateurs | Apprendre EBIOS RM, ISO/IEC 27005 ou NIST SP 800-30 sur un outil concret |

### Ce qui différencie ACRA

- **Guidage méthodologique intégré** : chaque champ dispose d'un tooltip, d'un lien vers le guide ANSSI, et d'exemples contextuels
- **Cohérence automatique** : les éléments d'un atelier alimentent automatiquement les ateliers suivants
- **Plusieurs méthodes, un seul outil** : EBIOS RM, ISO/IEC 27005, ISO 31000 et NIST SP 800-30, choisies par instance ou par analyse
- **GRC complète** : de l'analyse de risques au plan d'action, en passant par la conformité, la maturité, les dérogations, les contrôles, l'audit et les incidents — modules activables par organisation
- **15 référentiels de mesures** : ISO 27001:2022, NIST CSF 2.0, NIST 800-53, CIS Controls v8, ANSSI Hygiène, HDS, PCI-DSS, DORA, IEC 62443, SOC 2, NIST SSDF, RGS, ReCyF, TISAX/VDA-ISA, NCSC CAF v4.0 — depuis une seule interface
- **Guidage sectoriel & conformité** : exemples métier adaptés au secteur et au sous-secteur, recommandation de référentiels, détection du statut réglementaire (NIS2, OIV…) — [voir le détail](#-guidage-sectoriel--conformité)
- **Méthode Flash (Club EBIOS)** : déroulé guidé des 5 ateliers en une passe rapide, en s'appuyant sur la capitalisation (exemples, socle de sécurité) — idéal pour une première analyse ou un contexte contraint
- **Guides Club EBIOS intégrés** : la méthode Flash et la fiche méthode 5 (dangerosité des parties prenantes) sont implémentées directement dans le parcours
- **Maturité (profils cibles CMMI)** : niveau actuel et niveau visé sur n'importe quel référentiel de conformité (dont NIST CSF 2.0 et NCSC CAF v4.0), écarts par domaine, actions — [voir le détail](#-maturité--profils-cibles-cmmi)
- **Mises à jour intégrées à l'application** : version installée et nouvelle version disponibles dans Administration → Version, bouton « Mettre à jour » (canaux stable / bêta, sauvegarde et contrôle de santé automatiques), ou `scripts/update.sh` en ligne de commande — [voir le détail](#mise-à-jour)
- **Multi-organisation hiérarchique** : cabinets de conseil (clients isolés), grands groupes (vision entité + consolidée), multi-sites, filiales — dans une seule instance — [voir le détail](#-multi-organisation-hiérarchique)
- **100% auto-hébergé** : vos données ne quittent jamais votre infrastructure

---

## ✨ Fonctionnalités

### 🧭 Méthodes d'analyse configurables (multi-méthode)

ACRA n'est plus limité à EBIOS RM : la **méthode d'analyse** est configurable au niveau **instance** (SUPER_ADMIN) et **par analyse** (à la création, config avancée) — **EBIOS RM reste le défaut**.

- **5 méthodes livrées** : **EBIOS RM** (ANSSI, 5 ateliers) · **ISO/IEC 27005:2022** (processus par phases) · **NIST SP 800-30 Rev. 1** (Prepare/Conduct/Communicate/Maintain) · **ISO 31000:2018** (appréciation simple) · **Analyse projet 360** (ISO 31000:2018 : risque opérationnel complet d’un projet).
- **Parcours à saisie directe** (ISO 31000 / 27005 / NIST) : les risques sont saisis directement (gravité × vraisemblance), sans passer par les scénarios EBIOS.
- **Contexte éditable** (périmètre, objectifs, critères d'acceptation), **conseils de phase** repliables, **suggestions de risques** — sectorielles **et** transverses (rançongiciel AD, fuite via tiers, phishing, DDoS…), **clic = ajout direct** au registre avec annulation.
- **Risque à 3 niveaux** : **brut** (inhérent) → **actuel** (avec mesures existantes) → **résiduel** (après plan d'action).
- **Mesures & plan d'action par risque** : mesures existantes (→ actuel) et actions planifiées avec échéance/responsable (→ résiduel).
- **Évaluation** : priorisation par niveau + décision d'acceptation (à traiter / acceptable).

### 📋 Méthode EBIOS RM complète

- **5 ateliers guidés** avec bibliothèque d'exemples cliquables (valeurs métier, sources de risque, scénarios, mesures…)
- **Méthode Flash (Club EBIOS)** : parcours rapide A1 → A2 → A3 → A4 → A5 en une passe, en capitalisant sur les exemples et le socle de sécurité, pour produire rapidement une liste de risques et un plan d'action
- **Guide EBIOS RM interactif** intégré avec liens directs vers les pages du guide officiel ANSSI, et **intégration des guides du Club EBIOS** (méthode Flash, dangerosité des parties prenantes)
- **Matrice des risques** visuelle (gravité × vraisemblance) avec niveaux résiduels et comparaison avant/après mesures
- Critères **DICT** (Disponibilité, Intégrité, Confidentialité, Traçabilité) sur valeurs métier et biens supports
- Liens MITRE ATT&CK sur les scénarios opérationnels
- **Cartographie radar des couples source de risque / objectif visé** (Atelier 2)
- **Opérateurs logiques ET/OU** dans les modes opératoires (Atelier 4)
- **Trois méthodes d’évaluation de la vraisemblance** : expresse, standard, avancée (cotation par action élémentaire et calcul de la vraisemblance globale)
- **Catégorisation EBIOS des mesures** : gouvernance, protection, défense, résilience
- **Mention de protection** du document d’analyse (non protégée → confidentielle), portée sur la page de garde et les exports
- **Versionnage x.y** des analyses et **historique des révisions** (cycle opérationnel/stratégique)
- **Cartographie de menace de l'écosystème** (Atelier 3, fiche méthode 5 ANSSI) : dangerosité des parties prenantes calculée sur 4 sous-critères, radar polaire à 3 zones, échelles configurables, marquage des tiers critiques — [voir le détail](#️-cartographie-de-menace-de-lécosystème-atelier-3)
- **Services et acteurs tiers** : parties prenantes (*third-party management*) agrégées sur toutes les analyses, filtrables par zone et criticité — [voir le détail](#-tiers--services-entités-et-contrats)

### 🔐 Sécurité & référentiels

- Mesures de sécurité issues de **15 référentiels** : ISO 27001:2022 · NIST CSF 2.0 · NIST 800-53 · CIS Controls v8 · ANSSI Hygiène · HDS · PCI-DSS · DORA · IEC 62443 · SOC 2 · NIST SSDF · RGS · ReCyF · TISAX/VDA-ISA · NCSC CAF v4.0 + contrôles personnalisés — contrôles **localisés dans les 5 langues** (intitulés officiels conservés quand aucune traduction officielle n'existe, ex. NCSC CAF)
- Politique de mot de passe configurable (longueur, complexité, expiration, historique, verrouillage)
- **MFA** configurable (OTP à usage unique par **e-mail** ou **SMS**) avec fenêtre de confirmation de 60 min pour éviter tout verrouillage accidentel
- **SSO d'entreprise OIDC** (Azure AD, Okta, Google Workspace…) branché sur NextAuth — provisioning automatique des comptes (JIT) et **RBAC piloté par l'IdP** : mapping des **groupes** (AD / SailPoint) vers les rôles ACRA, resynchronisé à chaque connexion. **SAML 2.0** développé en mode maintenance. **SCIM 2.0** (provisioning/déprovisionnement par l'IdP)
- Piste d'audit complète exportable (CSV)

### 👥 Collaboration & gouvernance

- **RBAC 12 rôles** couvrant les **3 lignes de défense** : SUPER_ADMIN · ADMIN · RSSI · RISK_MANAGER · DIRECTION_METIER · ANALYSTE · LECTEUR · **CONTROLEUR** (contrôle permanent) · **CONFORMITE** · **DPO** (protection des données) · **AUDITEUR** (3ᵉ ligne) · **METIER** (opérationnel)
- **Mode « petite structure »** (option d'organisation) : une même personne cumule les rôles RSSI, gestionnaire des risques et analyste — créer, soumettre et approuver ses analyses, valider seule un projet 360, rendre l'avis RSSI sur une dérogation — chaque cumul étant journalisé ; la direction métier et les rôles de contrôle restent séparés
- **Multi-organisation** : arbre d'organisations avec périmètres hiérarchiques (nœud / sous-arbre) ; un ADMIN administre **uniquement les comptes de son organisation**, un SUPER_ADMIN gère l'instance
- Workflow d'approbation : soumission → révision → approbation (RSSI ou Risk Manager), avec **séparation des tâches** — un approbateur ne peut pas approuver **sa propre** analyse (principe des quatre-yeux) — et **auto-validation** pour les organisations mono-utilisateur (cabinet libéral, où le quatre-yeux est impossible)
- **Acceptation des risques résiduels** par la **Direction métier** (rôle dédié, lecture seule sur les analyses), distincte de la validation de l'analyse (acceptation du livrable)
- **Dérogations** — acceptation *temporaire* d'une non-conformité au socle de sécurité : rattachée à un contrôle d'un référentiel ou à un risque, **justifiée, compensée, bornée dans le temps et surveillée**. Workflow configurable par organisation (**autonomie** / validation **RSSI** / RSSI + **Direction métier**, double regard « RSSI groupe » optionnel), avis RSSI **favorable, favorable avec réserves** ou défavorable, demande **modifiable** par le demandeur avant avis et **retirable** pendant la revue (conservée pour l'audit), **alertes avant expiration**, clôture avec **preuves**, et **registre des dérogations** transverse — un livrable de conformité (ISO 27001, registre d'exceptions DORA, dossier d'homologation ANSSI)
- Partage d'accès par analyse avec permissions individuelles
- Dashboard admin : gestion des utilisateurs (périmètre de l'organisation), création de comptes, suspension, logs d'audit
- **Récupération (corbeille)** : une analyse supprimée par un utilisateur reste restaurable par un administrateur pendant **30 jours** avant purge définitive

### 📈 Maturité — profils cibles CMMI

Module activable par organisation (désactivé par défaut). La maturité est une **couche de la conformité** : même référentiel, mêmes points de contrôle, mêmes actions — la conformité dit si un contrôle est respecté, la maturité à quel niveau l'organisation se situe et vise.

- **Échelle CMMI 0 à 5** (Incomplet → En optimisation), libellés et définitions **modifiables par l'ADMIN** dans la configuration
- **Niveau cible global** (la « déclaration d'appétence », RAS) et cible propre à chaque point si besoin
- **Tableau de bord** (lecture RAD) : maturité moyenne actuelle et visée, écarts par domaine, plus grands écarts, actions ouvertes et en retard, dernière revue
- Tout référentiel actif peut porter un profil : **NIST CSF 2.0**, **NCSC CAF v4.0**, ISO 27001, DORA, référentiels personnalisés…
- Un écart devient une **action du plan d'action unifié**, partagée avec la conformité (pas de doublon) ; historique par point, export CSV

### 🧩 Analyse projet 360

Risque opérationnel complet d'un projet, démarche **ISO 31000:2018** : questionnaire de qualification sur **six domaines** (cyber, IT — architecture et maintenance —, projet, métier, fraude, externalisation) qui propose les risques à étudier ; risques classés par domaine ; **import des risques d'une analyse cyber existante** (EBIOS RM, ISO/IEC 27005, NIST SP 800-30) ; **tableau de bord par domaine** ; validation par le **RSSI et le Risk Manager** (deux avis distincts). Les projets se lancent depuis l'onglet **Projets** (module « Projets 360 », actif par défaut, réglable dans Configuration → Fonctionnalités) ; le questionnaire est **pré-rempli à partir des données existantes** (analyses cyber, registre TIC, processus, registre RGPD, DORA) et les risques du registre sont proposés, sans jamais créer de doublon. Un projet peut aussi **servir de point de départ à une analyse cyber** (bouton dans l'onglet Projets ou sélecteur à la création), et le **cockpit GRC** suit l'avancement, les échéances, la validation RSSI + Risk Manager et les risques élevés de l'ensemble des projets.

- **Création cadrée** : nom, objectifs, date de mise en service, secteur, **sous-secteurs** et **patterns d'architecture** ; risques et plans d'action présents par défaut dans chaque projet (configurables par l'organisation).
- **Risques types à importer** en phase d'identification : catalogue complet groupé par origine (registre de l'organisation, sous-secteurs, architecture, secteur, risques communs à tous), contexte modifiable sur place, cases à cocher et import groupé.
- **Page du projet** : météo réglée par le chef de projet, indicateurs resserrés, matrice **brut / actuel / résiduel** filtrable par catégorie, risques numérotés **R1, R2…** de façon stable (matrice, plans d'action, export), plans d'action par priorité éditables (porteur, échéance, statut, priorité en couleur), courbe des plans restants face à la mise en service, validation et acceptation des résiduels sur la page.
- **Export PowerPoint** de la revue de projet : couverture, synthèse exécutive, cartographies actuelle et résiduelle, avancement des plans.
- **Projets et analyses cyber reliés** dans les deux sens (« Associer une analyse cyber », « Associer un projet »), avec bascule de vue ; listes des analyses et des projets en **vue détaillée ou liste simple**.

### 🤝 Tiers : services, entités et contrats

- **Services et acteurs tiers** : chaque partie prenante étudiée dans une analyse (service rendu, relation d'adhérence, acteur de l'écosystème), consolidée sur toutes les analyses, avec sa menace et sa zone.
- **Entités de tiers** : la personne morale (LEI, pays, alias) qui fournit ces services ; elle relie les services tiers des analyses aux **contrats du registre TIC** et à ses offres et usages. Création sans doublon, fusion avec aperçu, rapprochements proposés (LEI, nom, alias) mais jamais appliqués sans clic.
- **Import des entités depuis les services tiers**, **graphe des liens** d'une entité (services tiers ↔ entité ↔ contrats), rattachement et détachement des services tiers et des contrats.
- **Registre d'informations TIC** (DORA, art. 28 § 3) : import guidé de contrats (CSV / Excel), contrats groupe proposés aux filiales et confirmés par elles, couverture des offres par contrat.

### 🧭 Gouvernance du risque

- **Appétence (RAS / RAD)** : déclaration d'appétence (seuils par catégorie, maturité visée) et tableau de bord (risques hors appétit, écarts de maturité, KRI en alerte) avec voyants
- **Tests de résilience opérationnelle numérique (DORA, art. 24 à 26)** : programme annuel, types de tests officiels, constats, fonctions critiques ou importantes, échéance TLPT, et **rapport sur le réexamen du cadre de gestion du risque lié aux TIC** (art. 6 § 5) en Word
- **Processus de cartographie des risques** : démarche expliquée étape par étape, éditable par la gouvernance, avec statut de revue de la cartographie

### 📊 Export & reporting

- Export **PDF** structuré multi-pages (synthèse executive, KPIs, ateliers, mesures, annexes méthodologiques)
- Export **Excel (.xlsx)** avec toutes les données tabulaires par onglet
- Export **JSON** (sauvegarde complète, réimportable) et **CSV** (données tabulaires)
- Import d'analyse depuis JSON ou CSV
- **Packs comités** (PDF) avec **bandeau « niveau de risque global »** (feux tricolores MAJEUR / MODÉRÉ / MINEUR) pour saisir le message d'un dossier en un coup d'œil

### 🗄️ Protection des données (DPO / RGPD)

- **Registre des activités de traitement (RoPA — RGPD art. 30)** : registre par organisation réservé au **DPO**, avec **contrôle de complétude** (finalité, catégories de personnes/données, destinataires, durée de conservation, mesures de sécurité, garanties de transfert hors UE)
- **Aide à la décision AIPD / PIA (art. 35)** : détection automatique des traitements nécessitant une analyse d'impact (données sensibles art. 9, surveillance systématique à grande échelle)
- **Traitements types à importer** ligne par ligne (registre type simplifié, 5 langues)

### 🤖 Registre IA — algorithmes et systèmes d'intelligence artificielle

Module activable par organisation (désactivé par défaut), réservé à la gouvernance (ADMIN, RSSI, Risk Manager, Conformité, DPO).

- Fiche par système : finalité, fournisseur, données utilisées (dont catégories particulières), aide à la décision ou décision automatisée, intervention humaine, contrôles des biais et de la dérive, **revue annuelle** (retard signalé), lien vers l'analyse de risques et l'AIPD.
- **Classement indicatif** au regard du **règlement (UE) 2024/1689** sur l'intelligence artificielle — haut risque probable (annexe III), obligations de transparence (art. 50) ou à qualifier — toujours présenté comme **à vérifier** par le juriste ou le DPO.
- **Systèmes types à importer** (assistant d'IA générative, agent conversationnel, présélection des candidatures, détection de fraude, évaluation de la solvabilité…), 5 langues.

### 🔌 Interopérabilité & API

- **API publique v1** (REST, authentification par clé — Bearer) : lecture du **registre de risques**, des **contrôles** et des **incidents** ; spécification **OpenAPI** intégrée
- **Import en masse** par API (registre de risques, contrôles), avec remontée des erreurs par ligne
- **Webhooks sortants** signés (HMAC) : notification d'un SI tiers (SOAR/SIEM/ITSM) lors d'événements (risque créé, incident déclaré…), avec ré-essais et garde anti-SSRF
- **SSO OIDC + SCIM** (voir *Sécurité*) pour brancher l'authentification et le provisioning sur l'annuaire de l'entreprise

### 🤖 Assistants IA (serveur MCP)

Un assistant IA (Claude, Codex, Mistral Vibe…) se connecte à ACRA par le **Model Context Protocol** avec une clé
d'organisation. Il **lit** le contexte, demande les **recommandations calculées par ACRA** (sans IA externe) et
**propose** ; **rien n'est écrit sans validation humaine** (menu *Propositions MCP*, avec les droits habituels de
chaque rôle). Désactivé par défaut : interrupteur d'instance (super-administrateur) et d'organisation (administrateur).

- **Lecture** : référentiels et exigences, taxonomie, exemples par secteur, sous-secteurs et patterns d'architecture,
  catalogue sectoriel, posture de risque, analyses et projets 360, régimes de déclaration d'incidents, champs DORA,
  tests de résilience
- **Recommandations** : risques et scénarios, plan de contrôle
- **Propositions** : projet 360 ; **nouvelle analyse** rédigée d'après une expression de besoins ou **reprise d'une
  analyse existante** (EBIOS RM, ISO/IEC 27005, ISO 31000, NIST SP 800-30) ; **PSSI** importée en référentiel de
  mesures, document de la bibliothèque et suivi de conformité ; risques (cotations brut / actuel / résiduel, mesures
  et plans), mesures, plans d'action, évaluations de conformité, import dans une analyse existante
- **Activité MCP** (administrateur) : clés MCP et leur état, appels et erreurs sur 30 jours, outils les plus appelés,
  propositions par clé, création d'une clé au seul droit `mcp` avec la commande de connexion, **révocation immédiate**
- Isolation stricte par organisation, journalisation de chaque appel (`MCP_TOOL_INVOKED`) et de chaque décision,
  120 appels par minute et par clé

```bash
claude mcp add --transport http acra https://<votre-instance>/api/mcp --header "Authorization: Bearer $ACRA_MCP_KEY"
```

Guide de connexion pour un assistant (clé, transport, outils, erreurs) : [`docs/mcp-clients.md`](docs/mcp-clients.md) ·
démonstration de bout en bout : [`docs/demo/mcp-projet-360.md`](docs/demo/mcp-projet-360.md).

### 🌐 UX & accessibilité

- Interface en **5 langues** : Français · English · Deutsch · Español · Italiano
- **Auto-save** à chaque modification (aucune perte de données)
- **Autocomplétion** des champs répétitifs (organisation, sources de risque, parties prenantes, mesures, valeurs métier, biens supports, entité) à partir des saisies déjà faites dans le périmètre — harmonise les libellés et réduit la re-frappe
- **Défauts intelligents** : organisation d'une nouvelle analyse pré-remplie ; **échéance des actions calculée selon leur priorité** (Critique / Majeure / Modérée), délais configurables par organisation ; référentiels du socle **pré-cochés selon le secteur**
- Tableau de bord avec KPIs, graphiques, alertes risques critiques, recherche globale
- Thème clair / sombre / automatique
- Conforme RGAA : navigation clavier, ARIA, contrastes accessibles

---

## 🎬 Démo

![Démo ACRA — l'accueil, le tableau de bord et les principaux modules](docs/screenshots/acra-demo.gif)

## 📸 Aperçu de l'interface

| | Thème clair | Thème sombre |
|---|---|---|
| **Page d'accueil** | ![](docs/screenshots/accueil-light.png) | ![](docs/screenshots/accueil-dark.png) |
| **Plans d'action** | ![](docs/screenshots/plans-action-light.png) | ![](docs/screenshots/plans-action-dark.png) |
| **Fiche d'une action (origines et ajustements)** | ![](docs/screenshots/plan-fiche-light.png) | ![](docs/screenshots/plan-fiche-dark.png) |
| **Feuille de route** | ![](docs/screenshots/plan-feuille-light.png) | ![](docs/screenshots/plan-feuille-dark.png) |
| **Tableau de bord** | ![](docs/screenshots/dashboard-light.png) | ![](docs/screenshots/dashboard-dark.png) |
| **Mes analyses** | ![](docs/screenshots/analyses-light.png) | ![](docs/screenshots/analyses-dark.png) |
| **Atelier 1 — Cadrage & socle** | ![](docs/screenshots/atelier1-light.png) | ![](docs/screenshots/atelier1-dark.png) |
| **Atelier 5 — Traitement du risque** | ![](docs/screenshots/atelier5-light.png) | ![](docs/screenshots/atelier5-dark.png) |
| **Cartographie des risques** | ![](docs/screenshots/risques-light.png) | ![](docs/screenshots/risques-dark.png) |
| **Atelier 3 — Cartographie de l'écosystème** | ![](docs/screenshots/ecosystem-radar-light.png) | ![](docs/screenshots/ecosystem-radar-dark.png) |
| **Projet 360** | ![](docs/screenshots/projet-360-light.png) | ![](docs/screenshots/projet-360-dark.png) |
| **Incidents & pertes** | ![](docs/screenshots/grc-incidents-light.png) | ![](docs/screenshots/grc-incidents-dark.png) |
| **Conformité** | ![](docs/screenshots/grc-conformite-light.png) | ![](docs/screenshots/grc-conformite-dark.png) |
| **Maturité** | ![](docs/screenshots/maturite-light.png) | ![](docs/screenshots/maturite-dark.png) |
| **Configuration (échelles & matrice)** | ![](docs/screenshots/configuration-light.png) | ![](docs/screenshots/configuration-dark.png) |
| **Administration** | ![](docs/screenshots/admin-light.png) | ![](docs/screenshots/admin-dark.png) |
| **Journal d'audit** | ![](docs/screenshots/admin-audit-light.png) | ![](docs/screenshots/admin-audit-dark.png) |

> 🆕 Voir aussi la **[cartographie de menace de l'écosystème](#️-cartographie-de-menace-de-lécosystème-atelier-3)** (radar de dangerosité des tiers) et le module **[Récupération](docs/screenshots/admin-recovery-light.png)** (corbeille 30 jours).

<details>
<summary>📐 Galerie côte à côte en grand format</summary>

### Tableau de bord
<img src="docs/screenshots/dashboard-light.png" width="49%"> <img src="docs/screenshots/dashboard-dark.png" width="49%">

### Atelier 1 — Cadrage & socle de sécurité
<img src="docs/screenshots/atelier1-light.png" width="49%"> <img src="docs/screenshots/atelier1-dark.png" width="49%">

### Atelier 5 — Traitement du risque
<img src="docs/screenshots/atelier5-light.png" width="49%"> <img src="docs/screenshots/atelier5-dark.png" width="49%">

### Cartographie des risques
<img src="docs/screenshots/risques-light.png" width="49%"> <img src="docs/screenshots/risques-dark.png" width="49%">

### Configuration — échelles & matrice
<img src="docs/screenshots/configuration-light.png" width="49%"> <img src="docs/screenshots/configuration-dark.png" width="49%">

</details>

---

## 🏛️ Module GRC — Gouvernance, Risques & Conformité

Au-delà de l'analyse de risques (EBIOS RM, ISO/IEC 27005, ISO 31000, NIST SP 800-30), ACRA embarque un **socle GRC complet** structuré selon le
modèle des **trois lignes de défense**, pensé pour les entités régulées (banque, assurance,
santé) et aligné sur **DORA**, **NIS2** et **ISO/IEC 27001/27002**. Chaque module est
activable par organisation ; la navigation bascule automatiquement en « mode GRC » dès
qu'un module de 2ᵉ/3ᵉ ligne est actif, avec cinq menus : **Pilotage**, **Gestion des risques**, **Registres** (risques, processus,
incidents, TIC, RGPD, IA), **Conformité** et **Réglementaire** (DORA, suivi régulateur, tests de
résilience, rapports) — un sixième, **Contrôle & audit**, apparaît si ces modules sont activés.

**Contenu sectoriel** : catalogues de processus, risques, contrôles-types, KRI et missions d'audit par secteur
(banque, assurance, mutuelle, santé, protection sociale, secteur public, industrie, défense, éducation, agricole,
immobilier, médias, tourisme, associations…) et par **pattern d'architecture de SI** (24 patterns : exposition,
zones, interconnexions, administration, postes), importables ligne par ligne avec leur provenance. L'administrateur
peut **réduire la liste des secteurs proposés** à son organisation.

> Les captures ci-dessous sont issues du **jeu de démonstration réaliste** (secteur bancaire),
> ancré sur des menaces publiques (ENISA Threat Landscape). Chargeable puis purgeable :
> `npm run db:seed:demo` / `npm run db:seed:demo:purge` (dans Docker : `docker compose exec app node .seed-runtime/seed-demo-realistic.cjs`, `--purge` pour le retirer).

### 📊 Pilotage GRC — cockpit consolidé

Vue de direction agrégeant, par sous-arbre d'organisations, la **posture de risque** et
l'avancement des plans d'action : registre (élevés/moyens/faibles), pertes nettes (LDC),
incidents ouverts, taux de conformité, anomalies de contrôle, constats critiques, appétit,
KRI et incidents **TIC majeurs DORA**. Génération en un clic des **dossiers de comité** et
du **rapport de contrôle interne** (PDF/PPTX).

<img src="docs/screenshots/grc-pilotage-light.png" width="49%"> <img src="docs/screenshots/grc-pilotage-dark.png" width="49%">

### 📚 Référentiels & exigences — conformité *prouvée*

Les **cadres livrés** (ISO 27001, NIST CSF/800-53, CIS, ANSSI, HDS, PCI-DSS, DORA,
IEC 62443, SOC 2, RGS, ReCyF…) et vos **référentiels propres** (PSSI, politiques internes)
déclinés en **points de contrôle contrôlables et auditables**. Une **politique de sécurité
par défaut** (socle DORA + ISO 27001/27002, avec ses missions) s'initialise en un clic.
La **couverture** de chaque exigence est **dérivée des contrôles réels** et des constats
d'audit — la conformité est *prouvée*, pas seulement déclarée.

<img src="docs/screenshots/grc-referentiels-light.png" width="49%"> <img src="docs/screenshots/grc-referentiels-dark.png" width="49%">

La **couverture dérivée** d'un référentiel : le statut de chaque exigence (conforme /
partiel / anomalie / non couvert) est calculé à partir des **contrôles réels** qui la
couvrent et des constats d'audit — ici la PSSI StarBank couverte par les contrôles permanents.

### 🚨 Incidents & pertes — reporting DORA (art. 19)

Déclaration en 1ʳᵉ ligne, qualification en 2ᵉ ligne, pertes en logique **LDC** (brut,
récupérations, net). Chaque incident est **classé automatiquement DORA** (mineur /
significatif / majeur) ; pour les incidents majeurs, les **échéances de notification
art. 19** (initiale / intermédiaire / finale) sont calculées et suivies, et le **registre
ITS** est exportable.

- **Déclarations** : un écran unique pour DORA (champs et listes de valeurs du glossaire officiel, compléments de l'annexe I du règlement d'exécution (UE) 2025/302, export Excel et JSON) et les autres régimes activés — NIS2, RGPD art. 33 (rubriques, export), CRA art. 14, SEC 8-K, NYDFS 500.17, HIPAA, régulateurs bancaires américains (36 h), FTC — avec délais en jours ou jours ouvrés, fiches d'information par régime et relances ; l'outil ne transmet rien à l'autorité.
- **Incidents types** (catalogue de 28 incidents cyber et non cyber, adapté aux secteurs de l'organisation) pour préremplir une déclaration ; un incident peut viser **plusieurs risques** du registre.
- **Suppression récupérable** : un incident supprimé reste restaurable à l'identique par un administrateur pendant 30 jours (traces d'audit et SIEM).

<img src="docs/screenshots/grc-incidents-light.png" width="49%"> <img src="docs/screenshots/grc-incidents-dark.png" width="49%">

### ✅ Contrôle permanent (N1/N2) & 🔎 Audit interne (3ᵉ ligne)

Bibliothèque de **contrôles permanents** rattachés à la maille (risque / processus /
exigence de référentiel), exécutés périodiquement, avec **efficacité observée** (boucle
RCSA) et **campagnes de contrôle N1**. En 3ᵉ ligne, l'**audit interne** planifie des
missions, formule des **constats** (criticité + recommandation) et suit leur résolution ;
les recommandations du **régulateur** (ACPR/BCE) sont suivies dans le même flux.

> 🚧 Modules **en cours d'enrichissement**, activables par l'administrateur : à évaluer avant un usage courant.

### 🛡️ Conformité & 🗂️ Bibliothèque documentaire

Suivi de la **conformité** par référentiel (heatmap multi-organisations, export **SoA**
CSV/PDF) et **bibliothèque documentaire** GRC (PSSI, stratégies, politiques) : dépôt
versionné, rattaché à un référentiel / risque / organisation, téléchargement authentifié.

<img src="docs/screenshots/grc-conformite-light.png" width="49%"> <img src="docs/screenshots/grc-conformite-dark.png" width="49%">

<img src="docs/screenshots/grc-documents-light.png" width="49%">

### 📄 Productions réglementaires prêtes à l'emploi

- **RAS** — Risk Appetite Statement (PDF)
- **SoA** — Statement of Applicability / déclaration d'applicabilité (PDF)
- **Packs de comité** — Risques / Conformité / Incidents (PDF)
- **Rapport annuel de contrôle interne** — 3 lignes de défense + volet résilience DORA (PDF **et PPTX**)
- **Registre DORA ITS** des incidents majeurs (art. 19) et **registre d'information des tiers TIC** (art. 28) — CSV
- **Cartographie des risques** (PDF)

---

## 🚀 Quick Start (Docker)

**Aucune installation locale de Node, npm ou Prisma n'est requise** : l'image Docker
embarque toutes les dépendances et le client Prisma, et applique les migrations
automatiquement au démarrage (service `migrator`).

```bash
git clone https://github.com/bdudout/acra.git
cd acra
make setup        # génère .env + secrets aléatoires (interactif)
docker compose up -d
```

> Pas de `make` ? Utilisez directement : `./scripts/setup.sh` (ou `npm run setup`).
> Installation automatisée / CI (aucune question posée) : `./scripts/setup.sh --auto`.
> **Windows** : voir la section [🪟 Windows](#-windows) (installeur de test en un double-clic, ou installation depuis le code avec WSL).

`setup.sh` génère pour vous des secrets forts (`NEXTAUTH_SECRET`, mot de passe
PostgreSQL, `SECRETS_ENCRYPTION_KEY`, clé des Server Functions
`NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, clé de chaînage du journal d'audit `AUDIT_CHAIN_KEY`)
et **ne régénère que les valeurs manquantes**
s'il est relancé (détails en section « Installation détaillée » ci-dessous).

**L'application est disponible sur http://localhost:3000.** En production, créer
l'administrateur initial depuis l'hôte ou le conteneur, avant toute exposition de
l'URL :

```bash
docker compose exec app node scripts/create-admin.mjs admin@example.com SUPER_ADMIN
```

Le script demande le mot de passe de façon masquée. Pour une automatisation non
interactive, fournir `ACRA_ADMIN_PASSWORD` via un gestionnaire de secrets.

L'inscription publique reste fermée par défaut. Même en démonstration, le premier
administrateur est créé par cette CLI ; `/auth/register` ne peut jamais l'amorcer.

Pour charger les données de démonstration (optionnel, jamais en production) :

```bash
docker compose exec app node .seed-runtime/seed.cjs
# Compte démo créé : admin@chu-metropole.fr / Acra@Admin2024!
# ⚠️ Tests uniquement — changez/supprimez ce compte avant toute mise en production
```

#### Jeu de démonstration réaliste (sectoriel) — chargeable puis **purgeable**

Un jeu de données réaliste, ancré sur les menaces publiques (ENISA Threat Landscape),
peut être chargé pour trois secteurs (banque, assurance, santé) : comptes par rôle,
politique de sécurité socle (DORA + ISO 27001), incidents classés DORA et **une
analyse EBIOS RM complète (5 ateliers) par secteur**.

```bash
docker compose exec app node .seed-runtime/seed-demo-realistic.cjs          # charger le jeu (crée les 3 organisations)
docker compose exec app node .seed-runtime/seed-demo-realistic.cjs --purge  # le retirer → repartir avec des données vides
```

La purge est **sûre et idempotente** : elle ne retire QUE les données de démonstration
(3 organisations sectorielles) et ne touche jamais vos données réelles. Exécutez-la
avant la mise en production pour démarrer sur une instance vierge.

---

## 🪟 Windows

**Tester la dernière version stable, sans rien compiler** : téléchargez
[`scripts/windows/Installer-ACRA.bat`](scripts/windows/Installer-ACRA.bat) (« Download raw file ») et double-cliquez
dessus. Il installe Docker Desktop si besoin, télécharge l'image publiée de la release, génère les secrets, crée un
compte administrateur de test et ouvre http://localhost:3000. Guide du testeur :
[docs/installation-windows-testeur.md](docs/installation-windows-testeur.md).

**Installer depuis le code source :**

| Prérequis | Pourquoi |
|---|---|
| Windows 10 22H2 ou 11, 64 bits, virtualisation activée dans le BIOS | Docker Desktop s'appuie sur WSL 2 |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) (moteur WSL 2) | base et application en conteneurs |
| Une distribution **WSL** (recommandé) ou [Git for Windows](https://git-scm.com/download/win) (Git Bash) | `scripts/setup.sh` et les scripts d'exploitation sont en bash ; `make` n'existe pas sous Windows |
| 8 Go de RAM sur le poste, dont 4 Go alloués à Docker | la construction de l'image (Next.js) demande à elle seule ≈ 2 Go |

```bash
# Dans un terminal WSL (ou Git Bash)
git clone https://github.com/bdudout/acra.git && cd acra
./scripts/setup.sh --auto
docker compose up -d
docker compose exec app node scripts/create-admin.mjs admin@example.com SUPER_ADMIN
```

Les fins de ligne des scripts sont imposées en LF par `.gitattributes` : un clone récent fonctionne sans réglage. Si
une ancienne copie affiche `$'\r': command not found`, clonez de nouveau ou lancez `sed -i 's/\r$//' scripts/*.sh`.

---

## 📦 Installation détaillée

### Prérequis

| Outil | Version minimale | Notes |
|-------|-----------------|-------|
| Docker Desktop | 4.x | ou Docker Engine + Compose v2 |
| Mémoire | 4 Go alloués à Docker (construction de l'image) | 8 Go sur le poste ; l'application seule tourne avec 1 Go |
| Ports libres | 3000 (et 5432, publié sur 127.0.0.1 seulement) | configurables dans `docker-compose.yml` |

> **Sans Docker** (développement local) : Node.js 20+ et PostgreSQL 14+ requis — voir [Développement local](#-développement-local).

---

### Étape 1 — Cloner le dépôt

```bash
git clone https://github.com/bdudout/acra.git
cd acra
```

---

### Étape 2 — Configurer l'environnement (automatisé)

Le script de setup crée le fichier `.env` et **génère des secrets forts**. Il est
**idempotent** : relancé, il conserve les valeurs déjà définies et ne complète que
ce qui manque.

```bash
./scripts/setup.sh          # interactif (demande l'URL publique)
# ou, sans aucune interaction (secrets aléatoires, URL par défaut) :
./scripts/setup.sh --auto
```

Le script renseigne automatiquement :

| Variable | Rôle | Généré par setup.sh |
|----------|------|:---:|
| `NEXTAUTH_SECRET` | Signature des sessions JWT | ✅ aléatoire (48 o) |
| `POSTGRES_PASSWORD` | Mot de passe PostgreSQL | ✅ aléatoire (32 car.) |
| `SECRETS_ENCRYPTION_KEY` | Chiffrement AES-256-GCM des secrets en base (OIDC, SMS, SMTP) | ✅ aléatoire (48 o) |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Clé des Server Functions de Next.js, lue à la construction de l'image : stable d'une construction à l'autre (précaution en mono-instance, obligatoire en multi-instance) | ✅ base64 de 32 octets, **jamais régénérée** (même avec `--force`) |
| `AUDIT_CHAIN_KEY` | Clé de chaînage du journal d'audit (HMAC-SHA256) : à conserver dans un coffre et à sauvegarder avec les secrets ; **ne jamais la changer** (les entrées déjà scellées deviendraient invérifiables). Absente en production : avertissement au démarrage | ✅ base64 de 32 octets, **jamais régénérée** (même avec `--force`) |
| `DATABASE_URL` | Connexion Prisma | ✅ dérivée des variables PostgreSQL |
| `POSTGRES_USER` / `POSTGRES_DB` | Identité de la base | `acra_user` / `acra_rm` |
| `NEXTAUTH_URL` | URL publique | demandée (défaut `http://localhost:3000`) |

> **Configuration manuelle** (alternative) : `cp .env.example .env` puis remplacez
> toutes les valeurs `CHANGEZ_MOI`. Générez un secret avec `openssl rand -base64 48`.
>
> ⚠️ **Production** : `NEXTAUTH_URL` doit être en **HTTPS**. Ne committez jamais `.env`
> (déjà dans `.gitignore`). Si `SECRETS_ENCRYPTION_KEY` change, les secrets déjà
> chiffrés en base devront être ressaisis dans l'interface d'administration.
>
> Le `.env` est écrit en permissions `600` ; l'ancien est sauvegardé (`.env.backup.<date>`)
> et les variables que le script ne gère pas (SMTP, démo…) sont conservées.
>
> **Multi-instance (haute disponibilité)** : `./scripts/setup.sh --profil ha` (ou `--profil ha --auto`
> avec les paramètres dans l'environnement) génère la clé des Server Functions et le mot de passe
> Redis, demande la base externe, le stockage S3 et Redis, **valide avant d'écrire**, puis vérifie
> par `docker compose … config`. Procédure complète : [docs/deploiement-haute-disponibilite.md § 6](docs/deploiement-haute-disponibilite.md#6-procédure-de-déploiement).

---

### Étape 3 — Démarrer les services

```bash
docker compose up -d
```

Docker lance 5 services :
- **`db`** — PostgreSQL 16 (port 5432, publié sur `127.0.0.1` seulement)
- **`migrator`** — exécute `prisma migrate deploy` au démarrage (s'arrête ensuite)
- **`app`** — Application Next.js (port 3000)
- **`scheduler`** — planifie les tâches périodiques `/api/cron/*` (voir ci-dessous)
- **`backup`** — sauvegardes PostgreSQL automatiques (rotation 7 jours)

#### Tâches planifiées

Le service **`scheduler`** appelle en interne (`http://app:3000`, sans exposition
réseau) les endpoints `/api/cron/*`, authentifiés par le jeton **`CRON_SECRET`**
(généré automatiquement par `scripts/setup.sh`). Cadence par défaut
(cf. [`scripts/scheduler.sh`](scripts/scheduler.sh), fuseau `TZ`, UTC par défaut) :

| Tâche | Endpoint | Cadence |
|-------|----------|---------|
| Snapshots de conformité (mode auto) | `conformite-snapshots` | quotidien 02:00 |
| Brouillons de rapports planifiés (1er–3 du mois) | `rapports-planifies` | quotidien 05:00 |
| Alertes DORA — e-mail **urgent** dédié aux RSSI et gestionnaires des risques : notification initiale dès qu'elle est due, rapport intermédiaire 24 h avant, rapport final 7 jours avant, et tout retard (DORA art. 19) ; une alerte par phase et par statut | `alertes-dora` | toutes les heures |
| Relances — **un seul e-mail de synthèse par personne**, toutes organisations confondues : questionnaires, préconisations et plans d'action (avant échéance, retard, puis mensuelle par défaut), recommandations d'audit, contrôles à exécuter, dérogations arrivant à expiration, contrats TIC (90 jours avant la fin), tests de résilience, KRI sans mesure, documents à revoir, campagnes de contrôle incomplètes, missions d'audit non démarrées, échéances d'analyse, invitations non acceptées, décisions en attente (préconisation ou recommandation à vérifier, analyse / projet 360 à approuver, dérogation en revue, risques résiduels à accepter). Les anciennes tâches `controles-echeances`, `audit-rappels` et `derogations-expiry` restent appelables : elles exécutent ce même passage, sans double envoi | `relances` | quotidien 06:00 |
| Récapitulatif « Mes actions » — un e-mail par personne, une section par organisation : actions dont elle est porteuse en retard ou à échéance proche, et validations qui l'attendent ; lien vers `/actions?mine=1` (connexion requise, aucun jeton ni pièce jointe). Fréquence du rapport « Mes actions » (hebdomadaire par défaut, réglable par l'ADMIN), horizon et plafond réglables, désactivable par chacun depuis son profil ; rien à signaler → pas d'e-mail | `recap-mes-actions` | quotidien 07:00 (envoi seulement quand il est dû) |
| Tableau de bord mensuel aux RSSI et gestionnaires des risques — un e-mail par personne, une section par organisation : indicateurs clés (risques majeurs ou critiques, risques hors appétit, plans d'action en retard, incidents et pertes du mois, contrôles, audit, préconisations, KRI, dérogations, décisions en attente) et points d'attention nommés. Inclut la synthèse des dérogations (`derogations-digest` reste un alias). Un seul envoi par mois | `tableau-bord-mensuel` | mensuel, le 1er à 08:00 |

> Sans `CRON_SECRET`, les endpoints répondent `503` et le `scheduler` reste inactif
> (aucune boucle de redémarrage). Les traitements sont **idempotents** : un double
> déclenchement éventuel est sans effet de bord. Pour un planificateur externe
> (cron système…), appelez les mêmes URL avec l'en-tête
> `Authorization: Bearer $CRON_SECRET`.

##### Variante cloud : GitHub Actions

Pour un déploiement sans sidecar (PaaS, serverless…), le workflow
[`.github/workflows/scheduled-tasks.yml`](.github/workflows/scheduled-tasks.yml)
assure les mêmes cadences en appelant l'instance déployée. Deux secrets de dépôt
suffisent (*Settings → Secrets and variables → Actions*) :

| Secret | Valeur |
|--------|--------|
| `ACRA_BASE_URL` | URL publique de l'instance, sans slash final (ex. `https://acra.mondomaine.fr`) |
| `CRON_SECRET` | le même jeton que celui configuré côté application |

Tant que ces secrets sont absents, le workflow se termine en succès sans rien
appeler. Chaque tâche est aussi déclenchable à la main (*Actions → Scheduled
tasks → Run workflow*), ce qui permet de valider la configuration immédiatement.

> **N'activez qu'une seule variante** — soit le service `scheduler`, soit ce
> workflow : sinon le digest mensuel partirait deux fois. La cadence de GitHub
> Actions est « best effort » (déclenchement parfois décalé, et suspendu après
> 60 jours d'inactivité du dépôt) ; pour une ponctualité stricte, gardez le sidecar.

Vérifier que tout est opérationnel :

```bash
docker compose ps
# Tous les services doivent être en status "running" (sauf migrator : "exited 0")

curl http://localhost:3000/api/health
# {"status":"ok","db":"connected","timestamp":"..."}
```

---

### Commandes utiles

```bash
# Voir les logs en temps réel
docker compose logs -f app

# Arrêter les services
docker compose down

# Arrêter ET supprimer les volumes (efface la base de données)
docker compose down -v

# Rebuild après modification du code
docker compose up -d --build

# Accéder à la base de données via psql (utilise les identifiants du conteneur)
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'

# Exécuter un seed de données de démonstration
docker compose exec app node .seed-runtime/seed.cjs

# Lancer les migrations manuellement
docker compose exec app npx prisma migrate deploy
```

---

### Mise à jour

Deux canaux :
- **stable** — dernière version validée (branche `stable`, alignée sur la dernière release publiée) ;
- **bêta** — dernière version validée + évolutions suivantes (branche `main`, version `x.y.z-beta.n`).

```bash
scripts/update.sh stable   # ou : scripts/update.sh beta
```

Le script refuse de s'exécuter s'il y a des modifications locales, sauvegarde la base
(`backups/`), met à jour le code en avance rapide uniquement, reconstruit, applique les
migrations et vérifie la santé ; en cas d'échec, il affiche la commande de retour arrière.
Équivalent manuel : `git checkout stable && git pull && docker compose up -d --build`.

**Bouton « Mettre à jour »** (Administration → Version) : une seule commande sur le
serveur, avec l'utilisateur qui pilote Docker :

```bash
scripts/update-agent.sh --install     # ajoute la tâche cron ; en production : --install -f docker-compose.yml -f docker-compose.production.yml
```

L'application ne lance aucune commande : elle dépose une demande que l'agent exécute
(sauvegarde, mise à jour, reconstruction, contrôle de santé). Désinstallation :
`scripts/update-agent.sh --uninstall`.

**Instance antérieure à la v1.0.3** (sans ces scripts) : une mise à jour manuelle, une
seule fois, puis le bouton et `scripts/update.sh` prennent le relais :

```bash
git fetch origin && git checkout stable && git pull   # ou rester sur main pour la bêta
scripts/update-agent.sh --install                      # facultatif : active le bouton
docker compose up -d --build
```

**Point de restauration et retour arrière automatique.** Avant toute modification, la mise à jour arrête l'application et crée un **point de restauration vérifié** (`scripts/acra-snapshot.sh` : base au format custom, documents, empreintes, clone de la base pour une restauration rapide). Si la migration, le démarrage ou le contrôle de santé échoue, le **retour arrière est automatique** (code, base, documents) et l'état est visible dans Administration → Version, qui liste aussi les points et propose **« Revenir à ce point »** (saisie de la version à confirmer). Variables : `ACRA_BACKUP_DIR`, `ACRA_SNAPSHOT_KEEP`, `ACRA_BACKUP_AGE_RECIPIENT` (chiffrement `age`), `ACRA_FAILED_DB_RETENTION_DAYS`. Espace disque nécessaire : ≈ 2 × la base + les documents. Procédure manuelle : `docs/runbook-exploitation.md` § 6.

---

### Sauvegarde et restauration

Les sauvegardes PostgreSQL sont automatisées dans `docker-compose.yml` (nombre de copies conservées : `BACKUP_KEEP`, 7 par défaut).
L'onglet **Administration → Version** planifie des **sauvegardes quotidiennes, hebdomadaires et mensuelles** (3 copies par défaut,
estimation de l'espace nécessaire), propose « Sauvegarder maintenant » et supervise la **sauvegarde externe** des points de
restauration (répertoire, commande ou stockage compatible S3) ; **Administration → Stockage** suit l'espace occupé et
libère le cache sans impact. Procédures : `docs/runbook-exploitation.md`.

```bash
# Sauvegarde manuelle
docker compose exec db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > backup_$(date +%Y%m%d).sql

# Restauration
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"' < backup_20240115.sql
```

---

## 🔧 Développement local

Pour contribuer ou personnaliser ACRA sans Docker :

### Prérequis

- **Node.js** 20+ (`node --version`)
- **PostgreSQL** 14+ (ou Docker pour la DB uniquement)
- **npm** 10+

### Installation

```bash
# 1. Cloner le dépôt
git clone https://github.com/bdudout/acra.git
cd acra

# 2. Installer les dépendances (génère aussi le client Prisma via postinstall)
npm install

# 3. Démarrer PostgreSQL via Docker (option la plus simple)
docker run -d --name acra-db \
  -e POSTGRES_USER=acra_user \
  -e POSTGRES_PASSWORD=acra_secret \
  -e POSTGRES_DB=acra_rm \
  -p 5432:5432 postgres:16-alpine

# 4. Configurer l'environnement (génère .env avec des secrets)
./scripts/setup.sh --auto
# En local sans Docker pour l'app, pointez la base sur localhost :
sed -i 's/@db:5432/@localhost:5432/' .env

# 5. Appliquer les migrations et générer le client Prisma
npx prisma migrate deploy
npx prisma generate

# 6. (Optionnel) Charger les données de démonstration
npx prisma db seed

# 7. Démarrer en mode développement (hot reload)
npm run dev
```

L'application est disponible sur **http://localhost:3000**

### Scripts disponibles

```bash
npm run dev          # Serveur de développement (hot reload)
npm run build        # Build de production
npm run start        # Serveur de production (après build)
npm run setup        # (Ré)génère le fichier .env (secrets manquants)
npm test             # Tests unitaires Vitest (run once)
npm run test:watch   # Tests en mode watch
npm run test:coverage # Rapport de couverture
npx tsc --noEmit     # Vérification TypeScript sans compilation
```

### Workflow TDD

> **TDD obligatoire** : chaque nouvelle fonctionnalité doit être accompagnée d'un test écrit *avant* l'implémentation. Voir [CONTRIBUTING.md](./CONTRIBUTING.md).

```bash
# 1. Écrire le test (il doit échouer)
# → src/__tests__/unit/lib/ma-feature.test.ts

# 2. Lancer en watch pour voir le rouge
npm run test:watch

# 3. Implémenter jusqu'au vert
# 4. Refactorer
```

---

## 🏗️ Architecture

```
ebios-rm/
├── src/
│   ├── app/                          # Pages Next.js (App Router)
│   │   ├── page.tsx                  # Landing page
│   │   ├── dashboard/                # Tableau de bord KPIs
│   │   ├── analyses/                 # Liste, création, détail
│   │   │   └── [id]/atelier/[num]/  # Les 5 ateliers EBIOS RM
│   │   ├── risques/                  # Vue globale des risques
│   │   ├── tiers/                     # Vue transverse des parties prenantes
│   │   ├── actions/                  # Plan d'action global (filtres)
│   │   ├── auth/                     # Login / Register / Reset
│   │   ├── admin/                    # Administration (ADMIN uniquement)
│   │   │   ├── users/                # Gestion des utilisateurs
│   │   │   ├── security/             # Politique MFA, SSO, mot de passe
│   │   │   ├── smtp/                 # Configuration SMTP
│   │   │   ├── audit/                # Journal d'audit
│   │   │   └── recovery/             # Récupération des analyses (corbeille 30 j)
│   │   ├── configuration/            # Échelles, matrice, référentiels, écosystème
│   │   └── profile/                  # Profil, langue, thème
│   │   └── api/                      # Routes API REST (Next.js)
│   ├── components/
│   │   ├── workshops/                # Atelier1.tsx → Atelier5.tsx
│   │   ├── Navbar.tsx                # Navigation principale + recherche
│   │   ├── RiskMatrix.tsx            # Matrice des risques interactive
│   │   ├── EcosystemRadar.tsx        # Radar de menace de l'écosystème (Atelier 3)
│   │   ├── MenaceFormulaDiagram.tsx  # Schéma HTML du calcul de la menace
│   │   ├── WorkshopProgress.tsx      # Barre de progression ateliers
│   │   ├── EbiosGuide.tsx            # Guide interactif EBIOS RM
│   │   ├── FrameworkControlsPanel.tsx # Panel mesures multi-référentiel
│   │   └── AnalysesChart.tsx         # Graphiques dashboard
│   └── lib/
│       ├── ebios-data.ts             # Bibliothèque EBIOS RM (suggestions)
│       ├── frameworks-data.ts        # Contrôles ISO 27001, NIST, CIS…
│       ├── ecosystem-radar.ts        # Géométrie + zones du radar (testé)
│       ├── ecosystem-echelles.ts     # Échelles configurables de dangerosité
│       ├── recovery.ts               # Rétention 30 j de la corbeille (testé)
│       ├── permissions.ts            # Matrice RBAC centralisée
│       ├── logger.ts                 # Logs structurés Winston + audit trail
│       ├── useAutoSave.ts            # Hook React auto-save
│       ├── password-policy.ts        # Validation politique mot de passe
│       ├── prisma.ts                 # Client Prisma singleton
│       └── i18n/                     # Traductions (fr/en/de/es/it)
├── prisma/
│   ├── schema.prisma                 # Modèle de données PostgreSQL
│   └── migrations/                   # Migrations SQL versionnées
├── src/__tests__/                    # Tests unitaires Vitest
├── docker-compose.yml
├── Dockerfile
└── .env.example
```

### Stack technique

| Couche | Technologie | Version |
|--------|-------------|---------|
| Framework | Next.js App Router (Server + Client Components) | 16 |
| Langage | TypeScript strict | 5 |
| Base de données | PostgreSQL | 16 |
| ORM | Prisma | 5 |
| Authentification | NextAuth.js (credentials + JWT) | 4 |
| UI | Tailwind CSS | 4 |
| Export PDF | @react-pdf/renderer (server-side) | — |
| Export Excel | ExcelJS | — |
| Tests | Vitest + Testing Library | — |
| Logs | Winston (JSON structuré) | — |
| Déploiement | Docker + Docker Compose | — |

---

## 🔒 Sécurité

### Mesures en place

- Mots de passe hashés **bcrypt** (coût 12)
- Sessions **JWT** signées (`NEXTAUTH_SECRET`)
- Middleware d'authentification Next.js sur toutes les routes protégées
- **Headers HTTP sécurité** : X-Frame-Options, CSP, X-Content-Type-Options, Referrer-Policy, HSTS
- Validation des entrées côté serveur : schémas **Zod** (authentification, politiques admin) et **sanitizers par allowlist** sur les ateliers et imports (anti mass-assignment, CWE-915)
- Isolation des données par utilisateur + RBAC par analyse + **suppression douce** (corbeille 30 j) au lieu d'un effacement immédiat
- **Piste d'audit complète** (table `AuditLog`) pour toutes les actions sensibles, exportable CSV
- Rate limiting sur les routes d'authentification
- **MFA** configurable avec fenêtre de sécurité (auto-désactivation si non confirmé sous 60 min)
- **SSO OIDC** configurable (SAML 2.0 est maintenu comme chantier séparé, non
  disponible comme mécanisme de connexion opérationnel)

### Checklist production

```bash
# 1. Générer tous les secrets (NEXTAUTH_SECRET, mot de passe PostgreSQL,
#    SECRETS_ENCRYPTION_KEY) en une commande — idempotent :
./scripts/setup.sh --auto

# 2. Définir l'URL publique HTTPS dans .env
#    NEXTAUTH_URL=https://acra.mondomaine.fr   (HTTPS obligatoire)

# 3. Placer derrière un reverse proxy HTTPS (Nginx, Caddy, Traefik + TLS)

# 4. Ne PAS charger le seed de démo en production. S'il l'a été par erreur :
#    connectez-vous sur /admin/users et supprimez/réinitialisez admin@chu-metropole.fr

# 5. Démarrer avec le profil de production et vérifier le health check
docker compose -f docker-compose.yml -f docker-compose.production.yml up -d --build
curl https://votre-domaine.com/api/health
# {"status":"ok","db":"connected",...}
```

> L'instance de production ne crée jamais de SUPER_ADMIN via une route publique.
> Utilisez `scripts/create-admin.mjs` depuis un accès local de confiance, puis
> vérifiez la connexion avant de rendre le reverse proxy accessible.

> Un audit de sécurité OWASP/WSTG complet a été conduit sur l'application. Voir le rapport dans [docs/](./docs/).

---

## 🏛️ Architecture sécurisée recommandée (bonnes pratiques ANSSI)

ACRA traite des données sensibles (analyses de risques, cartographie de l'écosystème). Le déploiement doit suivre les principes du **guide d'hygiène informatique de l'ANSSI** : cloisonnement, défense en profondeur, moindre privilège, authentification forte, journalisation.

### Vue d'ensemble — architecture de déploiement complète

Le schéma ci-dessous réunit les briques d'un déploiement de production : accès des utilisateurs et des **assistants IA (MCP)**, identité fédérée, **journalisation centralisée** vers le SIEM et **sauvegarde externe** vérifiée. Les cas 1 et 2 précisent ensuite l'exposition réseau.

```mermaid
flowchart LR
  subgraph EXT["Utilisateurs et outils"]
    U["Utilisateurs<br/>(navigateur)"]
    IA["Assistants IA<br/>locaux ou souverains<br/>(Claude, Codex, Mistral…)"]
    IDP["IdP d'entreprise<br/>SSO OIDC + MFA"]
  end
  subgraph ZONE["Zone ACRA cloisonnée"]
    RP["Reverse proxy TLS<br/>WAF, HSTS"]
    APP["ACRA (Next.js)<br/>RBAC 12 rôles,<br/>piste d'audit"]
    MCP["Serveur MCP<br/>/api/mcp"]
    API["API v1 + webhooks"]
    DB[("PostgreSQL<br/>réseau privé")]
    DOC[("Documents<br/>disque ou S3")]
    AG["Agent hôte<br/>sauvegardes planifiées,<br/>mises à jour"]
    BK[("Points de restauration<br/>chiffrés (age)")]
  end
  subgraph SOC["Exploitation et sécurité"]
    SIEM["SIEM<br/>Splunk HEC, Elastic,<br/>syslog-HTTP…"]
    OFF[("Sauvegarde externe<br/>dossier monté, commande<br/>ou stockage S3")]
    SOAR["SOAR / ITSM"]
  end
  U -->|HTTPS| RP --> APP
  IA -->|"HTTPS + clé « mcp »"| RP --> MCP
  IDP -.->|"OIDC · SCIM"| APP
  APP --- MCP
  APP --- API
  APP --> DB
  APP --> DOC
  APP -->|"événements d'audit JSON<br/>par catégorie"| SIEM
  API -->|"webhooks signés HMAC"| SOAR
  AG -->|"quotidien / hebdo / mensuel"| BK
  BK -->|"copie vérifiée"| OFF
```

**Assistants IA (MCP)** — ACRA n'embarque aucune IA. Un assistant se connecte au point `/api/mcp` avec une clé d'organisation au seul droit `mcp`, créée et **révocable** par l'administrateur (page *Activité MCP*). Il lit, s'appuie sur les recommandations calculées par ACRA et **propose** : rien n'est écrit sans validation humaine. Privilégier un modèle **local ou souverain** pour les données sensibles : les réponses des outils partent chez l'éditeur de l'assistant. Guide : [`docs/mcp-clients.md`](docs/mcp-clients.md).

**Journalisation centralisée** — chaque action sensible (connexions, comptes, configuration, exports, appels d'outils MCP, décisions sur les propositions) alimente la **piste d'audit** et peut être transférée au **SIEM** en JSON (Splunk HEC, Elastic, syslog-HTTP, webhook d'ingestion), **journal par journal** (authentification, comptes, configuration, données, gouvernance). Destinations limitées par liste blanche (`SIEM_ALLOWED_HOSTS`) ; journaux applicatifs structurés sur la sortie standard pour le collecteur de l'hôte.

**Sauvegarde externe** — l'agent hôte crée des **points de restauration** (base + documents), **chiffrés** (`ACRA_BACKUP_AGE_RECIPIENT`), selon une planification quotidienne, hebdomadaire et mensuelle, et avant chaque mise à jour (retour arrière automatique en cas d'échec). Chaque point est copié **hors du serveur** (`ACRA_OFFSITE_DRIVER` : `fs` dossier monté, `command` logiciel de sauvegarde d'entreprise, `s3` stockage compatible S3 via rclone), **relu et vérifié** ; un point non chiffré n'est jamais envoyé hors du serveur sans accord explicite. L'état (dernier envoi, retard, échec) est visible dans *Administration › Version*. Tester la restauration chaque trimestre (`scripts/acra-offsite.sh fetch`).

### Cas 1 — Hébergement interne *on-premises* (recommandé)

Hébergement **dans votre datacenter**, derrière un pare-feu, sans exposition directe sur Internet. C'est le scénario à privilégier pour les données les plus sensibles.

```mermaid
flowchart LR
  U["Postes internes<br/>(LAN / VPN)"] -->|HTTPS / TLS 1.2+| FW["Pare-feu + WAF"]
  subgraph DC["Datacenter interne — zone de confiance cloisonnée"]
    FW --> RP["Reverse proxy TLS<br/>Nginx / Caddy / Traefik<br/>HSTS, en-têtes sécurité"]
    RP --> APP["ACRA (Next.js)<br/>conteneur Docker"]
    IDP["IdP SSO<br/>OIDC<br/>+ MFA admins"] -.->|fédération| APP
    APP --> DB[("PostgreSQL<br/>réseau privé<br/>chiffré au repos")]
    APP --> BK[("Sauvegardes<br/>chiffrées, hors-ligne")]
    APP --> SIEM["Journaux / SIEM"]
  end
```

**Mesures clés :**
- Réseau **cloisonné** (VLAN dédié), application **non exposée** sur Internet ; accès via LAN ou **VPN**.
- **Pare-feu** + WAF en amont ; reverse proxy **TLS 1.2+** terminant le HTTPS (`NEXTAUTH_URL=https://…`), **HSTS** activé.
- **SSO OIDC** + **MFA obligatoire pour les administrateurs** (OTP e-mail/SMS).
- PostgreSQL **jamais exposé** publiquement, **chiffré au repos**, accès restreint à l'app.
- **Sauvegardes chiffrées** régulières et testées (cf. section Sauvegarde) ; secrets via coffre (`SECRETS_ENCRYPTION_KEY`).
- **Journalisation** centralisée (piste d'audit ACRA + logs Winston → SIEM) ; revue d'accès périodique.

### Cas 2 — Hébergement externe *PaaS / IaaS* (cloud)

Si l'hébergement se fait sur un cloud externe (IaaS/PaaS), **réduisez la surface d'exposition** et renforcez l'authentification pour **tous** les comptes.

```mermaid
flowchart LR
  U["Utilisateurs"] -->|"VPN SSL **ou** liste blanche d'IP"| GW["Passerelle<br/>WAF + TLS"]
  subgraph CL["Cloud PaaS / IaaS — zone exposée"]
    GW --> APP["ACRA conteneurisé"]
    IDP["IdP SSO + MFA<br/>pour TOUS les comptes"] -.->|fédération| APP
    APP --> DB[("PostgreSQL managé<br/>accès privé, chiffré")]
    APP --> SIEM["Journaux exportés<br/>vers SIEM"]
  end
```

**Mesures clés (en plus du cas 1) :**
- Accès restreint par **liste blanche d'adresses IP** **ou** **VPN SSL** — pas d'accès public ouvert.
- **SSO + MFA pour TOUS les utilisateurs** (pas seulement les admins).
- Base de données **managée en réseau privé** (jamais d'IP publique), chiffrement en transit et au repos.
- Secrets dans un **coffre managé** (KMS / Secrets Manager) ; rotation régulière.
- Journaux exportés vers un **SIEM** ; alerting sur les événements sensibles (connexions, exports, suppressions).

> **Important — compose fourni :** `docker-compose.yml` publie `5432` sur
> `127.0.0.1` seulement, pour le développement local et l'exploitation depuis l'hôte ;
> la base n'est pas joignable depuis le réseau. En production, retirez cette
> publication si elle n'est pas nécessaire : le réseau interne Docker permet toujours
> à l'application de joindre `db:5432` sans publication de port.
>
> Le fichier `docker-compose.production.yml` applique ce durcissement : PostgreSQL
> n'est pas publié et ACRA écoute uniquement sur `127.0.0.1:3000` pour un reverse
> proxy TLS exécuté sur l'hôte. Il nécessite Docker Compose 2.24.4 ou plus récent.

### Ce qu'ACRA fournit pour appliquer ces bonnes pratiques

| Bonne pratique ANSSI | Fonctionnalité ACRA |
|---|---|
| Authentification forte | **MFA** OTP e-mail/SMS, périmètre `ALL` ou `ADMIN_ONLY` |
| Identité fédérée | **SSO OIDC** avec provisioning auto (SAML : chantier séparé) |
| Moindre privilège | **RBAC** 12 rôles (3 lignes de défense) + partage par analyse |
| Traçabilité | **Piste d'audit** complète, exportable CSV |
| Journalisation centralisée | Transfert **SIEM** journal par journal, liste blanche des destinations |
| Sauvegarde hors site | Points de restauration **chiffrés**, copie externe **vérifiée** (dossier, commande, S3) |
| IA maîtrisée | Aucune IA embarquée ; **MCP** : clé dédiée révocable, validation humaine, appels journalisés |
| Confidentialité en transit | HTTPS imposé + **en-têtes de sécurité** (CSP, HSTS, X-Frame-Options…) |
| Protection des secrets | Secrets chiffrés (`SECRETS_ENCRYPTION_KEY`), bcrypt (coût 12) |
| Réversibilité / anti-erreur | **Corbeille 30 jours** (suppression douce + récupération admin) |
| Robustesse des entrées | Zod + **sanitizers par allowlist** (anti mass-assignment) |

---

## 📖 Les 5 ateliers EBIOS RM

| # | Atelier | Description |
|---|---------|-------------|
| **A1** | Cadrage et socle de sécurité | Périmètre, missions, valeurs métier (critères DICT), biens supports, événements redoutés, référentiels de sécurité |
| **A2** | Sources de risque | Identification des attaquants, objectifs visés (couples SR/OV), niveaux de pertinence P1/P2 |
| **A3** | Scénarios stratégiques | Écosystème, **cartographie de menace des parties prenantes** (radar de dangerosité), chemins d'attaque, mesures de sécurité de l'écosystème |
| **A4** | Scénarios opérationnels | Actions techniques des attaquants, vraisemblance, liens MITRE ATT&CK |
| **A5** | Traitement du risque | Stratégies de traitement (réduction, transfert, refus, acceptation), mesures par référentiel, risques résiduels, plan d'action |

> **⚡ Méthode Flash (Club EBIOS)** : parcours rapide A1 → A2 → A3 → A4 → A5 disponible depuis le dashboard. Conformément à la démarche « Flash » du Club EBIOS, tous les ateliers sont déroulés en une seule passe en capitalisant sur les exemples et le socle de sécurité, en se concentrant sur les scénarios les plus pertinents (≈ 5 max). L'échelle et la matrice restent celles configurées par l'administrateur. Idéal pour une première analyse ou un contexte contraint.

---

## 🗺️ Cartographie de menace de l'écosystème (Atelier 3)

ACRA implémente la **fiche méthode 5 de l'ANSSI / Club EBIOS** (« construire l'estimation de la dangerosité des parties prenantes ») pour prioriser les tiers de l'écosystème : fournisseurs, prestataires, clients, partenaires, régulateurs.

Le niveau de menace d'un tiers se calcule à partir de **4 sous-critères** cotés sur des échelles qualitatives :

```text
                Dépendance × Pénétration            (exposition, ↑ menace)
menace  =  ───────────────────────────────────
                Maturité cyber × Confiance           (fiabilité, ↓ menace)
```

Les tiers sont positionnés sur un **radar polaire** : plus un point est proche du centre, plus la menace est élevée. Trois zones d'**égale largeur** — danger / contrôle / veille — guident la priorisation (les tiers en danger ou contrôle sont *critiques* et entrent dans les scénarios stratégiques).

| Radar de menace | Schéma de calcul (aide intégrée) |
|---|---|
| ![Radar de menace de l'écosystème](docs/screenshots/ecosystem-radar-light.png) | ![Calcul du niveau de menace](docs/screenshots/ecosystem-formula-light.png) |

**Lecture du radar :**

- **Couleur** du point = fiabilité cyber (rouge faible → vert forte)
- **Taille** du point = exposition (plus gros = plus exposé)
- **Anneaux** = zones de menace (danger orange · contrôle jaune · veille vert)
- **★** = tiers marqué *critique* (manuel)
- **Libellé** = nom court éditable (clic ou **double-clic** sur le point) ou réf `T1, T2…`
- Survol d'un point → détail des 4 sous-critères, exposition/fiabilité et menace (info-bulle au-dessus des points)
- **Export PNG / SVG** du radar depuis son en-tête

**Tiers de rang 2 / 3 (profondeur d'écosystème)** — conformément à la fiche méthode 5 du Club EBIOS, un tiers critique peut être décomposé en **parties prenantes connexes** (ex. l'hébergeur d'un prestataire, le sous-traitant d'un partenaire). ACRA gère trois rangs de profondeur :

- depuis un tiers critique, le bouton **« + PP connexe »** ajoute une partie prenante de **rang 2**, elle-même décomposable en **rang 3** ;
- sur le radar, une case **« Rangs 2/3 »** affiche ces tiers connexes (masqués par défaut), atténués et **reliés à leur tiers parent par un trait pointillé**, avec évitement automatique des chevauchements de points et de libellés ;
- la synthèse exécutive (PDF) reste centrée sur les tiers de rang 1 pour la lisibilité.

**Échelles configurables** — chaque niveau des 4 critères (1→4 par défaut) est renommable dans `Configuration → Écosystème`, avec ajout/suppression de niveaux (réservé ADMIN). Le calcul du radar s'adapte automatiquement à l'échelle.

![Échelles de dangerosité configurables](docs/screenshots/ecosystem-scales-light.png)

**Vue Tiers transverse** — la page **Tiers** agrège les parties prenantes de **toutes** les analyses, filtrables par zone et par criticité (★), pour une gestion des tiers (*third-party management*) à l'échelle de l'organisation. Un même tiers peut y apparaître plusieurs fois (sa dangerosité dépend du périmètre analysé).

![Vue transverse des tiers](docs/screenshots/tiers-light.png)

Le radar, les étoiles de criticité et le tableau des parties prenantes (4 sous-critères + colonne *Critique*) sont également présents dans l'**export PDF**.

---

## 🧭 Guidage sectoriel & conformité

ACRA adapte la démarche au **contexte réglementaire et sectoriel** de l'organisation, sans jamais l'imposer.

**Exemples adaptés au secteur** — le secteur choisi au cadrage (et, pour les secteurs réglementés, un **sous-secteur**) alimente des bibliothèques d'exemples métier ciblés dans les ateliers 1 à 3 (valeurs métier, biens supports, événements redoutés, sources de risque, scénarios, parties prenantes). **16 familles** couvrent les 20 secteurs : santé, banque/finance, industrie & énergie (dont **ENR** : éolien/PV/BESS), transport, télécom, administration, agroalimentaire, immobilier/BTP, médias, tourisme, associations/ESS, juridique, numérique, éducation/recherche, commerce, défense. Les **sous-secteurs** affinent encore le contenu : un notaire ne voit pas les exemples propres aux avocats, le ferroviaire diffère de l'aérien, la construction/BTP de l'agence immobilière.

**Recommandation de référentiels** — le secteur, la **taille de l'organisation** (TPE/PME/ETI-GE) et le sous-secteur orientent les référentiels recommandés (ex. Banque → DORA, Santé → HDS, Industrie/Énergie → IEC 62443, Administration → RGS, éditeur logiciel → NIST SSDF/SOC 2). DORA n'est proposé qu'aux entités financières réglementées (pas à une TPE fintech pré-agrément).

**Module Conformité (optionnel, activable par organisation)**

- **Qualification** activée par défaut pour toute méthode d’analyse : criticité, données personnelles, exposition, RSSI interne… produisent des orientations et une sélection explicite de risques pré-cotés à importer ; le catalogue de règles cyber est administrable par organisation et extensible aux risques projet, opérationnels et fraude ;
- **Statut réglementaire** : détection proactive du régime **NIS2** (entité *essentielle* / *importante* selon le secteur), marqueurs **OSE / EEI / OIV** avec sélection de la **filière OIV** (12 filières SAIV), signalement du **cumul OIV (LPM) + EEI (NIS2)** et du fait que **DORA prime sur NIS2** pour la finance ;
- **Préparation NIS 2** (France, option par organisation) : statut suggéré en quatre questions au plus puis confirmé, six étapes, évaluation ReCyF v2.5 de l'ANSSI (version de travail) ou référentiel déjà suivi, écarts reliés au plan d'action. Aide indicative : les décrets d'application sont attendus ;
- **obligations contextualisées** (enregistrement, notification d'incident au CSIRT/ANSSI — ou au **CERT Santé/ANS** pour la santé, exercice de crise SIIV…) ;
- **classification de l'information** (marqueur **IGI-1300** : NP / DR / Secret / Très Secret) ;
- **alerte RGPD art. 9** en présence de données sensibles ;
- **notes de valorisation** du rapport : documentation du risque ICT (**DORA art. 8**), pièce d'un dossier d'**homologation SSI** (PSSIE / RGS / IGI 1300), évaluation **ORSA** (Solvabilité II) pour l'assurance ;
- couverture **NIS2 Art. 21** du référentiel de mesures choisi.

**IA générative** — les risques émergents liés à l'IA générative (deepfakes, hameçonnage assisté, fuite de données via « Shadow AI », *prompt injection*) figurent dans les exemples par défaut, tous secteurs.

> Ces éléments sont **documentaires et non bloquants** : ils guident et alertent, mais l'analyste reste libre de ses choix.

---

## 🏢 Multi-organisation (hiérarchique)

ACRA gère **plusieurs organisations dans une seule instance**, organisées en **arbre** (chemin matérialisé). Une seule installation couvre quatre cas d'usage :

| Cas d'usage | Mécanisme |
|---|---|
| **Cabinet de conseil** servant plusieurs clients | Organisations **racines isolées** ; le consultant est **membre de plusieurs** organisations, avec un rôle propre dans chacune |
| **Grand groupe** (entité + groupe) | **Hiérarchie** ; le RSSI d'entité a une vision *entité*, le RSSI groupe une **vision consolidée** du sous-arbre |
| **Entreprise multi-sites / multi-pays** | Hiérarchie société → sites |
| **Filiales et sous-filiales** | Arbre de **profondeur quelconque** |

**Appartenances & portée** — chaque membre a un rôle **par organisation** et une portée `NODE` (cette organisation) ou `SUBTREE` (organisation + descendants, pour la vision consolidée). L'**isolation** est centralisée : toutes les vues filtrent les analyses sur le périmètre de l'organisation **active** (sélecteur d'organisation dans l'en-tête).

**Vue consolidée** — lorsqu'un périmètre couvre plusieurs organisations (RSSI groupe), le tableau de bord, les risques et les tiers indiquent l'**entité d'origine** de chaque élément.

**Configuration par organisation** — chaque organisation peut avoir ses propres échelles d'écosystème, exemples, référentiels et options ; une organisation sans valeur **hérite** de ses ancêtres, puis des défauts.

**Échelles de risque** — réglage d'instance modifiable par le super-administrateur :
- **Communes (mode groupe)** : même échelle gravité/vraisemblance/matrice pour tous ;
- **Par organisation (mode consultant)** : chaque organisation définit ses propres échelles.

**Rôles** — un rôle d'instance **`SUPER_ADMIN`** gère les organisations et traverse tous les périmètres ; l'`ADMIN` devient administrateur d'une organisation. Le 1ᵉʳ compte d'une nouvelle installation est SUPER_ADMIN ; sur une instance existante, le plus ancien administrateur est promu automatiquement au premier démarrage. Un super-administrateur peut promouvoir d'autres comptes (au moins un super-administrateur est toujours préservé).

**Logos** — chaque organisation reçoit par défaut un **logo généré automatiquement** (dégradé déterministe + monogramme), affiché dans le sélecteur d'organisation et l'administration.

Administration : `Admin → Organisations` (réservé au super-administrateur) — arbre, création d'organisations, gestion des appartenances, mode des échelles.

---

## 🌐 Internationalisation

L'interface est disponible en **5 langues**, sélectionnable à tout moment dans le profil :

| Code | Langue | Complétude |
|------|--------|-----------|
| `fr` | Français | ✅ 100% (référence) |
| `en` | English | ✅ 100% |
| `de` | Deutsch | ✅ 100% |
| `es` | Español | ✅ 100% |
| `it` | Italiano | ✅ 100% |

Pour ajouter une langue, copier `src/lib/i18n/fr.ts`, traduire toutes les clés et enregistrer le fichier avec le code ISO 639-1 correspondant. TypeScript vérifiera automatiquement que toutes les clés sont présentes.

---

## 👥 Rôles utilisateurs (RBAC)

| Rôle | Créer analyse | Modifier | Approuver | Admin |
|------|:---:|:---:|:---:|:---:|
| `SUPER_ADMIN` | ✅ | ✅ toutes organisations | ✅ | ✅ instance + organisations |
| `ADMIN` | ✅ | ✅ toutes (de son organisation) | ✅ | ✅ son organisation |
| `RSSI` | ✅ | ✅ siennes + partagées | ✅ | ❌ |
| `RISK_MANAGER` | ✅ | ✅ siennes + partagées | ✅ | ❌ |
| `DIRECTION_METIER` | ❌ | ❌ (lecture) | ❌ | ❌ — *accepte les risques résiduels* |
| `ANALYSTE` | ✅ | ✅ siennes + partagées | ❌ | ❌ |
| `LECTEUR` | ❌ | ❌ | ❌ | ❌ |

**Rôles GRC / 3 lignes de défense** (lecture globale du dispositif + écriture sur leur module) :

| Rôle | Périmètre |
|------|-----------|
| `CONTROLEUR` | Contrôle permanent (1ʳᵉ/2ᵉ ligne) — exécution & définition des contrôles |
| `CONFORMITE` | 2ᵉ ligne — conformité, dérogations, campagnes RCSA |
| `DPO` | Protection des données — **registre des traitements RoPA (RGPD art. 30)** |
| `AUDITEUR` | 3ᵉ ligne — audit interne (missions, constats, recommandations) |
| `METIER` | Opérationnel 1ʳᵉ ligne — déclaration d'incidents, exécution de contrôles |

En **multi-organisation**, le rôle est porté **par organisation** (un même compte peut être ADMIN d'un client et ANALYSTE d'un autre) et limité au périmètre de l'organisation active. Les accès peuvent également être accordés **analyse par analyse** (partage ponctuel avec n'importe quel utilisateur).

---

## 💾 Espace disque (Docker)

```bash
make docker-usage   # ventilation de l'espace utilisé par Docker (docker system df -v)
make docker-clean   # confirmation, puis : conteneurs arrêtés du projet, images orphelines, cache de build au-delà de 5 Go
make rebuild        # reconstruction sans cache (make build utilise le cache)
```

`make docker-clean` ne supprime **jamais** de volume (base de données, documents, sauvegardes). Les journaux des
conteneurs sont plafonnés à 3 × 10 Mo par service, et une mise à jour réussie supprime les images ACRA antérieures à
la version précédente (conservée pour un retour arrière rapide).

## 🛠️ Dépannage

### L'application ne démarre pas

```bash
# Vérifier l'état des conteneurs
docker compose ps

# Voir les logs détaillés
docker compose logs app
docker compose logs migrator

# Vérifier que les ports sont libres
lsof -i :3000
lsof -i :5432
```

### Erreur de migration Prisma

```bash
# Forcer la régénération des migrations
docker compose exec app npx prisma migrate resolve --applied "nom_migration"
docker compose exec app npx prisma migrate deploy
```

### Problème de connexion à la base de données

```bash
# Vérifier la connectivité
docker compose exec app npx prisma db execute --stdin <<< "SELECT 1;"

# Vérifier la variable DATABASE_URL dans .env
docker compose exec app env | grep DATABASE
```

### Réinitialiser complètement l'application

```bash
# ⚠️ Efface toutes les données
docker compose down -v
docker compose up -d
```

---

## 💡 Proposer une fonctionnalité ou signaler un problème

Vos retours orientent la feuille de route d'ACRA. Sur GitHub, ouvrez une [issue](https://github.com/bdudout/acra/issues/new/choose) :

- **💡 Proposer une fonctionnalité** : le besoin métier, qui l'utiliserait (RSSI, DPO, contrôleur…), et le résultat attendu ;
- **🐞 Signaler un problème** : les étapes pour le reproduire, ce qui était attendu, la version d'ACRA et le navigateur.

Avant d'ouvrir une issue, un coup d'œil aux [issues existantes](https://github.com/bdudout/acra/issues) évite les doublons — un 👍 sur une issue existante aide à prioriser.
**Vulnérabilité de sécurité** : ne pas ouvrir d'issue publique, suivre [SECURITY.md](./SECURITY.md).
Aucune donnée réelle (analyse de risques, nom d'organisation, données personnelles) dans une issue.

---

## 🤝 Contributing

Voir [CONTRIBUTING.md](./CONTRIBUTING.md) pour le guide complet.

**TL;DR :**
1. Forker le dépôt et créer une branche `feature/ma-feature`
2. Écrire les tests d'abord (**TDD obligatoire** — voir CLAUDE.md)
3. Implémenter et vérifier que `npm test` passe en vert
4. Ajouter les traductions dans les **5 fichiers i18n** si des chaînes UI sont ajoutées
5. Lancer `npx tsc --noEmit` — zéro erreur TypeScript
6. Ouvrir une Pull Request avec une description claire

---

## 📄 Licence

MIT — voir [LICENSE](./LICENSE)

La méthode EBIOS RM est développée et maintenue par l'[ANSSI](https://cyber.gouv.fr/securisation/analyse-des-risques/methode-ebios-rm/). Cette application n'est pas affiliée à l'ANSSI.
