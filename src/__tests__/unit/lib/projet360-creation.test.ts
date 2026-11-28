/**
 * Création d'un projet 360 depuis une proposition MCP : l'analyse et son peuplement sont
 * écrits dans UNE transaction — un échec du peuplement ne laisse pas d'analyse orpheline
 * (sinon une seconde acceptation créerait un doublon).
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

const txAnalyseCreate = vi.fn(async (..._a: unknown[]) => ({ id: 'an-new' }))
const globalAnalyseCreate = vi.fn(async (..._a: unknown[]) => ({ id: 'hors-tx' }))
const tx = { analyse: { create: txAnalyseCreate } }
const transaction = vi.fn(async (cb: (t: unknown) => unknown, _o?: unknown) => cb(tx))
vi.mock('@/lib/prisma', () => ({ prisma: { analyse: { create: (...a: unknown[]) => globalAnalyseCreate(...a) }, $transaction: (cb: (t: unknown) => unknown, o?: unknown) => transaction(cb, o) } }))
const populate = vi.fn(async (..._a: unknown[]) => ({ answers: 3, risks: 2 }))
vi.mock('@/lib/projet360.server', () => ({ populateProjet360: (...a: unknown[]) => populate(...a) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ qualificationQuestionnaire: {} })) }))

import { creerProjet360 } from '@/lib/projet360-creation.server'

const P = { nom: 'Espace adhérent', secteur: 'Santé / Médico-social', patternsArchi: ['EXPOSITION_INTERNET'] } as never
const opts = { userId: 'u1', organizationId: 'orgA' }

beforeEach(() => { vi.clearAllMocks() })

describe('creerProjet360 — transactionnel', () => {
  it('sans client fourni : ouvre une transaction ; analyse et peuplement passent par ce client', async () => {
    expect(await creerProjet360(P, opts)).toEqual({ id: 'an-new', population: { answers: 3, risks: 2 } })
    expect(transaction).toHaveBeenCalledTimes(1)
    expect(globalAnalyseCreate).not.toHaveBeenCalled()
    expect(populate.mock.calls[0][0]).toBe('an-new')
    expect(populate.mock.calls[0][4]).toBe(tx)
  })
  it('avec le client d’une transaction appelante : n’en ouvre pas d’autre', async () => {
    await creerProjet360(P, opts, tx as never)
    expect(transaction).not.toHaveBeenCalled()
    expect(txAnalyseCreate).toHaveBeenCalledTimes(1)
    expect(populate.mock.calls[0][4]).toBe(tx)
  })
  it('échec du peuplement → l’erreur sort de la transaction (rollback de l’analyse)', async () => {
    populate.mockRejectedValueOnce(new Error('boom'))
    await expect(creerProjet360(P, opts)).rejects.toThrow('boom')
    expect(globalAnalyseCreate).not.toHaveBeenCalled()
  })
})
