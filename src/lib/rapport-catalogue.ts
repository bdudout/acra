// ─── Catalogue de rapports par axe (lot G3a) ─────────────────────────────────────────────────────────────────────────
// Registre PUR : chaque export existant est rattaché à une entrée (jamais une route isolée), rangée par axe de
// reporting (stratégique / opérationnel / réglementaire), avec sa fréquence PAR DÉFAUT (spec puits-donnees-golden-reporting
// §6.1 et §6.3). Réglage à deux niveaux seulement : défaut = ce registre (niveau 1) ; organisation = ADMIN, dans
// `rapportsConfig.frequences` (niveau 2). Pas de politique d'instance (niveau 3) : une fréquence n'active ni ne coupe
// de fonctionnalité, il n'y a donc rien à forcer. Aucun libellé ici : tout passe par i18n `rapportCatalogue.*`.
import { RAPPORT_CATALOGUE, RAPPORT_CODES, rapportsDisponibles, type ModulesRapport, type RapportCode } from './rapport-model'

export const AXES = ['STRATEGIQUE', 'OPERATIONNEL', 'REGLEMENTAIRE'] as const
export type AxeRapport = (typeof AXES)[number]
export const FREQUENCES = ['HEBDOMADAIRE', 'MENSUEL', 'TRIMESTRIEL', 'ANNUEL', 'EVENEMENT', 'PROGRAMME', 'A_LA_DEMANDE'] as const
export type FrequenceRapport = (typeof FREQUENCES)[number]
export const DESTINATAIRES = ['DG', 'DIRECTION', 'RM', 'RSSI', 'DPO', 'PORTEUR_ACTION', 'REGULATEUR', 'AUDITEUR', 'AUDITE', 'COMITE', 'COMITE_RISQUES', 'COMITE_AUDIT', 'CONTROLE_INTERNE', 'N2', 'CHEF_PROJET', 'ADMIN', 'CLIENT'] as const

export interface EntreeCatalogue {
  code: string
  axe: AxeRapport
  /** RAPPORT = document destiné à un lecteur ; EXTRAIT = extraction de données. */
  nature: 'RAPPORT' | 'EXTRAIT'
  destinataires: string[]
  frequenceDefaut: FrequenceRapport
  formats: string[]
  /** Gabarit de route (API ou page). */
  route: string
  /** Clé de `ModulesRapport` qui doit être active, ou null (toujours proposé). */
  module: keyof ModulesRapport | null
  /** Code de l'édition figée (arrêté) quand elle existe. */
  editionCode?: RapportCode
  /** Version citée du référentiel (réglementaire). */
  reference?: string
}

const DORA = 'DORA — Règlement (UE) 2022/2554'
const NIS2 = 'NIS2 — Directive (UE) 2022/2555'
const RGPD = 'RGPD — Règlement (UE) 2016/679'

const e = (code: string, axe: AxeRapport, nature: EntreeCatalogue['nature'], destinataires: string[], frequenceDefaut: FrequenceRapport,
  formats: string[], route: string, module: EntreeCatalogue['module'], extra: { editionCode?: RapportCode; reference?: string } = {}): EntreeCatalogue =>
  ({ code, axe, nature, destinataires, frequenceDefaut, formats, route, module, ...extra })

// Éditions arrêtées (lot G3b) rattachées à l'entrée de l'export dont elles figent l'instantané (pas d'entrée propre).
const CODES_RATTACHES = ['R-RAD', 'R-TIC', 'R-COM'] as const
type CodeEditionPropre = Exclude<RapportCode, (typeof CODES_RATTACHES)[number]>

