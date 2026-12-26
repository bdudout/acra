/**
 * projet360.ts — Analyse « Projet 360 » (méthode PROJET_360). Module PUR.
 *
 * Risque opérationnel complet d'un projet, démarche ISO 31000:2018 :
 *  - six DOMAINES (codes = catégories de risques de qualification) ;
 *  - questionnaire de qualification 360 (questions fermées par domaine, stockées
 *    dans Analyse.qualification sous des identifiants `p360.*`) ;
 *  - RÈGLES de risques proposés (moteur existant `suggestedQualificationRisks`),
 *    catalogue traduit dans t.projet360.riskCatalog (clés `p360_*`) ;
 *  - synthèse par domaine (tableau de bord) ;
 *  - double approbation RSSI + Risk Manager.
 * Aucun libellé ici : questions, domaines et risques sont traduits (i18n ×5).
 * Spec : docs/specs/analyse-projet-360.md.
 */

import { suggestedQualificationRisks, type QualificationAnswers, type QualificationRiskRule } from './qualification'
import { sanitizeDirectRisque } from './risque-direct'
import { classeurParOrganisation, cotationRetenue, estNiveauHaut, type Classeur } from './risk-scale'

export const DOMAINES_360 = ['CYBER', 'IT', 'PROJECT', 'BUSINESS', 'FRAUD', 'OUTSOURCING'] as const
export type Domaine360 = (typeof DOMAINES_360)[number]
export const isDomaine360 = (v: unknown): v is Domaine360 => typeof v === 'string' && (DOMAINES_360 as readonly string[]).includes(v)

export interface Question360 { id: string; domaine: Domaine360; type: 'bool' }

/** Questions fermées (oui/non) ; libellés : t.projet360.questions[id]. */
export const QUESTIONS_360: Question360[] = [
  { id: 'p360.cyber.donneesSensibles', domaine: 'CYBER', type: 'bool' },
  { id: 'p360.cyber.exposeInternet', domaine: 'CYBER', type: 'bool' },
  { id: 'p360.cyber.analyseCyber', domaine: 'CYBER', type: 'bool' },
  { id: 'p360.it.nouvelleArchitecture', domaine: 'IT', type: 'bool' },
  { id: 'p360.it.obsolescence', domaine: 'IT', type: 'bool' },
  { id: 'p360.it.maintenanceDefinie', domaine: 'IT', type: 'bool' },
  { id: 'p360.it.pcaPra', domaine: 'IT', type: 'bool' },
  { id: 'p360.it.sauvegardesTestees', domaine: 'IT', type: 'bool' },
  { id: 'p360.it.rtoRpoDefinis', domaine: 'IT', type: 'bool' },
  { id: 'p360.it.rtoCompatibleTolerance', domaine: 'IT', type: 'bool' },
  { id: 'p360.projet.delaiContraint', domaine: 'PROJECT', type: 'bool' },
  { id: 'p360.projet.budgetSousTension', domaine: 'PROJECT', type: 'bool' },
  { id: 'p360.projet.dependancesMultiples', domaine: 'PROJECT', type: 'bool' },
  { id: 'p360.metier.processusCritique', domaine: 'BUSINESS', type: 'bool' },
  { id: 'p360.metier.conduiteChangement', domaine: 'BUSINESS', type: 'bool' },
  { id: 'p360.metier.exigenceReglementaire', domaine: 'BUSINESS', type: 'bool' },
  { id: 'p360.fraude.fluxFinanciers', domaine: 'FRAUD', type: 'bool' },
  { id: 'p360.fraude.droitsEtendus', domaine: 'FRAUD', type: 'bool' },
  { id: 'p360.fraude.separationTaches', domaine: 'FRAUD', type: 'bool' },
  { id: 'p360.ext.prestataireCritique', domaine: 'OUTSOURCING', type: 'bool' },
  { id: 'p360.ext.cloud', domaine: 'OUTSOURCING', type: 'bool' },
  { id: 'p360.ext.reversibilite', domaine: 'OUTSOURCING', type: 'bool' },
]

