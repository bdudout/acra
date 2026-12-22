/**
 * conformite-traitement.ts — Traitements RÉELS des écarts de conformité
 * (plan d'action, dérogation, acceptation de risque). Module PUR → testé.
 *
 * Un traitement (modèle ConformiteTraitement) couvre une ou plusieurs exigences
 * (`refs`) d'un référentiel. Il reste synchronisé avec l'étiquette portée par
 * l'entrée de conformité (ConformiteEntry.traitement) via `entryTagForType`.
 */
import type { ConformiteTraitement as EntryTag } from './conformite'
import { usesConformiteEntity } from './conformite-config'

/** Type de traitement d'un écart de conformité : plan d'action, dérogation ou acceptation du risque. */
export type TraitementType = 'PLAN_ACTION' | 'DEROGATION' | 'ACCEPTATION_RISQUE'
export const TRAITEMENT_TYPES: TraitementType[] = ['PLAN_ACTION', 'DEROGATION', 'ACCEPTATION_RISQUE']
export const isTraitementType = (v: unknown): v is TraitementType =>
  typeof v === 'string' && (TRAITEMENT_TYPES as string[]).includes(v)

/**
 * Statut d'un traitement d'écart (sens selon le type) : en cours, fait, active (dérogation/acceptation) ou clôturé ;
 * EN_ATTENTE_VALIDATION / REJETE (recette 2026-12-16, C-5) : dérogation ou acceptation soumise à validation ; EXPIRE :
 * dérogation liée arrivée à échéance (dérivé, jamais stocké).
 */
export type TraitementStatut = 'EN_COURS' | 'FAIT' | 'ACTIVE' | 'CLOTURE' | 'EN_ATTENTE_VALIDATION' | 'REJETE' | 'EXPIRE'
/** Statuts saisissables par PATCH (les états de validation ne s'obtiennent que par le circuit de validation). */
export const TRAITEMENT_STATUTS: TraitementStatut[] = ['EN_COURS', 'FAIT', 'ACTIVE', 'CLOTURE']

/** Étiquette portée par l'entrée de conformité correspondant à un type de traitement. */
export function entryTagForType(type: TraitementType): EntryTag {
  switch (type) {
    case 'PLAN_ACTION': return 'plan_action'
    case 'DEROGATION': return 'derogation'
    case 'ACCEPTATION_RISQUE': return 'acceptation_risque'
  }
}

/** Type de traitement correspondant à une étiquette d'entrée (inverse). */
export function typeForEntryTag(tag: EntryTag): TraitementType {
  switch (tag) {
    case 'plan_action': return 'PLAN_ACTION'
    case 'derogation': return 'DEROGATION'
    case 'acceptation_risque': return 'ACCEPTATION_RISQUE'
  }
}

/** Normalise une liste de refs de contrôles (chaînes non vides, uniques, bornées). */
export function sanitizeRefs(refs: unknown): string[] {
  if (!Array.isArray(refs)) return []
  const seen = new Set<string>()
  for (const r of refs) {
    const v = typeof r === 'string' ? r.trim().slice(0, 60) : ''
    if (v) seen.add(v)
  }
  return [...seen].slice(0, 500)
}

// ─── Validation des dérogations et acceptations d'écart (recette 2026-12-16, C-5) ───

const REVUE_DEROGATION = ['DEMANDEE', 'DOUBLE_REGARD', 'VALIDATION_METIER']

/**
 * Statut d'un traitement à sa création. Dérogation : reflète la dérogation créée (DEMANDEE → en attente ; workflow
 * AUTONOME → active). Acceptation : en attente si le quatre yeux couvre l'acceptation d'écart, sinon active.
 */
export function statutCreationTraitement(type: TraitementType, o: { quatreYeuxAcceptation: boolean; statutDerogation: string | null }): TraitementStatut {
  if (type === 'PLAN_ACTION') return 'EN_COURS'
  if (type === 'DEROGATION') return o.statutDerogation === 'ACTIVE' ? 'ACTIVE' : 'EN_ATTENTE_VALIDATION'
  return o.quatreYeuxAcceptation ? 'EN_ATTENTE_VALIDATION' : 'ACTIVE'
}

/**
 * Statut AFFICHÉ d'un traitement : pour une dérogation liée (`derogation` chargée), dérivé de son état (aucune
 * synchronisation à maintenir) ; sinon (plan, acceptation, traitement antérieur sans lien) le statut stocké.
 */
export function statutEffectifTraitement(t: { type: string; statut: string; derogation?: { statut: string; dateFin: Date | string | null } | null }, now: Date = new Date()): string {
  const d = t.type === 'DEROGATION' ? t.derogation : null
  if (!d) return t.statut
  if (REVUE_DEROGATION.includes(d.statut)) return 'EN_ATTENTE_VALIDATION'
  if (d.statut === 'ACTIVE') {
    const fin = d.dateFin ? new Date(d.dateFin) : null
    return fin && fin.getTime() < now.getTime() ? 'EXPIRE' : 'ACTIVE'
  }
  if (d.statut === 'REJETEE' || d.statut === 'RETIREE') return 'REJETE'
  return 'CLOTURE' // CLOTUREE, REVOQUEE
}

/**
 * Rejeu recette 2026-12-16, C-5 : les traitements d'écart vivent dans le suivi de conformité de l'ORGANISATION
 * (niveaux ORGANISATION et ENTITE). En niveau ANALYSE (conformité portée par chaque analyse), ou conformité
 * désactivée, l'écran est fermé : l'API refuse aussi la création et la modification (code traduit `t.apiErrors`).
 */
export function traitementsConformiteIndisponibles(cfg: { conformiteActive?: boolean; conformiteNiveau?: string }): 'conformite_org_indisponible' | null {
  if (cfg.conformiteActive === false || !usesConformiteEntity(cfg.conformiteNiveau)) return 'conformite_org_indisponible'
  return null
}

/** Erreur d'échéance d'une dérogation d'écart : obligatoire, future, au plus `dureeMaxJours` jours (tolérance 1 j). */
export function controlerEcheanceDerogation(echeance: Date | null, now: Date, dureeMaxJours: number): 'echeance_requise' | 'echeance_passee' | 'echeance_hors_plafond' | null {
  if (!echeance || isNaN(echeance.getTime())) return 'echeance_requise'
  if (echeance.getTime() <= now.getTime()) return 'echeance_passee'
  if (echeance.getTime() > now.getTime() + (dureeMaxJours + 1) * 86_400_000) return 'echeance_hors_plafond'
  return null
}

/**
 * Changement de statut admis par PATCH : jamais pour une dérogation liée (son workflow décide) ; une dérogation ou une
 * acceptation ne devient jamais ACTIVE par PATCH (seulement par approbation) ; statut hors liste saisissable refusé.
 */
export function statutPatchAutorise(t: { type: string; statut: string; derogationId: string | null }, nouveau: string): boolean {
  if (!(TRAITEMENT_STATUTS as string[]).includes(nouveau)) return false
  if (t.type === 'DEROGATION' && t.derogationId) return false
  if (t.type !== 'PLAN_ACTION' && nouveau === 'ACTIVE' && t.statut !== 'ACTIVE') return false
  return true
}
