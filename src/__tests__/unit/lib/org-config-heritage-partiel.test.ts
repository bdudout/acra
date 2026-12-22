// Recette 2026-12-16 E-K5 : l'héritage de configuration vers une filiale ne se fige plus à sa première modification.
// À la création de sa ligne, les valeurs héritées recopiées (colonnes non nullables) sont marquées « héritées »
// (`clesHeritees`) : seules les clés EXPLICITEMENT écrites sont détachées, les autres continuent de suivre le parent.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clesHeriteesALaCreation, clesHeriteesApresEcriture, resolveOrgConfig } from '@/lib/org-config'

type Row = Parameters<typeof resolveOrgConfig>[0][number]
const row = (o: Record<string, unknown>) => o as unknown as Row

describe('resolveOrgConfig : clés héritées d’une ligne de filiale (pure)', () => {
  it('la filiale a désactivé le registre IA ; le parent réactive les KRI : la filiale suit le parent pour les KRI', () => {
    const filiale = row({ id: 'f', registreIaActive: false, kriActive: false, clesHeritees: ['kriActive', 'quatreYeuxNiveau', 'quatreYeuxActions'] })
    const parent = row({ id: 'g', kriActive: true, registreIaActive: true, quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [] })
    const cfg = resolveOrgConfig([filiale, parent])
    expect(cfg.kriActive).toBe(true)
    expect(cfg.registreIaActive).toBe(false)
    expect(cfg.quatreYeuxNiveau).toBe('ACTIF')
  })
  it('ligne sans clesHeritees (existante, racine) : toutes ses valeurs restent propres (rétrocompatible)', () => {
    const cfg = resolveOrgConfig([row({ id: 'f', kriActive: false }), row({ id: 'g', kriActive: true })])
    expect(cfg.kriActive).toBe(false)
  })
  it('chaîne à 3 niveaux : une clé héritée sur la filiale ET sur le niveau intermédiaire remonte jusqu’à la racine', () => {
    const cfg = resolveOrgConfig([
      row({ id: 'f', conformiteNiveau: 'ORGANISATION', clesHeritees: ['conformiteNiveau'] }),
      row({ id: 'm', conformiteNiveau: 'ORGANISATION', clesHeritees: ['conformiteNiveau'] }),
      row({ id: 'g', conformiteNiveau: 'ENTITE' }),
    ])
    expect(cfg.conformiteNiveau).toBe('ENTITE')
  })
})

describe('clesHeriteesALaCreation / clesHeriteesApresEcriture (pure)', () => {
  it('création : toutes les colonnes recopiées sont héritées, sauf celles écrites', () => {
    const c = clesHeriteesALaCreation({ registreIaActive: false })
    expect(c).toContain('kriActive')
    expect(c).toContain('quatreYeuxNiveau')
    expect(c).not.toContain('registreIaActive')
  })
  it('écriture : les clés écrites sont détachées ; niveau et actions du quatre yeux se détachent ensemble', () => {
    expect(clesHeriteesApresEcriture(['kriActive', 'registreIaActive', 'quatreYeuxNiveau', 'quatreYeuxActions'], { kriActive: true, quatreYeuxActions: ['INCIDENT'] }))
      .toEqual(['registreIaActive'])
    expect(clesHeriteesApresEcriture([], { kriActive: true })).toEqual([])
  })
})

const m = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), upsert: vi.fn(), findMany: vi.fn(), org: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  organizationConfig: { findUnique: m.find, update: m.update, upsert: m.upsert, findMany: m.findMany },
  organization: { findUnique: m.org },
  configuration: { findUnique: async () => null },
} }))
import { upsertOrgConfig } from '@/lib/org-config.server'

describe('upsertOrgConfig : héritage partiel', () => {
  beforeEach(() => { Object.values(m).forEach(f => f.mockReset()); m.update.mockResolvedValue({}); m.upsert.mockResolvedValue({}) })
  it('création de la ligne d’une filiale : clé écrite propre, autres marquées héritées', async () => {
    m.find.mockResolvedValue(null)
    m.org.mockResolvedValue({ path: '/g/f/' })
    m.findMany.mockResolvedValue([{ id: 'g', kriActive: false }])
    await upsertOrgConfig('f', { registreIaActive: false })
    const arg = m.upsert.mock.calls[0][0]
    expect(arg.create.registreIaActive).toBe(false)
    expect(arg.create.clesHeritees).toContain('kriActive')
    expect(arg.create.clesHeritees).not.toContain('registreIaActive')
  })
  it('ligne existante : la clé écrite sort des clés héritées', async () => {
    m.find.mockResolvedValue({ id: 'f', clesHeritees: ['kriActive', 'registreIaActive'] })
    await upsertOrgConfig('f', { kriActive: true })
    expect(m.update).toHaveBeenCalledWith({ where: { id: 'f' }, data: { kriActive: true, clesHeritees: ['registreIaActive'] } })
  })
})
