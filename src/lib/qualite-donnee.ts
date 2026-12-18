// ─── Donnée golden : statut qualité, quatre yeux, remontée N3 (lot G2a) ─────────────────────────────────────────────
// Logique pure (aucun accès base ni serveur, aucun libellé : seulement des codes) décrite dans
// docs/specs/puits-donnees-golden-reporting.md §2, §4.1 à §4.4.
//  • Statut qualité unique : BROUILLON (saisi, importé, non relu) → VALIDE (1 valideur) → VALIDE_4_YEUX (2 valideurs
//    distincts, auteur exclu). Une modification d'un champ non neutre fait redescendre l'objet en BROUILLON ; les champs
//    neutres (D6 : commentaires, pièces jointes, métadonnées techniques) ne changent rien.
//  • Validation par étapes : l'auteur ne valide jamais sa propre donnée ; le second valideur doit être distinct du premier.
//    Une donnée sans auteur identifié (import, MCP) n'applique que la distinction des valideurs.
//  • Périmètre du quatre yeux (D1), seulement si `doubleValidationActive` : incident majeur, registre d'informations TIC,
//    fonction critique ou importante (DORA), risque reporté au régulateur ou de niveau majeur / critique. L'ADMIN peut
//    élargir à d'autres types (`typesEtendus`), jamais restreindre.
//  • Remontée N3 (D2 / D9) : le seuil se lit sur l'échelle de l'organisation (les `paliersN3` paliers les plus élevés de
//    la matrice, 2 par défaut) ; l'ADMIN peut seulement l'abaisser. N1 / N2 restent autonomes.
//  • Garde d'édition réglementaire : une donnée contestée bloque toujours ; une donnée du périmètre quatre yeux doit être
//    VALIDE_4_YEUX ; les autres doivent au moins être VALIDE.
import { evaluerAppetit } from './appetit'
import { getRiskLevel, resolveScaleConfig, type ScaleConfig } from './risk-scale'

// ─── Statut qualité ───
export const STATUTS_QUALITE = ['BROUILLON', 'VALIDE', 'VALIDE_4_YEUX'] as const
export type StatutQualite = typeof STATUTS_QUALITE[number]

export function estStatutQualite(x: unknown): x is StatutQualite {
  return typeof x === 'string' && (STATUTS_QUALITE as readonly string[]).includes(x)
}

// ─── Champs neutres (D6) ───
/** Champs dont la modification ne fait pas redescendre une donnée validée en BROUILLON. */
export const CHAMPS_NEUTRES: readonly string[] = [
  'commentaire', 'commentaires', 'piecesJointes', 'documents', 'preuves',
  'updatedAt', 'statutQualite', 'qualiteValideurIds', 'qualiteValideLe', 'contestee', 'reporteRegulateur',
]

/** Statut après modification : BROUILLON dès qu'un champ non neutre a changé, inchangé sinon (liste vide comprise). */
export function statutApresModification(
  statut: StatutQualite, champsModifies: readonly string[], neutres: readonly string[] = CHAMPS_NEUTRES,
): StatutQualite {
  return champsModifies.some(c => !neutres.includes(c)) ? 'BROUILLON' : statut
}

// ─── Validation par étapes ───
export type ErreurValidation = 'auteur_exclu' | 'valideur_deja_compte' | 'deja_valide'

