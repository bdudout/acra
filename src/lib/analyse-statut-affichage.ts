// ─── Statut d'analyse affiché : fusion visuelle « Approuvée » / « Terminée » ───────────────────────────
// Décision du propriétaire (2026-12-18) : pour l'utilisateur, une analyse APPROUVÉE est une analyse TERMINÉE.
// Fusion VISUELLE uniquement : le modèle de statuts, les transitions (`analyse-statut-transition.ts`) et les
// droits ne changent pas. Une TERMINE issue d'une approbation s'affiche « Approuvée » ; une TERMINE jamais
// approuvée (ancien bouton de fin d'atelier) garde « Terminée ». `approuvee` = `approuveLe` renseigné.
import type { FiltreStatutAnalyse } from '@/lib/analyses-liste'

/** Statut présenté à l'utilisateur ; 'APPROUVEE' regroupe APPROUVE et TERMINE approuvée. */
export function statutAffiche(statut: string, approuvee: boolean): string {
  if (statut === 'APPROUVE' || (statut === 'TERMINE' && approuvee)) return 'APPROUVEE'
  return statut
}

/** Analyse arrivée au bout du cycle (100 %, ateliers tous accessibles) : APPROUVE ou TERMINE. */
export function estCloturee(statut: string | null | undefined): boolean {
  return statut === 'APPROUVE' || statut === 'TERMINE'
}

/** Mention discrète « clôturée » : TERMINE issue d'une approbation (affichée « Approuvée »). */
export function clotureeApresApprobation(statut: string, approuvee: boolean): boolean {
  return statut === 'TERMINE' && approuvee
}

/** Clé de libellé (`t.statut`, `t.statusLabels`) du statut affiché. */
export function cleLibelleStatut(statut: string, approuvee: boolean): string {
  return statutAffiche(statut, approuvee) === 'APPROUVEE' ? 'APPROUVE' : statut
}

/**
 * Filtre de la liste des analyses : 'APPROUVE' (« Approuvées ») couvre APPROUVE et TERMINE approuvée ;
 * 'TERMINE' (« Terminées sans approbation ») ne retient que les TERMINE jamais approuvées.
 */
export function correspondFiltreStatut(statut: string, approuvee: boolean, filtre: FiltreStatutAnalyse): boolean {
  if (filtre === 'ALL') return true
  if (filtre === 'APPROUVE') return statutAffiche(statut, approuvee) === 'APPROUVEE'
  if (filtre === 'TERMINE') return statutAffiche(statut, approuvee) === 'TERMINE'
  return statut === filtre
}

/** Avancement affiché sur la page de l'analyse : 100 % une fois clôturée (APPROUVE ou TERMINE). */
export function avancementAnalyse(statut: string, atelierCourant: number): number {
  return estCloturee(statut) ? 100 : Math.round(((atelierCourant - 1) / 5) * 100)
}

/** État d'une tuile d'atelier : une analyse clôturée (APPROUVE compris) a tous ses ateliers faits et consultables. */
export function etatAtelier(num: number, statut: string, atelierCourant: number): { fait: boolean; actif: boolean; accessible: boolean } {
  const close = estCloturee(statut)
  return { fait: atelierCourant > num || close, actif: atelierCourant === num && !close, accessible: atelierCourant >= num || close }
}