type R = { key: string; q: string; equals: boolean; g: number; v: number }
// equals = réponse qui DÉCLENCHE le risque (une mesure absente — « non » — peut
// être le déclencheur : analyse cyber, maintenance, séparation des tâches, réversibilité).
const RULES: R[] = [
  { key: 'fuiteDonnees', q: 'p360.cyber.donneesSensibles', equals: true, g: 3, v: 2 },
  { key: 'compromissionExpose', q: 'p360.cyber.exposeInternet', equals: true, g: 3, v: 3 },
  { key: 'cyberNonApprecie', q: 'p360.cyber.analyseCyber', equals: false, g: 3, v: 2 },
  { key: 'integrationArchitecture', q: 'p360.it.nouvelleArchitecture', equals: true, g: 3, v: 2 },
  { key: 'obsolescence', q: 'p360.it.obsolescence', equals: true, g: 3, v: 3 },
  { key: 'maintienConditions', q: 'p360.it.maintenanceDefinie', equals: false, g: 2, v: 3 },
  { key: 'absencePra', q: 'p360.it.pcaPra', equals: false, g: 4, v: 2 },
  { key: 'sauvegardesNonTestees', q: 'p360.it.sauvegardesTestees', equals: false, g: 3, v: 3 },
  { key: 'rtoRpoNonDefinis', q: 'p360.it.rtoRpoDefinis', equals: false, g: 3, v: 2 },
  { key: 'rtoAuDelaTolerance', q: 'p360.it.rtoCompatibleTolerance', equals: false, g: 4, v: 3 },
  { key: 'derivePlanning', q: 'p360.projet.delaiContraint', equals: true, g: 2, v: 3 },
  { key: 'depassementBudget', q: 'p360.projet.budgetSousTension', equals: true, g: 2, v: 3 },
  { key: 'dependancesProjets', q: 'p360.projet.dependancesMultiples', equals: true, g: 2, v: 2 },
  { key: 'interruptionProcessus', q: 'p360.metier.processusCritique', equals: true, g: 4, v: 2 },
  { key: 'adoption', q: 'p360.metier.conduiteChangement', equals: true, g: 2, v: 3 },
  { key: 'nonConformite', q: 'p360.metier.exigenceReglementaire', equals: true, g: 3, v: 2 },
  { key: 'fraudeExterne', q: 'p360.fraude.fluxFinanciers', equals: true, g: 3, v: 2 },
  { key: 'fraudeInterne', q: 'p360.fraude.droitsEtendus', equals: true, g: 3, v: 2 },
  { key: 'separationTaches', q: 'p360.fraude.separationTaches', equals: false, g: 3, v: 3 },
  { key: 'defaillancePrestataire', q: 'p360.ext.prestataireCritique', equals: true, g: 3, v: 2 },
  { key: 'maitriseDonneesCloud', q: 'p360.ext.cloud', equals: true, g: 3, v: 2 },
  { key: 'reversibilite', q: 'p360.ext.reversibilite', equals: false, g: 2, v: 3 },
]

/** Règles de risques proposés du questionnaire 360 (limitées à PROJET_360). */
export const RISK_RULES_360: QualificationRiskRule[] = RULES.map(r => ({
  id: `p360-${r.key}`,
  methods: ['PROJET_360'],
  when: { questionId: r.q, equals: r.equals },
  risk: {
    category: QUESTIONS_360.find(q => q.id === r.q)!.domaine,
    title: '',
    titleKey: `p360_${r.key}`,
    gravity: r.g,
    likelihood: r.v,
    strategy: 'REDUIRE',
  },
}))

/** Réponses 360 nettoyées (booléens des seules questions connues). */
export function sanitizeAnswers360(input: unknown): QualificationAnswers {
  if (!input || typeof input !== 'object') return {}
  const out: QualificationAnswers = {}
  for (const q of QUESTIONS_360) {
    const v = (input as Record<string, unknown>)[q.id]
    if (typeof v === 'boolean') out[q.id] = v
  }
  return out
}

/** Risques proposés par les réponses 360. */
export function suggested360Risks(answers: QualificationAnswers | null | undefined) {
  return suggestedQualificationRisks(answers, RISK_RULES_360, 'PROJET_360')
}

/** Progression du questionnaire par domaine. */
export function progression360(answers: QualificationAnswers | null | undefined): Record<Domaine360, { answered: number; total: number }> {
  const a = answers ?? {}
  return Object.fromEntries(DOMAINES_360.map(d => {
    const qs = QUESTIONS_360.filter(q => q.domaine === d)
    return [d, { answered: qs.filter(q => typeof a[q.id] === 'boolean').length, total: qs.length }]
  })) as Record<Domaine360, { answered: number; total: number }>
}

// ─── Tableau de bord par domaine ─────────────────────────────────────────────

