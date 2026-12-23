// ─── Ids stables à la réécriture d'un atelier ───
/**
 * Recette 2026-12-23 (B1), suite de l'issue #279 : la sauvegarde d'un atelier réécrit toutes ses lignes. Elles doivent
 * garder leur id, sinon les ateliers suivants (ScenarioStrategique.sourceRisqueId, ScenarioOperationnel.scenarioStrategiqueId,
 * Risque.scenarioOpId, Mesure.risqueId) et les objets externes (dérogations, plans d'action) pointent dans le vide.
 *
 * L'id reçu est gardé s'il est valide, unique dans l'envoi et absent de toute AUTRE analyse. Sinon il est remplacé par un id
 * DÉRIVÉ de (analyse, id reçu) : l'écran, qui garde l'ancien id, retombe sur la même ligne à la sauvegarde suivante.
 */
import { createHash, randomUUID } from 'node:crypto'

const ID_VALIDE = /^[A-Za-z0-9_-]{1,64}$/

const texte = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Id de remplacement, reproductible. `n` : rang parmi les lignes du même envoi portant le même id. */
export function idDerive(analyseId: string, brut: string, n: number): string {
  return 'd' + createHash('sha256').update(JSON.stringify([analyseId, brut, n])).digest('hex').slice(0, 31)
}

/** Générateur d'ids de remplacement d'une analyse : dérivé si un id a été reçu, aléatoire sinon (client sans ids). */
export const generateurIds = (analyseId: string) => (brut: string, n: number): string =>
  (brut ? idDerive(analyseId, brut, n) : randomUUID())

/** Ids à rechercher en base avant résolution (reçus et dérivés), pour savoir à quelle analyse ils appartiennent. */
export function candidatsIds(bruts: readonly unknown[], analyseId: string): string[] {
  const rangs = new Map<string, number>()
  const out = new Set<string>()
  for (const b of bruts) {
    const brut = texte(b)
    if (!brut) continue
    const n = rangs.get(brut) ?? 0
    rangs.set(brut, n + 1)
    if (ID_VALIDE.test(brut)) out.add(brut)
    out.add(idDerive(analyseId, brut, n))
  }
  return [...out]
}

export interface IdsResolus {
  /** Id final de chaque ligne, dans l'ordre reçu ; tous différents. */
  ids: string[]
  /** id reçu → id de remplacement (seulement si aucune ligne ne garde l'id reçu). */
  idMap: Map<string, string>
}

export function resoudreIds(
  bruts: readonly unknown[],
  foreign: ReadonlySet<string>,
  newId: (brut: string, n: number) => string,
): IdsResolus {
  const ids: string[] = []
  const idMap = new Map<string, string>()
  const rangs = new Map<string, number>()
  const pris = new Set<string>()
  for (const b of bruts) {
    const brut = texte(b)
    const n = rangs.get(brut) ?? 0
    rangs.set(brut, n + 1)
    let id = brut
    if (n > 0 || !ID_VALIDE.test(brut) || foreign.has(brut) || pris.has(brut)) {
      id = newId(brut, n)
      if (pris.has(id) || foreign.has(id)) id = randomUUID()
      if (brut && n === 0) idMap.set(brut, id)
    }
    pris.add(id)
    ids.push(id)
  }
  return { ids, idMap }
}
