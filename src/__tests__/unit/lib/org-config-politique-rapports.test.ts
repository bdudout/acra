// D14d × politique d'instance : FORCE_OFF sur rapportsGrc interdit les rapports partout, arrêtés réglementaires compris ;
// une coupure par l'organisation seule laisse les arrêtés réglementaires accessibles avec leur module.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ politique: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  organization: { findUnique: vi.fn(async () => ({ path: '/o1/' })) },
  organizationConfig: { findMany: vi.fn(async () => [{ id: 'o1', reglementaireActive: true, rapportsGrcActive: false }]) },
  configuration: { findUnique: m.politique },
} }))
import { getOrgConfig } from '@/lib/org-config.server'
import { accesModuleRapports, rapportsDisponibles } from '@/lib/rapport-model'

beforeEach(() => vi.clearAllMocks())

describe('getOrgConfig — rapports et politique d\'instance', () => {
  it('coupure par l\'organisation : R-TIC reste disponible', async () => {
    m.politique.mockResolvedValue({ modulesPolicy: {} })
    const cfg = await getOrgConfig('o1')
    expect(rapportsDisponibles(cfg).map(r => r.code)).toEqual(['R-TIC'])
    expect(accesModuleRapports(cfg)).toBe(true)
  })
  it('FORCE_OFF d\'instance : aucun rapport, même réglementaire', async () => {
    m.politique.mockResolvedValue({ modulesPolicy: { rapportsGrc: 'FORCE_OFF' } })
    const cfg = await getOrgConfig('o1')
    expect(rapportsDisponibles(cfg)).toEqual([])
    expect(accesModuleRapports(cfg)).toBe(false)
  })
})
