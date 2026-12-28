/**
 * navigation.ts — modèle de navigation principal (logique pure, testable sans DB).
 *
 * UNE seule disposition, quels que soient les modules actifs : Pilotage, Gestion des risques, Registres, Contrôle & audit,
 * Conformité, Réglementaire. Activer un module ajoute une entrée dans son menu, sans déplacer les autres. Une entrée seule
 * dans son menu rejoint un menu voisin (pas de bouton isolé), sauf « Conformité ».
 *
 * Le composant `Navbar` se contente de rendre les `entries` (liens ou groupes).
 *
 * ⚠️ Règle d'or : le GATING (qui voit quoi) reste identique au comportement
 * historique — on ne change que la DISPOSITION, jamais les droits.
 */
import { isAdminRole, peutLireConformite, hasGlobalReadDispositif, canManageRopa, peutLireRegistreIa, type UserRole } from './permissions'
import { accesEcranSoa } from './soa-acces'

/** État effectif des modules GRC optionnels (renvoyé par /api/modules). */
export interface NavModules {
  registre: boolean
  incidents: boolean
  controles: boolean
  audit: boolean
  kri: boolean
  reglementaire: boolean
  profilsOperationnels: boolean
  /** Module « Projets 360 » (onglet Projets). */
  projets?: boolean
  /** Homologation de sécurité des systèmes d'information. */
  homologations?: boolean
  /** Revues d'habilitations (recertification). */
  recertification?: boolean
  /** Registre des algorithmes et systèmes d'IA. */
  registreIa?: boolean
  /** Campagnes RCSA (avec le registre des risques). */
  campagnesRcsa?: boolean
  /** Appétence au risque (RAS / RAD). */
  appetence?: boolean
  /** Rapports GRC (éditions figées). */
  rapportsGrc?: boolean
  /** Écran des rapports accessible (lib/rapport-model.accesModuleRapports : Rapports GRC ou arrêté réglementaire, D14d). */
  rapportsAccessibles?: boolean
  /** Stratégie cyber / IT / résilience. */
  strategie?: boolean
  /** Option d'organisation `soaLectureSeuleActive` : Lecteur et Métier accèdent à la SoA (lib/soa-acces.accesEcranSoa). */
  soaLectureSeule?: boolean
  /** Préparation NIS 2 : option active ET organisation susceptible d'être concernée (lib/nis2-preparation.lienNis2Pertinent). */
  nis2?: boolean
  /** Rôle EFFECTIF dans l'organisation active (affichage du menu seulement) ; absent tant que /api/modules n'a pas répondu. */
  role?: UserRole
}

/** Clé d'un lien de navigation (dashboard, analyses, risques, actions…). */
export type NavKey =
  | 'dashboard' | 'analyses' | 'risques' | 'tiers' | 'actions' | 'plansActions'
  | 'conformite' | 'referentiels' | 'documents' | 'derogations'
  | 'registre' | 'campagnes' | 'cartographie' | 'pilotage' | 'processus'
  | 'incidents' | 'controles' | 'campagnesControle' | 'questionnaires' | 'audit' | 'kri'
  | 'reglementaire' | 'registreTic' | 'suiviRegulateur' | 'ropa' | 'profilsOperationnels' | 'appetence' | 'testsResilience' | 'projets' | 'rapports' | 'programme' | 'strategie'
  | 'homologations' | 'registreIa' | 'nis2'
  // « recertification » (revues d'habilitations) : pas de clé de navigation tant que le module n'a pas d'écran (lot P5 hors périmètre).

/** Identifiant d'un groupe déroulant (→ libellé i18n résolu par le composant). */
export type NavGroupId = 'pilotage' | 'analyses' | 'registre' | 'controleAudit' | 'conformite' | 'reglementaire'

/** Une entrée de barre : soit un lien direct, soit un groupe déroulant. */
export type NavEntry =
  | { kind: 'link'; key: NavKey }
  | { kind: 'group'; id: NavGroupId; items: NavKey[] }

/** Modèle de navigation résolu : menus et liens visibles, dans l'ordre de la barre. */
export interface NavModel {
  entries: NavEntry[]
}

/** « Gestion des risques » : analyses, puis Projets 360 si le module est actif, risques des analyses et tiers. */
const coeur = (modules: NavModules): NavKey[] => ['analyses', ...(modules.projets ? ['projets' as const] : []), 'risques', 'tiers']