export interface Risque360Lite { id: string; nom: string; domaine: string | null; niveauRisque: number; niveauResiduel: number | null }
export interface Domaine360Stats {
  domaine: Domaine360
  count: number
  maxBrut: number | null
  avgBrut: number | null
  /** Résiduel s'il est coté, sinon brut (le risque non traité reste à son niveau). */
  maxResiduel: number | null
  /** Risques dont le niveau résiduel (ou brut) dépasse l'appétit. */
  aboveAppetite: number
  /** Risques dont le résiduel est coté. */
  treated: number
  top: Risque360Lite[]
}

const round1 = (x: number) => Math.round(x * 10) / 10

export function domainStats360(risques: Risque360Lite[], appetit: number | null | undefined) {
  const domains: Domaine360Stats[] = DOMAINES_360.map(domaine => {
    const rs = risques.filter(r => r.domaine === domaine)
    const effective = rs.map(r => r.niveauResiduel ?? r.niveauRisque)
    return {
      domaine,
      count: rs.length,
      maxBrut: rs.length ? Math.max(...rs.map(r => r.niveauRisque)) : null,
      avgBrut: rs.length ? round1(rs.reduce((n, r) => n + r.niveauRisque, 0) / rs.length) : null,
      maxResiduel: effective.length ? Math.max(...effective) : null,
      aboveAppetite: typeof appetit === 'number' ? effective.filter(n => n > appetit).length : 0,
      treated: rs.filter(r => r.niveauResiduel !== null).length,
      top: [...rs].sort((a, b) => b.niveauRisque - a.niveauRisque).slice(0, 3),
    }
  })
  return { total: risques.length, unclassified: risques.filter(r => !isDomaine360(r.domaine)).length, domains }
}

// ─── Double approbation RSSI + Risk Manager ─────────────────────────────────

export const APPROBATION_ROLES_REQUIS = ['RSSI', 'RISK_MANAGER'] as const
export type ApprobationRole = (typeof APPROBATION_ROLES_REQUIS)[number] | 'ADMIN'
/** `cumul` : approbation unique d'une petite structure (une personne exerce RSSI et gestionnaire des risques). */
export interface Approbation { role: ApprobationRole; userId: string; le: string; commentaire?: string; cumul?: true }
export type ApprobationResult =
  | { ok: true; approbations: Approbation[]; complete: boolean }
  | { ok: false; error: 'ROLE_NON_APPROBATEUR' | 'ROLE_DEJA_APPROUVE' | 'MEME_PERSONNE' }

/** Nettoie la liste stockée (Analyse.approbations). */
export function sanitizeApprobations(input: unknown): Approbation[] {
  if (!Array.isArray(input)) return []
  return input.flatMap(a => {
    if (!a || typeof a !== 'object') return []
    const o = a as Record<string, unknown>
    const role = o.role
    if (role !== 'RSSI' && role !== 'RISK_MANAGER' && role !== 'ADMIN') return []
    if (typeof o.userId !== 'string' || typeof o.le !== 'string') return []
    return [{ role, userId: o.userId, le: o.le, ...(typeof o.commentaire === 'string' && o.commentaire ? { commentaire: o.commentaire } : {}), ...(o.cumul === true ? { cumul: true as const } : {}) }]
  })
}

/**
 * Enregistre un avis favorable. Complète quand un RSSI ET un RISK_MANAGER
 * (personnes distinctes) ont approuvé. Un ADMIN (organisations mono-administrateur,
 * dérogation historique) complète l'approbation à lui seul — tracé comme tel.
 */
export function applyApprobation(existing: Approbation[], who: { userId: string; role: string; commentaire?: string }, now: Date, opts?: { petiteStructure?: boolean }): ApprobationResult {
  const isAdmin = who.role === 'ADMIN' || who.role === 'SUPER_ADMIN'
  if (!isAdmin && who.role !== 'RSSI' && who.role !== 'RISK_MANAGER') return { ok: false, error: 'ROLE_NON_APPROBATEUR' }
  if (existing.some(a => a.userId === who.userId)) return { ok: false, error: 'MEME_PERSONNE' }
  const role: ApprobationRole = isAdmin ? 'ADMIN' : (who.role as ApprobationRole)
  // Petite structure : la même personne exerce RSSI et gestionnaire des risques — son approbation
  // vaut les deux, tracée `cumul` (la double approbation par deux personnes est impossible).
  if (opts?.petiteStructure && !isAdmin) {
    return { ok: true, approbations: [...existing, { role, userId: who.userId, le: now.toISOString(), ...(who.commentaire?.trim() ? { commentaire: who.commentaire.trim().slice(0, 2000) } : {}), cumul: true }], complete: true }
  }
  if (!isAdmin && existing.some(a => a.role === role)) return { ok: false, error: 'ROLE_DEJA_APPROUVE' }
  const approbations = [...existing, { role, userId: who.userId, le: now.toISOString(), ...(who.commentaire?.trim() ? { commentaire: who.commentaire.trim().slice(0, 2000) } : {}) }]
  const complete = isAdmin || APPROBATION_ROLES_REQUIS.every(r => approbations.some(a => a.role === r))
  return { ok: true, approbations, complete }
}

