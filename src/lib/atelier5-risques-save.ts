// ─── Sauvegarde des risques de l'atelier 5 : ids stables ───
/**
 * Issue #279 : la sauvegarde de l'atelier 5 supprimait puis recréait tous les risques
 * sans leur id → chaque sauvegarde générait de nouveaux ids et rendait orphelins les
 * `Mesure.risqueId`, les dérogations (SetNull) et les liens de plan d'action.
 *
 * Désormais : un risque déjà présent dans l'analyse est MIS À JOUR (id conservé), un
 * nouveau risque est créé avec l'id client (stable entre deux autosaves) ; seul un id
 * absent, invalide, dupliqué ou appartenant à une AUTRE analyse est régénéré, et les
 * mesures suivent ce remappage (règle commune à tous les ateliers : lib/atelier-ids-stables).
 */
import { resoudreIds } from '@/lib/atelier-ids-stables'

export interface RisqueIdsConnus {
  /** Ids des risques de CETTE analyse. */
  owned: ReadonlySet<string>
  /** Ids présents dans le payload mais appartenant à une autre analyse. */
  foreign: ReadonlySet<string>
}

export interface PlanRisquesA5<D> {
  toUpdate: { id: string; data: D }[]
  toCreate: (D & { id: string })[]
  /** id client → id régénéré. */
  idMap: Map<string, string>
  /** Ids finaux des risques après sauvegarde (les autres risques de l'analyse sont supprimés). */
  keptIds: string[]
}

/**
 * Champs scalaires du risque que l'écran peut écrire (allowlist, CWE-915). Sont donc ignorés : la relation `derogations` (une
 * écriture imbriquée `connect` permettait de s'approprier la dérogation d'une autre analyse), analyseId, les dates, les
 * libellés d'écran, et la donnée golden écrite par le seul circuit de validation (lib/double-validation.server).
 */
const CHAMPS_RISQUE = [
  'nom', 'scenarioOpId', 'description', 'taxonomieCode', 'gravite', 'vraisemblance', 'niveauRisque', 'strategie',
  'evenementRedouteRef', 'vulnerabilitesResiduelles', 'vulnerabilites', 'facteursAggravants',
  'graviteActuelle', 'vraisemblanceActuelle', 'niveauActuel',
  'graviteResiduelle', 'vraisemblanceResiduelle', 'niveauResiduel', 'justificationResiduelle',
  'reporteRegulateur', 'proprietaire', 'qualificationRuleId', 'domaine', 'sourceRisqueId', 'sourceAnalyseId',
  'suppressionDemandeePar', 'suppressionDemandeeLe', 'suppressionRappelLe',
] as const

function champsPersistables(r: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const k of CHAMPS_RISQUE) if (k in r) out[k] = r[k]
  return out
}

export function planRisquesA5<R extends Record<string, unknown>>(
  risques: R[],
  connus: RisqueIdsConnus,
  newId: (brut: string, n: number) => string,
): PlanRisquesA5<Record<string, unknown>> {
  const { ids, idMap } = resoudreIds(risques.map(r => r.id), connus.foreign, newId)
  const plan: PlanRisquesA5<Record<string, unknown>> = { toUpdate: [], toCreate: [], idMap, keptIds: ids }
  risques.forEach((r, i) => {
    const id = ids[i]
    const data = champsPersistables(r)
    if (connus.owned.has(id)) plan.toUpdate.push({ id, data })
    else plan.toCreate.push({ ...data, id })
  })
  return plan
}

/** risqueId d'une mesure après sauvegarde : suit le remappage, vide si le risque n'existe plus. */
export function remapRisqueIdMesure(
  risqueId: unknown,
  plan: Pick<PlanRisquesA5<unknown>, 'idMap' | 'keptIds'>,
): string | undefined {
  if (risqueId == null || risqueId === '') return undefined
  const id = plan.idMap.get(String(risqueId)) ?? String(risqueId)
  return plan.keptIds.includes(id) ? id : undefined
}