/** Construit le modèle de navigation (groupes/liens visibles) selon le rôle et les modules GRC actifs de l'organisation. */
export function buildNav(role: UserRole, modules: NavModules): NavModel {
  const isAdmin = isAdminRole(role)
  // 1ʳᵉ ligne « pure » : LECTEUR (lecture seule) et METIER (opérationnel) ne gèrent
  // pas les modules 2ᵉ/3ᵉ ligne — ils ne voient que la déclaration d'incident.
  const firstLineOnly = role === 'LECTEUR' || role === 'METIER'
  const canGovern = isAdmin || role === 'RSSI' || role === 'RISK_MANAGER' || role === 'CONFORMITE' || role === 'DPO'
  const canDerog = canGovern || role === 'DIRECTION_METIER'
  // Pilotage (cockpit de lecture consolidée) : tous les rôles à lecture globale du
  // dispositif — dont CONTROLEUR et AUDITEUR, que l'API /grc/rollup sert déjà (#126).
  const canPilotage = hasGlobalReadDispositif(role)

  // Gouvernance.
  const gouvernance: NavKey[] = []
  // Conformité : gouvernance et analyste (lecture du tableau de bord) ; Lecteur et Métier seulement si l'organisation
  // leur ouvre la SoA (écran restreint aux téléchargements, accesEcranSoa) ; référentiels et documents : gouvernance.
  if (accesEcranSoa(role, { soaLectureSeuleActive: !!modules.soaLectureSeule })) gouvernance.push('conformite')
  // Préparation NIS 2 : mêmes lecteurs que l'écran Conformité complet.
  if (modules.nis2 && peutLireConformite(role)) gouvernance.push('nis2')
  if (canGovern) gouvernance.push('referentiels', 'documents')
  if (modules.profilsOperationnels && canGovern) gouvernance.push('profilsOperationnels')
  if (canDerog) gouvernance.push('derogations')
  // Homologation : préparée par la gouvernance, décidée par l'autorité (direction métier).
  if (modules.homologations && (canGovern || role === 'DIRECTION_METIER')) gouvernance.push('homologations')
  // Registre IA : dans « Registres ». Lecture aussi pour le contrôle permanent et l'audit interne (peutLireRegistreIa).
  const registreIa = !!modules.registreIa && peutLireRegistreIa(role)
  // Revues d'habilitations (recertification) : masquées tant que le module n'a pas d'écran (lot P5 non livré).
  // Registre RoPA (RGPD art. 30) — réservé au DPO (+ ADMIN).
  if (canManageRopa(role)) gouvernance.push('ropa')

  // Cockpit GRC : seulement avec un module à consolider (les incidents seuls n'en font pas partie). Rapports : idem, ou incidents.
  const dispositif = modules.registre || modules.controles || modules.audit || modules.kri || modules.reglementaire || modules.profilsOperationnels

  // 1. Pilotage : tableau de bord, plan d'action unique (là où aboutissent risques, conformité et incidents) et cockpit GRC.
  const pilotage: NavKey[] = ['dashboard', 'actions']
  if (canPilotage && dispositif) pilotage.push('pilotage')
  // Stratégie cyber / IT / résilience : même lecture que le cockpit (peutVoirStrategie = lecture globale du dispositif).
  if (canPilotage && modules.strategie) pilotage.push('strategie')
  // Appétence (RAS / RAD) : dès qu'une de ses sources existe (registre, KRI, maturité).
  if (canPilotage && modules.appetence && (modules.registre || modules.kri || modules.profilsOperationnels)) pilotage.push('appetence')
  // Même parcours métier : les KRI alimentent le RAD. Le droit reste identique
  // à celui qu'ils avaient dans Contrôle & audit (module actif, hors 1ʳᵉ ligne).
  if (modules.kri && !firstLineOnly) pilotage.push('kri')

  // 2. Gestion des risques : analyses, projets, risques des analyses, tiers.
  const analyses = coeur(modules)

  // 3. Registres : risques, incidents, arrangements TIC et systèmes d'IA restent des objets distincts, rapprochés seulement
  // dans la navigation. Le module réglementaire peut être actif seul : son lien doit rester atteignable sans registre de
  // risques. Les incidents restent ouverts à tous (déclaration par la 1ʳᵉ ligne).
  const registres: NavKey[] = []
  if (!firstLineOnly && modules.registre) {
    // La cartographie des risques est une vue du registre (onglets Liste / Cartographie) : pas d'entrée propre.
    // Processus : visibles par tous ceux qui voient les registres (page en lecture ; modification réservée à l'ADMIN).
    registres.push('registre', ...(modules.campagnesRcsa ? ['campagnes' as const] : []), 'processus')
  }
  if (modules.incidents) registres.push('incidents')
  if (!firstLineOnly && modules.reglementaire) registres.push('registreTic')
  // Registre des traitements (RGPD art. 30) : DPO et ADMIN.
  if (gouvernance.includes('ropa')) registres.push('ropa')
  if (registreIa) registres.push('registreIa')

  // 4. Contrôle & audit (les 3 lignes de défense) : contrôle permanent + campagnes (2ᵉ ligne), audit interne (3ᵉ ligne).
  const controleAudit: NavKey[] = []
  if (modules.controles && !firstLineOnly) controleAudit.push('controles', 'campagnesControle')
  // Questionnaires de contrôle : les métiers (1ʳᵉ ligne) y répondent, la 2ᵉ ligne les gère.
  if (modules.controles && role !== 'LECTEUR') controleAudit.push('questionnaires')
  if (modules.audit && !firstLineOnly) controleAudit.push('audit')
  // Programme pluriannuel et plans annuels d'audit et de contrôle : rôles à lecture globale du dispositif.
  if ((modules.audit || modules.controles) && canPilotage) controleAudit.push('programme')

  // 5. Conformité (gouvernance) : conformité, référentiels, documents, profils, dérogations, homologations.
  // 6. Réglementaire : DORA, tests de résilience et reporting (éditions figées, lot L2 ; mêmes rôles que le cockpit).
  //    Les registres TIC et RGPD sont dans Registres.
  const conformite: NavKey[] = gouvernance.filter(k => k !== 'ropa')
  const reglementaire: NavKey[] = []
  // Tests de résilience (DORA art. 24-26) : rôles à lecture globale du dispositif.
  // Suivi régulateur (constats du superviseur et plans de remédiation) : avec le réglementaire.
  if (modules.reglementaire && !firstLineOnly) reglementaire.push('reglementaire', 'suiviRegulateur', ...(canPilotage ? ['testsResilience' as const] : []))
  if (canPilotage && (dispositif || modules.incidents) && (modules.rapportsGrc || modules.rapportsAccessibles)) reglementaire.push('rapports')

  // Une entrée seule n'ouvre pas un menu et ne reste pas un bouton isolé : elle rejoint le menu voisin.
  const rattacher = (seul: NavKey[], accueil: NavKey[]) => { if (seul.length === 1) accueil.push(...seul.splice(0)) }
  rattacher(registres, analyses)
  rattacher(controleAudit, pilotage)
  rattacher(reglementaire, pilotage)
  if (conformite[0] !== 'conformite') rattacher(conformite, analyses)

  const menus: [NavGroupId, NavKey[]][] = [['pilotage', pilotage], ['analyses', analyses], ['registre', registres], ['controleAudit', controleAudit], ['conformite', conformite], ['reglementaire', reglementaire]]
  return { entries: menus.filter(([, items]) => items.length > 0).map(([id, items]): NavEntry => (items.length === 1 ? { kind: 'link', key: items[0] } : { kind: 'group', id, items })) }
}

/**
 * Lien actif = la correspondance la PLUS précise (la plus longue) parmi les liens affichés : « /reglementaire/suivi-regulateur »
 * n'active pas aussi « /reglementaire » (sinon deux menus sont en surbrillance). null si aucun lien ne correspond.
 */
export function activeNavHref(pathname: string, hrefs: readonly string[]): string | null {
  let best: string | null = null
  for (const href of hrefs) {
    if ((pathname === href || pathname.startsWith(href + '/')) && (best === null || href.length > best.length)) best = href
  }
  return best
}

/** Chemin servant à allumer l'entrée de menu : la cartographie est une vue du registre des risques. */
export function navPathFor(pathname: string): string {
  return pathname === '/cartographie' ? '/registre' : pathname
}