// ─── Import de risques d'une analyse cyber ───────────────────────────────────

export interface SourceRisque {
  id: string; nom: string; description: string | null
  gravite: number; vraisemblance: number
  graviteActuelle: number | null; vraisemblanceActuelle: number | null
  graviteResiduelle: number | null; vraisemblanceResiduelle: number | null
  strategie: string; proprietaire: string | null; taxonomieCode: string | null
}

/**
 * Plan d'import (copie tracée) des risques SÉLECTIONNÉS d'une analyse cyber, en
 * domaine CYBER : ignore les identifiants inconnus et les risques déjà importés
 * (idempotence par risque source) ; cotations bornées à l'échelle de l'organisation,
 * niveaux recalculés (actuel ← brut, résiduel ← actuel si absents).
 */
export function planCyberImport(args: { sourceAnalyseId: string; source: SourceRisque[]; selectedIds: readonly string[]; alreadyImported: readonly string[]; maxNiveau: number }) {
  const selected = new Set(args.selectedIds)
  const done = new Set(args.alreadyImported)
  return args.source
    .filter(r => selected.has(r.id) && !done.has(r.id))
    .map(r => {
      const p = sanitizeDirectRisque({
        nom: r.nom, description: r.description ?? undefined, strategie: r.strategie,
        gravite: r.gravite, vraisemblance: r.vraisemblance,
        ...(r.graviteActuelle != null ? { graviteActuelle: r.graviteActuelle } : {}),
        ...(r.vraisemblanceActuelle != null ? { vraisemblanceActuelle: r.vraisemblanceActuelle } : {}),
        ...(r.graviteResiduelle != null ? { graviteResiduelle: r.graviteResiduelle } : {}),
        ...(r.vraisemblanceResiduelle != null ? { vraisemblanceResiduelle: r.vraisemblanceResiduelle } : {}),
      }, args.maxNiveau)
      return {
        ...p,
        description: p.description ?? null,
        proprietaire: r.proprietaire, taxonomieCode: r.taxonomieCode,
        domaine: 'CYBER' as const, sourceRisqueId: r.id, sourceAnalyseId: args.sourceAnalyseId,
      }
    })
}

// ─── Pré-remplissage à partir des données existantes de l'organisation ───────

/** Indices déjà présents dans ACRA (comptages) qui renseignent le questionnaire 360. */
export interface Faits360 {
  analysesCyber: number      // analyses cyber (EBIOS RM, ISO/IEC 27005, NIST) de l'organisation
  ticCritiques: number       // registre TIC : services soutenant une fonction critique ou importante
  ticCloud: number           // registre TIC : services cloud / hébergement
  processusCritiques: number // processus cartographiés critiques
  traitementsRgpd: number    // traitements au registre RGPD (art. 30)
  doraActif: boolean         // module de reporting réglementaire DORA actif (entité financière)
  continuite?: ContinuiteFaits360 // objectifs de continuité (RTO/RPO/tolérance) des processus critiques + test de résilience récent
  patterns?: readonly string[] // patterns d'architecture de SI cochés dans l'analyse (vision technique)
}
export const SOURCES_PREFILL = ['analyseCyber', 'tic', 'cloud', 'processus', 'ropa', 'dora', 'continuite', 'patterns'] as const
export type SourcePrefill = typeof SOURCES_PREFILL[number]

/** Synthèse de continuité des processus critiques (dérivée de Processus.rto/rpo/tolérance et des tests de résilience). */
export interface ContinuiteFaits360 {
  critiques: number         // processus critiques ou importants
  objectifsDefinis: number  // ... dont RTO ET RPO définis
  comparables: number       // ... dont RTO ET tolérance d'impact définis
  ecartsTolerance: number   // ... dont le RTO dépasse la tolérance d'impact
  testRecent: boolean       // un test de résilience réalisé depuis moins de 12 mois
}
export interface ProcessusContinuite { rtoMinutes: number | null; rpoMinutes: number | null; toleranceImpactMinutes: number | null }

