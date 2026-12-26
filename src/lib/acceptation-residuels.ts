// ─── Acceptation des risques résiduels : résumé et préconditions ───────────────
// Recette n° 56 : la décision de la Direction métier porte sur un livrable lisible (risques
// résiduels par niveau, non cotés) et n'est possible que sur une analyse soumise ou approuvée
// dont tous les risques sont cotés. Même règle pour la route et pour le panneau.
import { compterNiveaux, creerClasseur, type CompteNiveau, type ScaleConfig } from '@/lib/risk-scale'

export interface ResumeRisquesResiduels {
  total: number
  /** Un compteur par palier de l'échelle de l'organisation, du plus bas au plus haut. */
  parNiveau: CompteNiveau[]
  /** Risques sans niveau résiduel évalué. */
  nonCotes: number
}

export type MotifBlocageAcceptation = 'ANALYSE_NON_SOUMISE' | 'RISQUES_NON_COTES'

/** Statuts d'analyse sur lesquels la décision d'acceptation (ou de refus) est possible. */
export const STATUTS_ACCEPTATION = ['SOUMIS', 'APPROUVE'] as const

export function resumeRisquesResiduels(risques: { niveauResiduel: number | null; graviteResiduelle?: number | null; vraisemblanceResiduelle?: number | null }[], echelle?: Partial<ScaleConfig> | null): ResumeRisquesResiduels {
  const classer = creerClasseur(echelle)
  const classes = risques.map(r => (r.niveauResiduel == null ? null : classer({ score: r.niveauResiduel, gravite: r.graviteResiduelle, vraisemblance: r.vraisemblanceResiduelle })))
  return { total: risques.length, parNiveau: compterNiveaux(classes, echelle), nonCotes: classes.filter(n => n === null).length }
}

/** Motif qui interdit d'accepter ou de refuser les risques résiduels ; null si la décision est possible. */
export function motifBlocageAcceptation(statutAnalyse: string, resume: ResumeRisquesResiduels): MotifBlocageAcceptation | null {
  if (!(STATUTS_ACCEPTATION as readonly string[]).includes(statutAnalyse)) return 'ANALYSE_NON_SOUMISE'
  if (resume.nonCotes > 0) return 'RISQUES_NON_COTES'
  return null
}
