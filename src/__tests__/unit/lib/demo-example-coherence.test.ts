// Cohérence EBIOS RM de l'exemple guidé de la démo : gravités, chaîne des ateliers, valeurs reconnues par l'interface.
import { beforeAll, describe, expect, it, vi } from 'vitest'
type Ligne = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- données JSON hétérogènes
const cree = vi.hoisted(() => ({} as Record<string, any>)) // eslint-disable-line @typescript-eslint/no-explicit-any -- idem
vi.mock('@/lib/prisma', () => {
  const table = (nom: string) => ({ createMany: async (a: { data: unknown }) => { cree[nom] = a.data } })
  const tx = {
    $queryRaw: async () => [],
    analyse: { findFirst: async () => null, count: async () => 0, create: async () => ({ id: 'a', nom: 'n' }) },
    cadrage: { create: async (a: { data: unknown }) => { cree.cadrage = a.data } },
    sourceRisque: table('sources'), partiePrenante: table('parties'), scenarioStrategique: table('strategiques'),
    scenarioOperationnel: table('operationnels'), risque: table('risques'), mesure: table('mesures'),
  }
  return { prisma: { $transaction: async (fn: (t: unknown) => unknown) => fn(tx) } }
})
import { createExampleAnalyse } from '@/lib/demo-example'
import { TYPES_ACTION_ELEMENTAIRE } from '@/lib/ebios-data'
import { FRAMEWORK_META } from '@/lib/frameworks-data'

beforeAll(async () => { await createExampleAnalyse('u', 'org') })
const strat = (id: string): Ligne => cree.strategiques.find((s: Ligne) => s.id === id)

describe('exemple guidé — cohérence EBIOS RM', () => {
  it('gravité du scénario stratégique = maximum des événements redoutés associés', () => {
    for (const s of cree.strategiques as Ligne[]) {
      const ids: string[] = s.evenementsRedoutesIds ?? [s.evenementRedouteRef]
      const ers = cree.cadrage.evenementsRedoutes.filter((e: Ligne) => ids.includes(e.id))
      expect(ers).toHaveLength(ids.length)
      expect(s.gravite, s.nom).toBe(Math.max(...ers.map((e: Ligne) => e.gravite)))
      expect(s.niveauRisque, s.nom).toBe(s.gravite * s.vraisemblance)
    }
  })
  it('chaque scénario stratégique retenu a un scénario opérationnel, de même gravité', () => {
    for (const s of cree.strategiques as Ligne[]) expect(cree.operationnels.some((o: Ligne) => o.scenarioStrategiqueId === s.id), s.nom).toBe(true)
    for (const o of cree.operationnels as Ligne[]) expect(o.gravite, o.nom).toBe(strat(o.scenarioStrategiqueId).gravite)
  })
  it('chaque scénario opérationnel donne un risque, de mêmes gravité, vraisemblance et événement redouté', () => {
    for (const o of cree.operationnels as Ligne[]) expect(cree.risques.some((r: Ligne) => r.scenarioOpId === o.id), o.nom).toBe(true)
    for (const r of cree.risques as Ligne[]) {
      const o = cree.operationnels.find((x: Ligne) => x.id === r.scenarioOpId)
      expect([r.gravite, r.vraisemblance], r.nom).toEqual([o.gravite, o.vraisemblance])
      expect(r.niveauRisque).toBe(r.gravite * r.vraisemblance)
      expect(r.niveauResiduel).toBe(r.graviteResiduelle * r.vraisemblanceResiduelle)
      const er = cree.cadrage.evenementsRedoutes.find((e: Ligne) => e.id === strat(o.scenarioStrategiqueId).evenementRedouteRef)
      expect(r.evenementRedouteRef, r.nom).toBe(er.description)
      expect(cree.mesures.some((m: Ligne) => m.risqueId === r.id), r.nom).toBe(true)
    }
  })
  it("types d'action reconnus par l'atelier 4", () => {
    const valides = TYPES_ACTION_ELEMENTAIRE.map(t => t.value)
    for (const o of cree.operationnels as Ligne[]) for (const a of o.actionsElementaires) expect(valides, a.nom).toContain(a.type)
  })
  it('MFA, bastion et sauvegarde sont prioritaires (P1 = le plus prioritaire)', () => {
    for (const motif of [/MFA/, /Bastion/, /Sauvegarde/]) {
      const m = cree.mesures.find((x: Ligne) => motif.test(x.nom))
      expect(m.priorite, m.nom).toBe(1)
    }
  })
  it('version HDS alignée sur le catalogue, aucune affirmation chiffrée ou de rang sans source', () => {
    expect(cree.cadrage.referentiels.find((r: Ligne) => r.nom.startsWith('HDS')).version).toBe(FRAMEWORK_META.HDS.version)
    expect(JSON.stringify(cree.sources)).not.toMatch(/premier ciblé/i)
  })
})