/** Logique pure (hors Prisma) : objectifs de continuité des processus critiques et fraîcheur du dernier test réalisé. */
export function synthetiserContinuite360(
  processus: readonly ProcessusContinuite[],
  tests: readonly { statut: string; dateRealisation: Date | null }[],
  now: Date,
): ContinuiteFaits360 {
  const limite = new Date(now); limite.setFullYear(limite.getFullYear() - 1)
  const comparables = processus.filter(p => p.rtoMinutes != null && p.toleranceImpactMinutes != null)
  return {
    critiques: processus.length,
    objectifsDefinis: processus.filter(p => p.rtoMinutes != null && p.rpoMinutes != null).length,
    comparables: comparables.length,
    ecartsTolerance: comparables.filter(p => (p.rtoMinutes as number) > (p.toleranceImpactMinutes as number)).length,
    testRecent: tests.some(t => t.statut === 'REALISE' && t.dateRealisation != null && t.dateRealisation >= limite && t.dateRealisation <= now),
  }
}

/**
 * Réponses pré-remplies : « oui » UNIQUEMENT quand une donnée existante le prouve
 * (jamais de « non » deviné). Chaque réponse porte sa source, affichée à
 * l'utilisateur qui confirme en enregistrant.
 */
export function defaultAnswers360(f: Faits360): { answers: QualificationAnswers; sources: Record<string, SourcePrefill> } {
  const answers: QualificationAnswers = {}
  const sources: Record<string, SourcePrefill> = {}
  const set = (q: string, src: SourcePrefill) => { answers[q] = true; sources[q] = src }
  if (f.analysesCyber > 0) set('p360.cyber.analyseCyber', 'analyseCyber')
  if (f.ticCritiques > 0) set('p360.ext.prestataireCritique', 'tic')
  if (f.ticCloud > 0) set('p360.ext.cloud', 'cloud')
  if (f.processusCritiques > 0) set('p360.metier.processusCritique', 'processus')
  if (f.traitementsRgpd > 0) set('p360.cyber.donneesSensibles', 'ropa')
  if (f.doraActif) { set('p360.metier.exigenceReglementaire', 'dora'); set('p360.fraude.fluxFinanciers', 'dora') }
  // Continuité : « oui » prouvé par les objectifs/tests ; seul l'écart RTO > tolérance (fait établi) donne un « non ».
  const c = f.continuite
  if (c) {
    if (c.critiques > 0 && c.objectifsDefinis === c.critiques) set('p360.it.rtoRpoDefinis', 'continuite')
    if (c.ecartsTolerance > 0) { answers['p360.it.rtoCompatibleTolerance'] = false; sources['p360.it.rtoCompatibleTolerance'] = 'continuite' }
    else if (c.comparables > 0) set('p360.it.rtoCompatibleTolerance', 'continuite')
    if (c.testRecent) set('p360.it.pcaPra', 'continuite')
  }
  // Patterns d'architecture : complètent les faits de l'organisation (la source d'un fait déjà établi prime).
  const fromPatterns = prefillFromPatterns(f.patterns ?? [])
  for (const q of Object.keys(fromPatterns.answers)) if (!(q in answers)) set(q, 'patterns')
  return { answers, sources }
}

/** Question du questionnaire 360 qu'un pattern d'architecture permet de pré-remplir (« oui » seulement). */
const PATTERN_PREFILL: Record<string, string> = {
  EXPOSITION_INTERNET: 'p360.cyber.exposeInternet',
  INTERCO_TIERS: 'p360.ext.prestataireCritique', EXTERNALISATION_DONNEES: 'p360.ext.prestataireCritique', TELEMAINTENANCE: 'p360.ext.prestataireCritique',
  CLOUD_SAAS: 'p360.ext.cloud', CLOUD_IAAS_PAAS: 'p360.ext.cloud',
  SI_SENSIBLE: 'p360.cyber.donneesSensibles', SI_PATRIMONIAL: 'p360.it.obsolescence',
}