// Éditions figées R-* : axe et fréquence propres à chaque rapport (planification mensuelle ou trimestrielle existante).
const R_AXE: Record<CodeEditionPropre, [AxeRapport, FrequenceRapport]> = {
  'R-INC-1': ['STRATEGIQUE', 'MENSUEL'], 'R-INC-2': ['REGLEMENTAIRE', 'TRIMESTRIEL'], 'R-PER-2': ['STRATEGIQUE', 'TRIMESTRIEL'],
  'R-GRC-3': ['STRATEGIQUE', 'TRIMESTRIEL'], 'R-CTL-1': ['OPERATIONNEL', 'MENSUEL'], 'R-CTL-2': ['STRATEGIQUE', 'TRIMESTRIEL'],
  'R-CTL-3': ['OPERATIONNEL', 'MENSUEL'], 'R-AUD-1': ['STRATEGIQUE', 'TRIMESTRIEL'], 'R-AUD-2': ['OPERATIONNEL', 'TRIMESTRIEL'],
  'R-AUD-3': ['STRATEGIQUE', 'TRIMESTRIEL'],
}
const R_DEST: Record<CodeEditionPropre, string[]> = {
  'R-INC-1': ['DIRECTION', 'RSSI'], 'R-INC-2': ['AUDITEUR', 'DPO'], 'R-PER-2': ['COMITE_RISQUES'], 'R-GRC-3': ['DG', 'DIRECTION'],
  'R-CTL-1': ['N2'], 'R-CTL-2': ['CONTROLE_INTERNE'], 'R-CTL-3': ['N2', 'DIRECTION'], 'R-AUD-1': ['COMITE_AUDIT'],
  'R-AUD-2': ['AUDITE', 'DIRECTION'], 'R-AUD-3': ['COMITE_AUDIT'],
}
const R_MODULE: Record<string, keyof ModulesRapport> = { incidents: 'incidentsActive', grc: 'rapportsGrcActive', controle: 'controlePermanentActive', audit: 'auditInterneActive' }

const EDITIONS: EntreeCatalogue[] = RAPPORT_CODES.filter((c): c is CodeEditionPropre => !(CODES_RATTACHES as readonly string[]).includes(c)).map(c => {
  const def = RAPPORT_CATALOGUE.find(r => r.code === c)!
  return e(c, R_AXE[c][0], 'RAPPORT', R_DEST[c], R_AXE[c][1], ['pdf', 'xlsx'], '/api/rapports/[id]/export', R_MODULE[def.module], { editionCode: c })
})

