/**
 * Singleton d'instance `Configuration` (id « global ») — E-K3 (recette 2026-12-16).
 * Sur une installation neuve la ligne n'existe pas : toute écriture de réglage
 * d'instance doit la créer (échelles par défaut) au lieu d'échouer en 500.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

const { upsert } = vi.hoisted(() => ({ upsert: vi.fn(async (a: { create: object }) => a.create) }))
vi.mock('@/lib/prisma', () => ({ prisma: { configuration: { upsert } } }))

import { ROOT_ORG_ID, globalConfigurationCreate, updateGlobalConfiguration } from '@/lib/configuration-server'
import { buildDefaultConfig } from '@/lib/configuration-defaults'

beforeEach(() => vi.clearAllMocks())

describe('globalConfigurationCreate — valeurs de création du singleton', () => {
  it('reprend les échelles par défaut (4 niveaux, mode quantitatif) et l’id global', () => {
    const d = buildDefaultConfig(4)
    const c = globalConfigurationCreate()
    expect(c.id).toBe(ROOT_ORG_ID)
    expect(c.nbNiveaux).toBe(4)
    expect(c.echelleGravite).toEqual(d.echelleGravite)
    expect(c.echelleVraisemblance).toEqual(d.echelleVraisemblance)
    expect(c.seuilsMatrice).toEqual(d.seuilsMatrice)
    expect(c.matriceMode).toBe('QUANTITATIVE')
  })

  it('applique les réglages fournis par-dessus les défauts', () => {
    expect(globalConfigurationCreate({ apiEnabled: true }).apiEnabled).toBe(true)
  })
})

describe('updateGlobalConfiguration — écriture tolérante à l’absence de ligne', () => {
  it('fait un upsert sur « global » : création avec défauts + réglage, mise à jour du seul réglage', async () => {
    await updateGlobalConfiguration({ modulesPolicy: { risques: 'FORCE_ON' } })
    expect(upsert).toHaveBeenCalledTimes(1)
    const arg = upsert.mock.calls[0][0] as unknown as { where: { id: string }; create: Record<string, unknown>; update: Record<string, unknown> }
    expect(arg.where).toEqual({ id: 'global' })
    expect(arg.update).toEqual({ modulesPolicy: { risques: 'FORCE_ON' } })
    expect(arg.create.modulesPolicy).toEqual({ risques: 'FORCE_ON' })
    expect(arg.create.echelleGravite).toEqual(buildDefaultConfig(4).echelleGravite)
  })

  it('transmet la sélection demandée', async () => {
    await updateGlobalConfiguration({ apiEnabled: true }, { apiEnabled: true, mcpEnabled: true })
    const arg = upsert.mock.calls[0][0] as unknown as { select: object }
    expect(arg.select).toEqual({ apiEnabled: true, mcpEnabled: true })
  })
})