/** Réponses pré-remplies par les patterns cochés : « oui » seulement (jamais de « non » deviné), source « patterns ». */
export function prefillFromPatterns(patterns: readonly string[]): { answers: QualificationAnswers; sources: Record<string, SourcePrefill> } {
  const answers: QualificationAnswers = {}
  const sources: Record<string, SourcePrefill> = {}
  for (const p of patterns) { const q = PATTERN_PREFILL[p]; if (q) { answers[q] = true; sources[q] = 'patterns' } }
  return { answers, sources }
}

/** Ajoute les réponses pré-remplies SANS écraser une réponse déjà donnée (oui ou non) ; ne renvoie que ce qui est ajouté. */
export function mergePrefill(existing: Record<string, unknown>, prefill: { answers: QualificationAnswers; sources: Record<string, SourcePrefill> }): { answers: QualificationAnswers; sources: Record<string, SourcePrefill> } {
  const answers: QualificationAnswers = { ...(existing as QualificationAnswers) }
  const sources: Record<string, SourcePrefill> = {}
  for (const [q, v] of Object.entries(prefill.answers)) {
    if (typeof existing[q] === 'boolean') continue
    answers[q] = v; sources[q] = prefill.sources[q]
  }
  return { answers, sources }
}

/**
 * Domaine 360 d'un risque du registre d'après la taxonomie de Bâle (catégories
 * d'événements de risque opérationnel) : fraudes → FRAUD ; interruption d'activité
 * et pannes de systèmes → IT ; autres catégories → BUSINESS. Hors Bâle → null.
 */
export function domaineFromTaxonomie(code: string | null | undefined): Domaine360 | null {
  const m = /^BALE_(\d)/.exec(code ?? '')
  if (!m) return null
  if (m[1] === '1' || m[1] === '2') return 'FRAUD'
  if (m[1] === '6') return 'IT'
  return 'BUSINESS'
}

/**
 * Risques à créer à la population d'un projet 360 : propositions des règles
 * (360 + organisation) déclenchées par les réponses, SANS doublon — ni règle déjà
 * créée (idempotence), ni intitulé déjà présent dans l'analyse (insensible à la casse).
 */
export function planPopulation360(args: {
  answers: QualificationAnswers
  orgRules: QualificationRiskRule[]
  catalog: Record<string, { title: string; description?: string }>
  existingRuleIds: readonly string[]
  existingTitles: readonly string[]
}) {
  const rules = [...args.orgRules, ...RISK_RULES_360]
  const done = new Set(args.existingRuleIds)
  const titles = new Set(args.existingTitles.map(t => t.trim().toLowerCase()))
  return suggestedQualificationRisks(args.answers, rules, 'PROJET_360')
    .map(p => {
      const text = p.titleKey ? args.catalog[p.titleKey] : undefined
      return { ...p, title: p.title.trim() || text?.title || p.id, description: p.description?.trim() || text?.description }
    })
    .filter(p => {
      const k = p.title.trim().toLowerCase()
      if (done.has(p.id) || titles.has(k)) return false
      titles.add(k)
      return true
    })
}

/** Sources du pré-remplissage stockées dans la qualification (`p360._sources`), assainies. */
export function sanitizeSources360(qualification: unknown): Record<string, SourcePrefill> {
  const raw = qualification && typeof qualification === 'object' ? (qualification as Record<string, unknown>)['p360._sources'] : null
  if (!raw || typeof raw !== 'object') return {}
  const ids = new Set(QUESTIONS_360.map(q => q.id))
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([k, v]) => ids.has(k) && typeof v === 'string' && (SOURCES_PREFILL as readonly string[]).includes(v))) as Record<string, SourcePrefill>
}

// ─── Suivi des projets dans le cockpit GRC ───────────────────────────────────

export type ValidationProjet = 'COMPLETE' | 'PARTIELLE' | 'AUCUNE'
export interface ProjetSuiviInput {
  id: string; nom: string; statut: string; dateEcheance: Date | null; approbations: unknown
  organizationId?: string | null
  risques: { niveauRisque: number; niveauResiduel: number | null; gravite?: number; vraisemblance?: number; graviteResiduelle?: number | null; vraisemblanceResiduelle?: number | null }[]
}
export interface ProjetSuivi {
  id: string; nom: string; statut: string; risques: number; eleves: number
  validation: ValidationProjet; enRetard: boolean; dateEcheance: string | null
}
export interface ProjetsSynthese { total: number; enCours: number; termines: number; enRetard: number; valides: number; projets: ProjetSuivi[] }

// Fusion visuelle (2026-12-18) : un projet approuvé est terminé pour l'utilisateur (compteurs alignés sur le tableau de bord).
const STATUTS_CLOS = ['APPROUVE', 'TERMINE', 'ARCHIVE']

