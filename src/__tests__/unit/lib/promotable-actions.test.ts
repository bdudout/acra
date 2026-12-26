// Promotion d'une mesure : le lien d'origine désigne la mesure exacte (`ref`), pour que l'action la couvre (R3).
import { expect, it, vi } from 'vitest'
vi.mock('@/lib/prisma', () => ({ prisma: {
  mesure: { findMany: vi.fn(async () => [{ id: 'me1', nom: 'MFA', analyseId: 'a1' }]) },
  incident: { findMany: vi.fn(async () => [{ id: 'i1', intitule: 'Incident', statut: 'DECLARE' }]) },
} }))
import { prisma } from '@/lib/prisma'
import { gatherPromotableActions } from '@/lib/promotable-actions.server'

it('mesure : ANALYSE + ref = mesure ; incident : targetId = incident', async () => {
  const r = await gatherPromotableActions('o', { incidentsActive: true }, { id: 'u1', role: 'ANALYSTE' })
  expect(r.map(a => a.originLien)).toEqual([{ type: 'ANALYSE', targetId: 'a1', ref: 'me1', label: 'MFA' }, { type: 'INCIDENT', targetId: 'i1', label: 'Incident' }])
  // Seules les analyses lisibles par l'utilisateur : la clause d'accès borne la requête.
  expect(JSON.stringify(vi.mocked(prisma.mesure.findMany).mock.calls[0][0])).toContain('u1')
})
