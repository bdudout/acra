// ─── Un seul plan d'action : types d'écran et calculs purs ───────────────────
// Contrat : docs/specs/plan-action-unique.md § 7. Testé : plans-action-unique-liste.test.tsx.
import type { ActionItem, ActionOrigine } from '@/lib/action-items'
import type { PlanActionLien, PlanActionLienType } from '@/lib/plan-action'
import type { AjustementStatut, DroitsPlan } from '@/lib/plan-action-ajustement'
import type { IdentifiantExterne } from '@/lib/strategie'
import { effectiveStatut } from '@/lib/risk-action'
import { feuilleDeRouteStrategie, type Trimestre } from '@/lib/strategie-feuille-route'

export interface AjustementVue {
  id: string; intitule: string; motif: string | null; echeanceSouhaitee: string | null; statut: AjustementStatut
  /** Objet qui a demandé l'ajustement ; null s'il n'y en a pas ou s'il est fermé à la personne. */
  lienType?: string | null; lienLabel?: string | null; lienHref?: string | null
  /** Pas encore vu, et la personne est le compte désigné comme responsable. */
  nouveau: boolean
  demandeurNom: string | null; vuLe: string | null; motifRefus: string | null; createdAt: string
}
export interface PlanVue {
  id: string; titre: string; description: string | null; porteur: string | null; echeance: string | null; priorite: string; statut: string
  referenceInterne: string | null; identifiantsExternes: IdentifiantExterne[] | null; lienExterne: string | null
  liens: { id: string; type: string; label: string | null; href: string | null }[]
  ajustements: AjustementVue[]
}
export interface FicheReponse { plan: PlanVue; droits: DroitsPlan; estResponsable: boolean }

/** Origine métier d'un lien de plan (mêmes libellés que la colonne « Origine »). */
export const ORIGINE_DU_LIEN: Record<PlanActionLienType, ActionOrigine> = {
  ANALYSE: 'risque', RISQUE: 'risque', RISQUE_ANALYSE: 'risque', CONFORMITE: 'conformite', CONTROLE: 'controle', AUDIT: 'audit',
  INCIDENT: 'incident', PRECONISATION: 'preconisation', TEST_RESILIENCE: 'resilience',
}

/** Lien EXACT vers l'objet d'une ligne sans plan (§ 7), fourni par l'API ; null : ligne non rattachable. */
export function lienExact(it: Pick<ActionItem, 'lienObjet' | 'titre'>): PlanActionLien | null {
  return it.lienObjet ? { ...it.lienObjet, label: it.titre.slice(0, 200) } : null
}

// ─── Feuille de route (R6) ───────────────────────────────────────────────────
export interface ColonneFeuille { cle: string; trimestre: Trimestre | null; items: ActionItem[] }

/**
 * En retard, puis un trimestre par colonne (sans trou, UTC), puis sans échéance, puis les dates hors de la grille.
 * Même calcul de trimestres que la feuille de route de la stratégie ; la grille remonte au plus d'un an en arrière.
 */
export function colonnesFeuilleRoute(items: ActionItem[], now: Date): ColonneFeuille[] {
  const retard = items.filter(i => effectiveStatut(i, now) === 'EN_RETARD')
  const enRetard = new Set(retard)
  const reste = items.filter(i => !enRetard.has(i))
  const parCle = new Map(reste.map(i => [`${i.source}:${i.id}`, i]))
  const dates = reste.map(i => i.echeance?.getTime()).filter((x): x is number => x !== undefined)
  const plancher = Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1)
  const periodeDebut = dates.length ? new Date(Math.max(plancher, Math.min(now.getTime(), ...dates))) : null
  const { trimestres, axes: [axe] } = feuilleDeRouteStrategie(
    { periodeDebut, axes: [{ id: 'tout', titre: '', objectifs: [], rattachements: reste.map(i => ({ sourceType: i.source, sourceId: i.id })) }] },
    reste.map(i => ({ source: i.source, sourceId: i.id, titre: i.titre, statut: i.statut, echeance: i.echeance })), now,
  )
  const de = (jalons: { id: string }[]) => jalons.map(j => parCle.get(j.id)).filter((x): x is ActionItem => !!x)
  const cols: ColonneFeuille[] = trimestres.map(q => ({ cle: q.cle, trimestre: q, items: de(axe.cellules[q.cle]) }))
  // Une échéance très lointaine étire la grille : les trimestres vides de la fin ne sont pas montrés.
  while (cols.length && cols[cols.length - 1].items.length === 0) cols.pop()
  if (retard.length) cols.unshift({ cle: 'retard', trimestre: null, items: retard })
  if (axe.sansEcheance.length) cols.push({ cle: 'sans', trimestre: null, items: de(axe.sansEcheance) })
  if (axe.horsGrille.length) cols.push({ cle: 'autres', trimestre: null, items: de(axe.horsGrille) })
  return cols
}