/**
 * Synthèse de suivi des projets 360 : avancement, retard d'échéance, validation
 * RSSI + Risk Manager, risques des paliers hauts de l'échelle de son organisation (résiduel s'il est coté, sinon brut).
 * Les projets à surveiller (retard, risques hauts, validation incomplète) sont en tête.
 */
export function synthetiserProjets360(rows: ProjetSuiviInput[], now: Date, classeurDe: (orgId?: string | null) => Classeur = classeurParOrganisation(() => null)): ProjetsSynthese {
  const projets = rows.map((r): ProjetSuivi => {
    const roles = new Set(sanitizeApprobations(r.approbations).map(a => a.role))
    const validation: ValidationProjet = roles.has('ADMIN') || APPROBATION_ROLES_REQUIS.every(x => roles.has(x)) ? 'COMPLETE' : roles.size > 0 ? 'PARTIELLE' : 'AUCUNE'
    const clos = STATUTS_CLOS.includes(r.statut)
    return {
      id: r.id, nom: r.nom, statut: r.statut, risques: r.risques.length,
      eleves: r.risques.filter(x => estNiveauHaut(classeurDe(r.organizationId)(cotationRetenue({ ...x, niveauInherent: x.niveauRisque, graviteInherente: x.gravite, vraisemblanceInherente: x.vraisemblance })))).length,
      validation, enRetard: !clos && r.dateEcheance != null && r.dateEcheance.getTime() < now.getTime(),
      dateEcheance: r.dateEcheance ? r.dateEcheance.toISOString() : null,
    }
  })
  const clos = (p: ProjetSuivi) => STATUTS_CLOS.includes(p.statut)
  const score = (p: ProjetSuivi) => (clos(p) ? 0 : (p.enRetard ? 4 : 0) + (p.eleves > 0 ? 2 : 0) + (p.validation !== 'COMPLETE' ? 1 : 0))
  projets.sort((a, b) => score(b) - score(a) || b.eleves - a.eleves || a.nom.localeCompare(b.nom))
  return {
    total: projets.length,
    termines: projets.filter(clos).length,
    enCours: projets.filter(p => !clos(p)).length,
    enRetard: projets.filter(p => p.enRetard).length,
    valides: projets.filter(p => p.validation === 'COMPLETE').length,
    projets,
  }
}

// ─── Analyse cyber issue d'un projet 360 ─────────────────────────────────────

export type ProjetSourceResult = { status: 'OK'; projetId: string } | { status: 'IGNORE' } | { status: 'INTROUVABLE' }

/**
 * Valide le rattachement d'une nouvelle analyse à un projet 360 : ignoré si le module
 * Projets 360 est inactif ; refusé si le projet n'existe pas, n'est pas un projet 360
 * ou appartient à une autre organisation (pas de divulgation inter-organisation).
 */
export function resolveProjetSource(o: {
  projet: { id: string; methode: string; organizationId: string | null } | null
  orgId: string; projets360Active: boolean
}): ProjetSourceResult {
  if (!o.projets360Active) return { status: 'IGNORE' }
  const p = o.projet
  if (!p || p.methode !== 'PROJET_360' || p.organizationId !== o.orgId) return { status: 'INTROUVABLE' }
  return { status: 'OK', projetId: p.id }
}

/**
 * Préremplit une analyse cyber depuis le projet, sans jamais écraser la saisie.
 * Le secteur et les patterns font partie du cadrage obligatoire : les reprendre
 * évite à l'utilisateur de devoir refaire un choix déjà validé pour le projet.
 */
export function prefillFromProjet(
  projet: { nom: string; description?: string | null; secteur?: string | null; patternsArchi?: unknown },
  current: { nom: string; description: string; secteur: string; patternsArchi: string[] },
): { nom: string; description: string; secteur: string; patternsArchi: string[] } {
  const projectPatterns = Array.isArray(projet.patternsArchi)
    ? projet.patternsArchi.filter((pattern): pattern is string => typeof pattern === 'string')
    : []
  return {
    nom: current.nom || `Analyse cyber — ${projet.nom}`,
    description: current.description || (projet.description ?? ''),
    secteur: current.secteur || projet.secteur || '',
    patternsArchi: current.patternsArchi.length ? current.patternsArchi : projectPatterns,
  }
}

