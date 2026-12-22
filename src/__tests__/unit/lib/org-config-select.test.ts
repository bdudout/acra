/** Toute option de la configuration d'organisation doit être lue en base, sinon son réglage est ignoré. */
import { describe, expect, it, vi } from 'vitest'
const db = vi.hoisted(() => ({
  organization: { findUnique: vi.fn() },
  organizationConfig: { findMany: vi.fn() },
  configuration: { findUnique: vi.fn(async () => null) },
}))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
import { CONFIG_SELECT, getOrgConfig } from '@/lib/org-config.server'
import { DEFAULT_ORG_CONFIG } from '@/lib/org-config'

describe('lecture de la configuration d’organisation', () => {
  it('toutes les activations de modules (champs …Active) sont sélectionnées', () => {
    const actives = Object.keys(DEFAULT_ORG_CONFIG).filter(k => k.endsWith('Active'))
    expect(actives).toEqual(expect.arrayContaining(['homologationsActive', 'recertificationActive', 'registreIaActive']))
    // doubleValidationActive est DÉRIVÉ du niveau du quatre yeux (colonne obsolète, plus lue).
    expect(actives.filter(k => k !== 'doubleValidationActive' && !(k in CONFIG_SELECT))).toEqual([])
    expect(CONFIG_SELECT).toMatchObject({ quatreYeuxNiveau: true, quatreYeuxActions: true, validationAnalyseSystematique: true })
    expect('doubleValidationActive' in CONFIG_SELECT).toBe(false)
  })
  it('politique d’instance quatreYeux : FORCE_ON impose ACTIF (et le booléen dérivé), FORCE_OFF désactive', async () => {
    db.organization.findUnique.mockResolvedValue({ path: '/o1/' })
    db.organizationConfig.findMany.mockResolvedValue([{ id: 'o1', quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] }])
    db.configuration.findUnique.mockResolvedValueOnce({ modulesPolicy: { quatreYeux: 'FORCE_ON' } } as never)
    const on = await getOrgConfig('o1')
    expect(on.quatreYeuxNiveau).toBe('ACTIF')
    expect(on.doubleValidationActive).toBe(true)
    db.configuration.findUnique.mockResolvedValueOnce({ modulesPolicy: { quatreYeux: 'FORCE_OFF' } } as never)
    const off = await getOrgConfig('o1')
    expect(off.quatreYeuxNiveau).toBe('DESACTIVE')
    expect(off.doubleValidationActive).toBe(false)
    const perOrg = await getOrgConfig('o1')
    expect(perOrg).toMatchObject({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'], doubleValidationActive: true })
  })
  it('un chemin matérialisé vide ou dégénéré retombe sur l’organisation elle-même', async () => {
    db.organization.findUnique.mockResolvedValue({ path: '/' })
    db.organizationConfig.findMany.mockResolvedValue([{ id: 'o1', homologationsActive: true }])
    const cfg = await getOrgConfig('o1')
    expect(db.organizationConfig.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['o1'] } })
    expect(cfg.homologationsActive).toBe(true)
  })
})
