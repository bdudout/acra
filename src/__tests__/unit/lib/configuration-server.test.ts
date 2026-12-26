import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  organizationConfig: { findUnique: vi.fn() }, organization: { findMany: vi.fn() }, configuration: { findUnique: vi.fn(), findMany: vi.fn() },
}))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
import { getClasseurs, resolveEffectiveScalesScope } from '@/lib/configuration-server'

describe('resolveEffectiveScalesScope', () => {
  it('force une échelle par organisation pour une démo publique', () => {
    expect(resolveEffectiveScalesScope('SHARED', true)).toBe('PER_ORG')
  })

  it('respecte le choix d’instance hors démo', () => {
    expect(resolveEffectiveScalesScope('SHARED', false)).toBe('SHARED')
    expect(resolveEffectiveScalesScope('PER_ORG', false)).toBe('PER_ORG')
  })
})

describe('getClasseurs — chaque risque avec l’échelle de son organisation', () => {
  const deux = [{ scoreMin: 1, scoreMax: 10, label: 'Vert', couleur: '#22c55e' }, { scoreMin: 11, scoreMax: 25, label: 'Rouge', couleur: '#ef4444' }]
  const orgs = [{ id: 'g', path: '/g/' }, { id: 'f1', path: '/g/f1/' }, { id: 'f2', path: '/g/f2/' }, { id: 'x', path: '/x/' }]
  beforeEach(() => {
    vi.clearAllMocks()
    db.organization.findMany.mockImplementation(async (a: { where: { id: { in: string[] } } }) => orgs.filter(o => a.where.id.in.includes(o.id)))
    db.configuration.findMany.mockResolvedValue([{ id: 'g', nbNiveaux: 4, seuilsMatrice: deux }, { id: 'f2', nbNiveaux: 4, seuilsMatrice: [{ scoreMin: 1, scoreMax: 25, label: 'Unique', couleur: '#22c55e' }] }])
    db.configuration.findUnique.mockResolvedValue({ id: 'global', nbNiveaux: 4, seuilsMatrice: deux })
  })
  it('par organisation : ligne la plus proche, sinon échelle livrée ; nombre de requêtes fixe', async () => {
    db.organizationConfig.findUnique.mockResolvedValue({ scalesScope: 'PER_ORG' })
    const classeurDe = await getClasseurs(['f1', 'f2', 'x', 'f1', null])
    expect(['f1', 'f2', 'x'].map(o => classeurDe(o)({ score: 9 })?.label)).toEqual(['Vert', 'Unique', 'Majeur'])
    expect(db.organization.findMany).toHaveBeenCalledTimes(1)
    expect(db.configuration.findMany).toHaveBeenCalledTimes(1)
  })
  it('échelle commune : la même pour toutes', async () => {
    db.organizationConfig.findUnique.mockResolvedValue({ scalesScope: 'SHARED' })
    const classeurDe = await getClasseurs(['f1', 'x'])
    expect(['f1', 'x'].map(o => classeurDe(o)({ score: 12 })?.label)).toEqual(['Rouge', 'Rouge'])
    expect(db.organization.findMany).not.toHaveBeenCalled()
  })
})