/** Le cockpit GRC (/pilotage) est disponible dès qu'un module GRC de 2ᵉ/3ᵉ ligne est actif. */
export function isGrcActive(c: {
  registreRisquesActive?: boolean; controlePermanentActive?: boolean; auditInterneActive?: boolean
  kriActive?: boolean; reglementaireActive?: boolean; profilsOperationnelsActive?: boolean
  incidentsActive?: boolean; projets360Active?: boolean
}): boolean {
  return Boolean(c.registreRisquesActive || c.controlePermanentActive || c.auditInterneActive || c.kriActive || c.reglementaireActive || c.profilsOperationnelsActive)
}

// ─── Import des tiers avec les risques cyber ──────────────────────────────────
const TYPES_PP = ['FOURNISSEUR', 'CLIENT', 'PARTENAIRE', 'PRESTATAIRE', 'ORGANISME_REGULATION', 'AUTRE'] as const
export interface SourceTiers {
  nom: string; type: string; description: string | null; tierId: string | null
  dependance: number; penetration: number; maturite: number; confiance: number; critique: boolean; rang: number
}

/**
 * Tiers de l'analyse cyber source à recopier dans le projet 360 : identité, type, cotation et criticité repris, en
 * rang 1 (le projet ne reprend pas l'arborescence des tiers connexes) ; sans doublon avec les tiers déjà présents
 * (même identité de tiers ou même nom). Pur → testé (projet360-import-tiers.test.ts).
 */
export function planTiersImport(args: { analyseId: string; source: readonly SourceTiers[]; existants: readonly { nom: string; tierId: string | null }[] }) {
  const cle = (s: string) => s.trim().toLocaleLowerCase()
  const noms = new Set(args.existants.map(e => cle(e.nom)))
  const ids = new Set(args.existants.flatMap(e => (e.tierId ? [e.tierId] : [])))
  const out: (Omit<SourceTiers, 'type'> & { analyseId: string; type: (typeof TYPES_PP)[number]; exposition: number; fiabilite: number; parentCle: null; cle: null })[] = []
  for (const s of args.source) {
    const nom = s.nom.trim()
    if (!nom || noms.has(cle(nom)) || (s.tierId && ids.has(s.tierId))) continue
    noms.add(cle(nom)); if (s.tierId) ids.add(s.tierId)
    out.push({
      analyseId: args.analyseId, nom, type: (TYPES_PP as readonly string[]).includes(s.type) ? s.type as (typeof TYPES_PP)[number] : 'PRESTATAIRE',
      description: s.description, tierId: s.tierId, dependance: s.dependance, penetration: s.penetration, maturite: s.maturite, confiance: s.confiance,
      exposition: s.dependance * s.penetration, fiabilite: s.maturite * s.confiance, critique: s.critique, rang: 1, parentCle: null, cle: null,
    })
  }
  return out
}

// ─── Qualification d'une analyse cyber reprise du projet 360 ──────────────────
// Questions équivalentes : exposition Internet, données personnelles / sensibles, exigence réglementaire,
// externalisation (prestataire critique ou nuage). Une réponse déjà saisie dans l'analyse n'est jamais remplacée.

/** Réponses de la qualification d'analyse déduites des réponses 360 du projet (questions répondues seulement). */
export function qualificationDepuisProjet(qualification360: unknown): QualificationAnswers {
  const q = sanitizeAnswers360(qualification360)
  const out: QualificationAnswers = {}
  const reprendre = (cle360: string, cle: string) => { if (typeof q[cle360] === 'boolean') out[cle] = q[cle360] }
  reprendre('p360.cyber.exposeInternet', 'expositionInternet')
  reprendre('p360.cyber.donneesSensibles', 'donneesPersonnelles')
  reprendre('p360.metier.exigenceReglementaire', 'reglementation')
  const presta = q['p360.ext.prestataireCritique'], cloud = q['p360.ext.cloud']
  if (presta === true || cloud === true) out.externalisation = true
  else if (presta === false && cloud === false) out.externalisation = false
  return out
}

/** Complète les réponses de l'analyse sans remplacer une réponse saisie ; `reprises` = questions complétées. */
export function completerQualification(actuelles: QualificationAnswers, depuisProjet: QualificationAnswers): { answers: QualificationAnswers; reprises: string[] } {
  const reprises = Object.keys(depuisProjet).filter(k => actuelles[k] === undefined || actuelles[k] === '')
  return { answers: { ...actuelles, ...Object.fromEntries(reprises.map(k => [k, depuisProjet[k]])) }, reprises }
}
