// ─── Tableau de bord : statut affiché et indicateurs des analyses ─────────────
// Recette n° 62 : statut RÉEL de chaque analyse (pas « En cours » pour tout ce qui n'est pas
// TERMINE) et analyses approuvées comptées avec les terminées. Libellés : `t.statusLabels[cle]`.
// Fusion visuelle (2026-12-18) : une TERMINE issue d'une approbation s'affiche et se compte « Approuvée ».
import { cleLibelleStatut, estCloturee, statutAffiche } from '@/lib/analyse-statut-affichage'
import { DEFAULT_METHOD, isRiskMethod, type RiskMethod } from '@/lib/methodes'

export type StatutAnalyseAffiche = 'EN_COURS' | 'SOUMIS' | 'APPROUVE' | 'REJETE' | 'TERMINE'
export type TonStatut = 'encours' | 'soumis' | 'finalise' | 'rejete'

const TONS: Record<StatutAnalyseAffiche, TonStatut> = {
  EN_COURS: 'encours', SOUMIS: 'soumis', APPROUVE: 'finalise', REJETE: 'rejete', TERMINE: 'finalise',
}

/** Classes de badge par teinte (statiques, hors i18n). */
export const CLASSES_TON: Record<TonStatut, string> = {
  encours:  'bg-gray-100 text-gray-700',
  soumis:   'bg-blue-100 text-blue-700',
  finalise: 'bg-green-100 text-green-700',
  rejete:   'bg-red-100 text-red-700',
}

/** Statut à afficher (clé de `t.statusLabels`) et sa teinte ; statut inconnu → EN_COURS. `approuvee` = `approuveLe` renseigné. */
export function statutAnalyseAffiche(statut: string | null | undefined, approuvee = false): { cle: StatutAnalyseAffiche; ton: TonStatut } {
  const brut = statut ? cleLibelleStatut(statut, approuvee) : null
  const cle = (brut && brut in TONS ? brut : 'EN_COURS') as StatutAnalyseAffiche
  return { cle, ton: TONS[cle] }
}

/** Analyse arrivée au bout du cycle : approuvée ou terminée. */
export function estFinalisee(statut: string | null | undefined): boolean {
  return estCloturee(statut)
}

/**
 * Compteurs des KPI (« En cours » = EN_COURS, comme le filtre `?filter=en_cours` de la liste). `approuvees` et
 * `terminees` suivent les filtres `approuve` / `termine` de la liste (TERMINE approuvée comptée « approuvée »).
 */
export function compterStatutsAnalyses(analyses: { statut: string | null; approuveLe?: Date | string | null }[]) {
  const affiche = (a: { statut: string | null; approuveLe?: Date | string | null }) => statutAffiche(a.statut ?? '', !!a.approuveLe)
  const n = (s: string) => analyses.filter(a => affiche(a) === s).length
  return {
    total: analyses.length,
    enCours: n('EN_COURS'),
    soumises: n('SOUMIS'),
    approuvees: n('APPROUVEE'),
    rejetees: n('REJETE'),
    terminees: n('TERMINE'),
    finalisees: analyses.filter(a => estFinalisee(a.statut)).length,
  }
}

/** Seul EBIOS RM avance d'atelier en atelier ; les autres méthodes (projet 360, ISO…) ne font pas progresser `atelierCourant`. */
export function parcoursEnAteliers(methode: string | null | undefined): boolean {
  return (methode ?? DEFAULT_METHOD) === DEFAULT_METHOD
}

const CLES_METHODE: Record<RiskMethod, string> = {
  EBIOS_RM: 'ebiosRm', ISO_27005: 'iso27005', NIST_800_30: 'nist80030', ISO_31000: 'iso31000', PROJET_360: 'projet360',
}
/** Clé de `t.methodes` d'une méthode d'analyse (méthode inconnue → EBIOS RM, le défaut). */
export function cleLibelleMethode(methode: string | null | undefined): string {
  return CLES_METHODE[isRiskMethod(methode) ? methode : DEFAULT_METHOD]
}