export function appliquerValidation(p: {
  statut: StatutQualite
  auteurId: string | null
  valideurId: string
  valideursPrecedents: readonly string[]
  quatreYeuxRequis: boolean
  /** Arbitrage 1.0.6 : option d'organisation `memeValideurDeuxNiveauxActive` (organisations d'une personne). */
  memeValideurAutorise?: boolean
}): { statut: StatutQualite } | { erreur: ErreurValidation } {
  if (p.auteurId != null && p.auteurId === p.valideurId) return { erreur: 'auteur_exclu' }
  // BROUILLON, ou VALIDE sans valideur enregistré (existant repris par la migration) soumis au quatre yeux : cette
  // validation est la 1re (pas de VALIDE_4_YEUX en une seule étape).
  if (p.statut === 'BROUILLON' || (p.statut === 'VALIDE' && p.quatreYeuxRequis && p.valideursPrecedents.length === 0)) return { statut: 'VALIDE' }
  if (p.statut === 'VALIDE_4_YEUX' || !p.quatreYeuxRequis) return { erreur: 'deja_valide' }
  // N1 ≠ N2 : qui a validé le 1er niveau ne valide pas le 2e, sauf option de l'organisation (arbitrage 1.0.6).
  if (p.valideursPrecedents.includes(p.valideurId) && !p.memeValideurAutorise) return { erreur: 'valideur_deja_compte' }
  return { statut: 'VALIDE_4_YEUX' }
}

// ─── Remontée N3 : niveau supérieur sur l'échelle de l'org ───
export const DEFAULT_REGLE_N3 = { paliersN3: 2, criticiteAuditMin: 4 } as const

/** Ramène un entier dans [min, max] ; valeur absente ou non finie → `defaut`. */
function borner(x: number | undefined, min: number, max: number, defaut: number): number {
  if (x == null || !Number.isFinite(x)) return defaut
  return Math.min(max, Math.max(min, Math.floor(x)))
}

/**
 * Vrai si le palier de (gravité, vraisemblance) est parmi les `paliersN3` paliers les plus élevés de la matrice de l'org
 * (triés par scoreMin), mode qualitatif compris. `paliersN3` est borné à [2, nombre de paliers] : on ne peut qu'abaisser.
 */
export function estNiveauSuperieur(
  gravite: number | null, vraisemblance: number | null, scale?: Partial<ScaleConfig> | null,
  paliersN3: number = DEFAULT_REGLE_N3.paliersN3,
): boolean {
  if (gravite == null || vraisemblance == null) return false
  const cfg = resolveScaleConfig(scale)
  const tries = [...cfg.seuilsMatrice].sort((a, b) => a.scoreMin - b.scoreMin)
  if (tries.length === 0) return false
  const n = borner(paliersN3, Math.min(2, tries.length), tries.length, Math.min(DEFAULT_REGLE_N3.paliersN3, tries.length))
  const palier = getRiskLevel(gravite, vraisemblance, cfg)
  const rang = tries.findIndex(s => s === palier || (s.scoreMin === palier.scoreMin && s.label === palier.label))
  return rang >= 0 && rang >= tries.length - n
}

// ─── Périmètre du quatre yeux (D1) ───
export const TYPES_OBJET_QUALITE = [
  'INCIDENT', 'CONTRAT_TIC', 'PROCESSUS', 'RISQUE',
  'CONTROLE', 'CONSTAT_AUDIT', 'TIERS', 'EXIGENCE_CONFORMITE', 'PLAN_ACTION', 'ACTIF',
] as const
export type TypeObjetQualite = typeof TYPES_OBJET_QUALITE[number]

export type ObjetQualite =
  | { type: 'INCIDENT'; classeMajeur: boolean }
  | { type: 'CONTRAT_TIC' }
  | { type: 'PROCESSUS'; criticiteDora: string | null }
  | { type: 'RISQUE'; gravite: number | null; vraisemblance: number | null; reporteRegulateur?: boolean }
  | { type: Exclude<TypeObjetQualite, 'INCIDENT' | 'CONTRAT_TIC' | 'PROCESSUS' | 'RISQUE'> }

export function exigeQuatreYeux(objet: ObjetQualite, opts: {
  doubleValidationActive: boolean
  typesEtendus?: readonly TypeObjetQualite[]
  scale?: Partial<ScaleConfig> | null
  paliersN3?: number
}): boolean {
  if (!opts.doubleValidationActive) return false
  if (opts.typesEtendus?.includes(objet.type)) return true
  switch (objet.type) {
    case 'INCIDENT': return objet.classeMajeur
    case 'CONTRAT_TIC': return true
    case 'PROCESSUS': return objet.criticiteDora === 'CRITIQUE' || objet.criticiteDora === 'IMPORTANTE'
    case 'RISQUE': return objet.reporteRegulateur === true || estNiveauSuperieur(objet.gravite, objet.vraisemblance, opts.scale, opts.paliersN3)
    default: return false
  }
}