export const CATALOGUE: EntreeCatalogue[] = [
  // Stratégique
  ...EDITIONS.filter(x => x.axe === 'STRATEGIQUE'),
  e('COMITE-PACK', 'STRATEGIQUE', 'RAPPORT', ['COMITE', 'DG'], 'TRIMESTRIEL', ['pdf'], '/api/comites/pack', null, { editionCode: 'R-COM' }),
  e('FEUILLE-ROUTE-STRATEGIE', 'STRATEGIQUE', 'RAPPORT', ['DG', 'DIRECTION', 'RSSI'], 'ANNUEL', ['pptx', 'pdf'], '/api/strategies/[id]/export', null),
  e('APPETENCE-EXPORT', 'STRATEGIQUE', 'RAPPORT', ['DG', 'RM', 'RSSI'], 'MENSUEL', ['pdf'], '/api/appetence/export', null, { editionCode: 'R-RAD' }),
  e('APPETIT-RAS', 'STRATEGIQUE', 'RAPPORT', ['DG', 'RM', 'RSSI'], 'MENSUEL', ['pdf'], '/api/appetit/ras', null),
  e('APPETENCE-HISTORIQUE', 'STRATEGIQUE', 'EXTRAIT', ['RM', 'RSSI'], 'A_LA_DEMANDE', ['xlsx'], '/api/appetence/historique', null),
  e('PROJETS-PORTEFEUILLE', 'STRATEGIQUE', 'RAPPORT', ['DG', 'DIRECTION'], 'TRIMESTRIEL', ['xlsx'], '/api/projets/portefeuille', null),
  e('MATURITE', 'STRATEGIQUE', 'EXTRAIT', ['RSSI', 'DIRECTION'], 'A_LA_DEMANDE', ['csv'], '/api/maturite/export', null),
  e('TIERS-REGISTRE', 'STRATEGIQUE', 'EXTRAIT', ['RSSI', 'RM'], 'A_LA_DEMANDE', ['xlsx'], '/api/tier-registry/export', null),
  e('ROPA', 'STRATEGIQUE', 'EXTRAIT', ['DPO'], 'A_LA_DEMANDE', ['xlsx'], '/api/ropa/export', null, { reference: RGPD }),
  e('EXP-REGISTRE-RISQUES', 'STRATEGIQUE', 'EXTRAIT', ['RM', 'RSSI'], 'A_LA_DEMANDE', ['csv', 'xlsx', 'pdf'], '/api/risk-items/export', 'registreRisquesActive'),
  // Opérationnel
  e('MES-ACTIONS', 'OPERATIONNEL', 'RAPPORT', ['PORTEUR_ACTION'], 'HEBDOMADAIRE', ['html'], '/plans-actions', null),
  ...EDITIONS.filter(x => x.axe === 'OPERATIONNEL'),
  e('PLAN-ACTION', 'OPERATIONNEL', 'EXTRAIT', ['PORTEUR_ACTION', 'RM'], 'A_LA_DEMANDE', ['xlsx'], '/api/plans/[id]/export', null),
  e('PLANS-VUE', 'OPERATIONNEL', 'EXTRAIT', ['PORTEUR_ACTION', 'RM'], 'A_LA_DEMANDE', ['xlsx'], '/api/plans/vue/export', null),
  e('PROJET-EXPORT', 'OPERATIONNEL', 'EXTRAIT', ['CHEF_PROJET'], 'A_LA_DEMANDE', ['pptx'], '/api/projets/[id]/export', null),
  e('EXP-INCIDENTS', 'OPERATIONNEL', 'EXTRAIT', ['RSSI', 'RM'], 'A_LA_DEMANDE', ['csv', 'xlsx'], '/api/incidents/export', 'incidentsActive'),
  e('CONTROLES-RESEAU', 'OPERATIONNEL', 'EXTRAIT', ['N2', 'RSSI'], 'A_LA_DEMANDE', ['xlsx'], '/api/controles/reseau/export', 'controlePermanentActive'),
  e('EXP-ANALYSE', 'OPERATIONNEL', 'EXTRAIT', ['RM', 'RSSI'], 'A_LA_DEMANDE', ['json', 'pdf', 'xlsx'], '/api/export/[id]', null),
  e('EXP-ORG', 'OPERATIONNEL', 'EXTRAIT', ['ADMIN'], 'A_LA_DEMANDE', ['json'], '/api/export/org', null),
  e('EXP-AUDIT-LOG', 'OPERATIONNEL', 'EXTRAIT', ['ADMIN', 'AUDITEUR'], 'A_LA_DEMANDE', ['csv'], '/api/admin/audit-log/export', null),
  // Réglementaire
  ...EDITIONS.filter(x => x.axe === 'REGLEMENTAIRE'),
  e('REGISTRE-TIC', 'REGLEMENTAIRE', 'RAPPORT', ['REGULATEUR', 'RSSI'], 'ANNUEL', ['csv'], '/api/reglementaire/registre-tic', 'reglementaireActive', { reference: DORA, editionCode: 'R-TIC' }),
  e('DORA-INCIDENTS', 'REGLEMENTAIRE', 'EXTRAIT', ['REGULATEUR', 'RSSI'], 'A_LA_DEMANDE', ['csv'], '/api/reglementaire/dora', 'reglementaireActive', { reference: DORA }),
  e('DORA-ITS', 'REGLEMENTAIRE', 'EXTRAIT', ['REGULATEUR', 'RSSI'], 'A_LA_DEMANDE', ['csv'], '/api/reglementaire/dora-its', 'reglementaireActive', { reference: DORA }),
  e('SUIVI-REGULATEUR', 'REGLEMENTAIRE', 'EXTRAIT', ['REGULATEUR', 'CONTROLE_INTERNE'], 'A_LA_DEMANDE', ['csv'], '/api/reglementaire/suivi-regulateur', 'reglementaireActive'),
  e('CONTROLE-INTERNE-ANNUEL', 'REGLEMENTAIRE', 'RAPPORT', ['REGULATEUR', 'DG', 'CONTROLE_INTERNE'], 'ANNUEL', ['pdf', 'pptx'], '/api/reglementaire/rapport-controle-interne', 'reglementaireActive'),
  e('TESTS-RESILIENCE-RAPPORT', 'REGLEMENTAIRE', 'RAPPORT', ['REGULATEUR', 'RSSI'], 'PROGRAMME', ['docx'], '/api/tests-resilience/rapport', 'reglementaireActive', { reference: DORA }),
  e('DECLARATION-INCIDENT', 'REGLEMENTAIRE', 'RAPPORT', ['REGULATEUR', 'DPO'], 'EVENEMENT', ['json', 'xlsx'], '/api/incidents/[id]/declaration', 'incidentsActive', { reference: `${DORA} ; ${NIS2} ; ${RGPD}` }),
  e('SOA', 'REGLEMENTAIRE', 'RAPPORT', ['AUDITEUR', 'CLIENT', 'RSSI'], 'ANNUEL', ['csv', 'pdf', 'pptx'], '/api/organizations/[orgId]/conformite/soa', null, { reference: 'ISO/IEC 27001:2022' }),
]

