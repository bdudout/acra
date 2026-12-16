// ─── Transitions de statut d'une analyse (hors circuit d'approbation) ────────
//
// Cycle : EN_COURS → SOUMIS → APPROUVE | REJETE → TERMINE (→ ARCHIVE).
// SOUMIS / APPROUVE / REJETE ne s'obtiennent que par /api/analyses/:id/approbation.
// Le PATCH de l'analyse ne gère que EN_COURS, TERMINE et ARCHIVE, selon ce tableau
// (recette 2026-12-16, KO-2 et KO-4) :
//  - TERMINE seulement depuis APPROUVE : la fin d'atelier ne contourne plus l'approbation
//    (TERMINE fait partie des statuts publiés, lisibles par le RSSI, l'auditeur…) ;
//  - retour EN_COURS depuis APPROUVE (ou TERMINE / ARCHIVE d'une analyse approuvée) = annulation
//    d'approbation, réservée à qui peut approuver (`canApproveAnalyse`) et journalisée ;
//  - retour EN_COURS depuis SOUMIS / REJETE (retrait) et archivage : ouverts à l'éditeur, journalisés.

/** Statuts qu'un PATCH de l'analyse peut demander. */
export const STATUTS_PATCH = ['EN_COURS', 'TERMINE', 'ARCHIVE'] as const

export type AuditTransition = 'ANALYSE_APPROVAL_REVOKED' | 'ANALYSE_STATUS_CHANGED'

export type TransitionStatut =
  | { ok: true; changement: boolean; annuleApprobation: boolean; audit: AuditTransition | null }
  | { ok: false; status: 400 | 403; code: 'statut_transition_interdite' | 'annulation_approbation_reservee' }

export interface ContexteTransition {
  /** L'utilisateur peut approuver l'analyse (`canApproveAnalyse` sur son rôle effectif). */
  peutApprouver: boolean
  /** L'analyse porte une approbation (utile pour une analyse archivée). */
  approuvee: boolean
}

const INTERDITE = { ok: false, status: 400, code: 'statut_transition_interdite' } as const
const RESERVEE = { ok: false, status: 403, code: 'annulation_approbation_reservee' } as const

/** Décide si un PATCH peut faire passer l'analyse du statut `de` au statut `vers`. Fonction pure. */
export function transitionStatutPatch(de: string, vers: string, ctx: ContexteTransition): TransitionStatut {
  if (!(STATUTS_PATCH as readonly string[]).includes(vers)) {
    return de === vers ? { ok: true, changement: false, annuleApprobation: false, audit: null } : INTERDITE
  }
  if (de === vers) return { ok: true, changement: false, annuleApprobation: false, audit: null }

  if (vers === 'TERMINE') {
    return de === 'APPROUVE' ? { ok: true, changement: true, annuleApprobation: false, audit: 'ANALYSE_STATUS_CHANGED' } : INTERDITE
  }
  if (vers === 'ARCHIVE') return { ok: true, changement: true, annuleApprobation: false, audit: 'ANALYSE_STATUS_CHANGED' }

  // vers EN_COURS : annulation d'une approbation, ou simple retrait d'une soumission / d'un rejet.
  const annulation = de === 'APPROUVE' || ((de === 'TERMINE' || de === 'ARCHIVE') && ctx.approuvee)
  if (annulation) {
    return ctx.peutApprouver ? { ok: true, changement: true, annuleApprobation: true, audit: 'ANALYSE_APPROVAL_REVOKED' } : RESERVEE
  }
  return { ok: true, changement: true, annuleApprobation: true, audit: 'ANALYSE_STATUS_CHANGED' }
}

/**
 * L'analyse peut-elle être soumise pour approbation ? EN_COURS ou REJETE ; TERMINE seulement si elle n'a
 * jamais été approuvée (analyses passées « Terminée » par l'ancien bouton de fin d'atelier, KO-2).
 */
export function peutSoumettreDepuis(statut: string, approuveLe: Date | string | null | undefined): boolean {
  if (statut === 'EN_COURS' || statut === 'REJETE') return true
  return statut === 'TERMINE' && !approuveLe
}