// ─── Classement N3 / autonome ───
export type SignalN3 =
  | { type: 'RISQUE'; gravite: number | null; vraisemblance: number | null }
  | { type: 'INCIDENT'; classeMajeur: boolean }
  | { type: 'APPETIT'; niveauResiduel: number | null; seuil: number | null }
  | { type: 'CONTROLE'; cle: boolean; resultat: string }
  | { type: 'CONSTAT_AUDIT'; criticite: number | null }

export type Remontee = 'N3' | 'AUTONOME'

export function classerRemontee(signal: SignalN3, cfg?: {
  scale?: Partial<ScaleConfig> | null
  paliersN3?: number
  criticiteAuditMin?: number
}): Remontee {
  const n3 = (() => {
    switch (signal.type) {
      case 'RISQUE': return estNiveauSuperieur(signal.gravite, signal.vraisemblance, cfg?.scale, cfg?.paliersN3)
      case 'INCIDENT': return signal.classeMajeur
      case 'APPETIT': return evaluerAppetit(signal.niveauResiduel, signal.seuil) === 'HORS'
      case 'CONTROLE': return signal.cle && signal.resultat === 'ANOMALIE'
      case 'CONSTAT_AUDIT': {
        const min = borner(cfg?.criticiteAuditMin, 1, DEFAULT_REGLE_N3.criticiteAuditMin, DEFAULT_REGLE_N3.criticiteAuditMin)
        return signal.criticite != null && signal.criticite >= min
      }
    }
  })()
  return n3 ? 'N3' : 'AUTONOME'
}

// ─── Garde d'édition réglementaire et part non validée ───
export type RaisonBlocage = 'non_valide_4_yeux' | 'non_valide' | 'contestee'

export interface ObjetEdition {
  id: string
  type: TypeObjetQualite
  libelle?: string
  statut: StatutQualite
  contestee: boolean
  quatreYeuxRequis: boolean
}

export interface ObjetBloquant { id: string; type: TypeObjetQualite; libelle?: string; raison: RaisonBlocage }

/** Objets empêchant une édition réglementaire, une seule raison par objet (contestée prioritaire). */
export function objetsBloquantsEdition(objets: readonly ObjetEdition[]): ObjetBloquant[] {
  const res: ObjetBloquant[] = []
  for (const o of objets) {
    const raison: RaisonBlocage | null = o.contestee ? 'contestee'
      : o.quatreYeuxRequis && o.statut !== 'VALIDE_4_YEUX' ? 'non_valide_4_yeux'
      : o.statut === 'BROUILLON' ? 'non_valide'
      : null
    if (raison) res.push({ id: o.id, type: o.type, ...(o.libelle !== undefined ? { libelle: o.libelle } : {}), raison })
  }
  return res
}

export interface PartNonValidee {
  total: number; brouillon: number; valide: number; valide4yeux: number; contestees: number; pourcentBrouillon: number
}

/** Répartition par statut (éditions stratégiques et opérationnelles : affichée, ne bloque pas). */
export function partNonValidee(objets: readonly { statut: StatutQualite; contestee: boolean }[]): PartNonValidee {
  const total = objets.length
  const compte = (s: StatutQualite) => objets.filter(o => o.statut === s).length
  const brouillon = compte('BROUILLON')
  return {
    total, brouillon, valide: compte('VALIDE'), valide4yeux: compte('VALIDE_4_YEUX'),
    contestees: objets.filter(o => o.contestee).length,
    pourcentBrouillon: total === 0 ? 0 : Math.round((brouillon / total) * 100),
  }
}