/** Entrées proposées selon les modules actifs, groupées par axe (ordre de AXES, puis ordre du registre). */
export function catalogueParAxe(modules: ModulesRapport): Record<AxeRapport, EntreeCatalogue[]> {
  const editions = new Set<string>(rapportsDisponibles(modules).map(r => r.code))
  const out: Record<AxeRapport, EntreeCatalogue[]> = { STRATEGIQUE: [], OPERATIONNEL: [], REGLEMENTAIRE: [] }
  for (const x of CATALOGUE) {
    // Entrée propre à une édition R-* : proposée si l'édition l'est ; export existant (même relié à une édition arrêtée) :
    // proposé selon son module.
    if (x.editionCode && x.code === x.editionCode ? !editions.has(x.editionCode) : x.module !== null && !modules[x.module]) continue
    out[x.axe].push(x)
  }
  return out
}

/** Ne garde que les codes connus avec une fréquence valide. */
export function sanitizeFrequences(input: unknown): Record<string, FrequenceRapport> {
  const out: Record<string, FrequenceRapport> = {}
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out
  for (const [code, f] of Object.entries(input as Record<string, unknown>)) {
    if (CATALOGUE.some(x => x.code === code) && (FREQUENCES as readonly unknown[]).includes(f)) out[code] = f as FrequenceRapport
  }
  return out
}

/** Organisation > défaut du registre ; null si le code est inconnu. */
export function frequenceEffective(code: string, frequencesOrg: Record<string, FrequenceRapport> | undefined): FrequenceRapport | null {
  const def = CATALOGUE.find(x => x.code === code)
  if (!def) return null
  const f = frequencesOrg?.[code]
  return f && (FREQUENCES as readonly string[]).includes(f) ? f : def.frequenceDefaut
}

/** Fréquence effective d'une édition R-* : celle de l'entrée du catalogue qui la porte (editionCode) ; null si aucune. */
export function frequenceEdition(code: RapportCode, frequencesOrg: Record<string, FrequenceRapport> | undefined): FrequenceRapport | null {
  const entree = CATALOGUE.find(x => x.editionCode === code)
  return entree ? frequenceEffective(entree.code, frequencesOrg) : null
}

const MOIS: Partial<Record<FrequenceRapport, number>> = { MENSUEL: 1, TRIMESTRIEL: 3, ANNUEL: 12 }

/** Prochaine échéance (UTC). null pour EVENEMENT / PROGRAMME / A_LA_DEMANDE ; sans édition précédente : maintenant. */
export function prochaineEcheance(frequence: FrequenceRapport, derniereEdition: Date | null, now: Date): Date | null {
  if (frequence === 'EVENEMENT' || frequence === 'PROGRAMME' || frequence === 'A_LA_DEMANDE') return null
  if (!derniereEdition) return new Date(now.getTime())
  if (frequence === 'HEBDOMADAIRE') return new Date(derniereEdition.getTime() + 7 * 86_400_000)
  const n = MOIS[frequence]!
  const d = derniereEdition
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + n
  const y = Math.floor(total / 12); const m = total % 12
  const dernierJour = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), dernierJour), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()))
}

// ─── Lignes du catalogue (lot G3c) ───────────────────────────────────────────────────────────────────────────────────
export interface EditionResume { id: string; code: string; statut: string; periodeFin?: string | Date; createdAt: string | Date }
export interface LigneCatalogue {
  code: string
  axe: AxeRapport
  nature: EntreeCatalogue['nature']
  destinataires: string[]
  reference?: string
  editionCode?: RapportCode
  frequence: FrequenceRapport
  derniereEdition: { id: string; statut: string; createdAt: string | Date } | null
  prochaineEcheance: Date | null
  /** Une édition figée peut être arrêtée maintenant (bouton « Arrêter maintenant »). */
  arretable: boolean
}

