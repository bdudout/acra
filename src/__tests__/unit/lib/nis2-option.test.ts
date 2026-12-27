// Option `nis2Active` (R7) : défaut oui, héritée, gouvernée par l'instance ; lien du menu ; lecture groupée des configurations.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ orgs: vi.fn(), org: vi.fn(), cfgs: vi.fn(), inst: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { organization: { findMany: m.orgs, findUnique: m.org }, organizationConfig: { findMany: m.cfgs }, configuration: { findUnique: m.inst } } }))
import { BOOL_KEYS, DEFAULT_ORG_CONFIG, resolveOrgConfig, type RawOrgConfig } from '@/lib/org-config'
import { getOrgConfig, getOrgConfigs } from '@/lib/org-config.server'
import { GOVERNABLE_MODULES } from '@/lib/module-policy'
import { menuDuChamp } from '@/lib/fonctionnalites-menus'
import { buildNav, type NavModules } from '@/lib/navigation'
import { lienNis2, lienNis2Visible } from '@/lib/nis2-preparation.server'
import type { UserRole } from '@/lib/permissions'

beforeEach(() => { vi.resetAllMocks(); m.orgs.mockResolvedValue([]); m.cfgs.mockResolvedValue([]); m.inst.mockResolvedValue(null) })

it('modèle à 3 niveaux', () => {
  expect(DEFAULT_ORG_CONFIG.nis2Active).toBe(true)
  expect(resolveOrgConfig([null, { nis2Active: false } as RawOrgConfig]).nis2Active).toBe(false)
  expect(BOOL_KEYS as readonly string[]).toContain('nis2Active')
  expect(GOVERNABLE_MODULES as readonly string[]).toContain('nis2')
  expect(menuDuChamp('nis2Active')).toBe('conformite')
})

it('getOrgConfigs : même résultat que getOrgConfig, en trois lectures', async () => {
  const chemins: Record<string, string> = { a: '/r/a/', b: '/r/b/' }
  m.orgs.mockResolvedValue([{ id: 'a', path: '/r/a/' }, { id: 'b', path: '/r/b/' }])
  m.org.mockImplementation(async ({ where }: { where: { id: string } }) => ({ path: chemins[where.id] }))
  const lignes = [{ id: 'r', nis2Active: false, incidentsActive: true, clesHeritees: [] }, { id: 'b', nis2Active: true, clesHeritees: [] }]
  m.cfgs.mockImplementation(async ({ where }: { where: { id: { in: string[] } } }) => lignes.filter(l => where.id.in.includes(l.id)))
  m.inst.mockResolvedValue({ modulesPolicy: { incidents: 'FORCE_OFF' } })
  const groupe = await getOrgConfigs(['a', 'b', 'a'])
  expect([m.orgs, m.cfgs, m.inst].map(f => f.mock.calls.length)).toEqual([1, 1, 1])
  for (const id of ['a', 'b']) expect(groupe.get(id)).toEqual(await getOrgConfig(id))
  expect(groupe.get('a')?.nis2Active).toBe(false)
  expect(groupe.get('b')?.incidentsActive).toBe(false)
})

describe('menu', () => {
  const cles = (role: UserRole, nis2: boolean) => JSON.stringify(buildNav(role, { registre: true, nis2 } as unknown as NavModules)).includes('nis2')
  it('lecteurs de la conformité seulement, si le lien est pertinent', () => {
    for (const r of ['ANALYSTE', 'RSSI', 'ADMIN', 'DPO', 'CONFORMITE'] as const) { expect(cles(r, true)).toBe(true); expect(cles(r, false)).toBe(false) }
    for (const r of ['LECTEUR', 'METIER'] as const) expect(cles(r, true)).toBe(false)
  })
})

describe('lienNis2Visible', () => {
  const org = (o: object) => m.org.mockResolvedValue({ path: '/r/a/', secteursActivite: [], preparationNis2: null, conformites: [], ...o })
  it('option éteinte, sans organisation ou sans droit : aucune requête', async () => {
    expect(await lienNis2Visible('a', 'RSSI', { nis2Active: false })).toBe(false)
    expect(await lienNis2Visible(null, 'RSSI', { nis2Active: true })).toBe(false)
    expect(await lienNis2Visible('a', 'LECTEUR', { nis2Active: true })).toBe(false)
    expect(m.org).not.toHaveBeenCalled()
  })
  it('statut, évaluation ReCyF ou secteur visé, même hérité ; jamais si « non concernée »', async () => {
    const voir = () => lienNis2Visible('a', 'RSSI', { nis2Active: true })
    org({}); expect(await voir()).toBe(false)
    org({ conformites: [{ id: 'c' }] }); expect(await voir()).toBe(true)
    org({ preparationNis2: { statut: 'ESSENTIELLE' } }); expect(await voir()).toBe(true)
    org({ secteursActivite: ['SANTE'] }); expect(await voir()).toBe(true)
    org({ secteursActivite: ['SANTE'], preparationNis2: { statut: 'NON_CONCERNEE' } }); expect(await voir()).toBe(false)
    // « Non concernée » : rien dans le menu, un lien discret sur Conformité pour qui gère.
    org({ preparationNis2: { statut: 'NON_CONCERNEE' } })
    expect(await lienNis2('a', 'RSSI', { nis2Active: true })).toBe('revoir')
    expect(await lienNis2('a', 'ANALYSTE', { nis2Active: true })).toBeNull()
    // Un suivi ReCyF vide ne compte pas.
    expect(m.org.mock.calls[0][0].select.conformites.where).toEqual({ referentiel: 'RECYF', NOT: { entries: { equals: [] } } })
    org({ preparationNis2: { statut: 'A_DETERMINER', reponses: { type: 'ENTREPRISE', secteur: 'BUREAU_ENREGISTREMENT' } } }); expect(await voir()).toBe(true)
    m.orgs.mockResolvedValue([{ id: 'r', secteursActivite: ['ENERGIE'] }]); org({}); expect(await voir()).toBe(true)
  })
})