/** Page où l'export existant se fait (aucune route d'export nouvelle) pour les entrées sans édition arrêtable. */
export const PAGE_EXPORT: Record<string, string> = {
  'COMITE-PACK': '/pilotage', 'FEUILLE-ROUTE-STRATEGIE': '/strategie', 'APPETENCE-EXPORT': '/appetence', 'APPETIT-RAS': '/appetence',
  'APPETENCE-HISTORIQUE': '/appetence', 'PROJETS-PORTEFEUILLE': '/projets', MATURITE: '/maturite', 'TIERS-REGISTRE': '/tiers/entites', ROPA: '/configuration',
  'EXP-REGISTRE-RISQUES': '/pilotage', 'MES-ACTIONS': '/plans-actions', 'PLAN-ACTION': '/plans-actions', 'PLANS-VUE': '/plans-actions',
  'PROJET-EXPORT': '/projets', 'EXP-INCIDENTS': '/incidents', 'CONTROLES-RESEAU': '/controles/reseau', 'EXP-ANALYSE': '/analyses',
  'EXP-ORG': '/api/export/org', 'EXP-AUDIT-LOG': '/admin/audit', 'REGISTRE-TIC': '/registre-tic', 'DORA-INCIDENTS': '/reglementaire',
  'DORA-ITS': '/incidents', 'SUIVI-REGULATEUR': '/reglementaire/suivi-regulateur', 'CONTROLE-INTERNE-ANNUEL': '/pilotage',
  'TESTS-RESILIENCE-RAPPORT': '/reglementaire/tests-resilience', 'DECLARATION-INCIDENT': '/incidents', SOA: '/conformite',
}

/** Préréglage de période de l'édition arrêtée, cohérent avec la fréquence (défaut : mois précédent). */
export function presetPourFrequence(f: FrequenceRapport): 'MOIS_PRECEDENT' | 'TRIMESTRE_PRECEDENT' | 'ANNEE_PRECEDENTE' {
  return f === 'TRIMESTRIEL' ? 'TRIMESTRE_PRECEDENT' : f === 'ANNUEL' ? 'ANNEE_PRECEDENTE' : 'MOIS_PRECEDENT'
}

const ts = (d: string | Date) => new Date(d).getTime()

/** Catalogue par axe enrichi : fréquence effective, dernière édition du même editionCode, prochaine échéance, arrêtable. */
export function lignesCatalogue(modules: ModulesRapport, frequencesOrg: Record<string, FrequenceRapport> | undefined, editions: EditionResume[], now: Date): Record<AxeRapport, LigneCatalogue[]> {
  const dispo = new Set<string>(rapportsDisponibles(modules).map(r => r.code))
  const parAxe = catalogueParAxe(modules)
  const out: Record<AxeRapport, LigneCatalogue[]> = { STRATEGIQUE: [], OPERATIONNEL: [], REGLEMENTAIRE: [] }
  for (const axe of AXES) {
    for (const x of parAxe[axe]) {
      const derniere = x.editionCode ? editions.filter(e => e.code === x.editionCode).sort((a, b) => ts(b.createdAt) - ts(a.createdAt))[0] ?? null : null
      const frequence = frequenceEffective(x.code, frequencesOrg) ?? x.frequenceDefaut
      out[axe].push({
        code: x.code, axe, nature: x.nature, destinataires: x.destinataires, reference: x.reference, editionCode: x.editionCode, frequence,
        derniereEdition: derniere ? { id: derniere.id, statut: derniere.statut, createdAt: derniere.createdAt } : null,
        // Sans édition arrêtée rattachée, aucune dernière date connue : pas d'échéance calculée.
        prochaineEcheance: x.editionCode ? prochaineEcheance(frequence, derniere ? new Date(derniere.createdAt) : null, now) : null,
        arretable: !!x.editionCode && dispo.has(x.editionCode),
      })
    }
  }
  return out
}
