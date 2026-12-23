// @vitest-environment node
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ agg: vi.fn(), missions: vi.fn(), campagnes: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { document: { aggregate: m.agg }, auditMission: { findMany: m.missions }, campagneControle: { findMany: m.campagnes } } }))

import { QUOTA_DEFAUT_MO, QUOTA_DEMO_MO, quotaStockageOctets, tailleRapports } from '@/lib/stockage-quota'
import { octetsStockes, refusQuotaStockage } from '@/lib/stockage-quota.server'

const MO = 1024 * 1024
beforeEach(() => {
  vi.unstubAllEnvs()
  m.agg.mockReset().mockResolvedValue({ _sum: { taille: 3 * MO } })
  m.missions.mockReset().mockResolvedValue([{ rapports: [{ taille: 2 * MO }, { taille: 'x' }] }, { rapports: null }])
  m.campagnes.mockReset().mockResolvedValue([{ rapports: [{ taille: MO }] }])
})

describe('quota de stockage par organisation', () => {
  it('défaut, défaut démo plus bas, surcharge par DOCUMENT_QUOTA_MO (valeur invalide ignorée)', () => {
    expect(QUOTA_DEMO_MO).toBeLessThan(QUOTA_DEFAUT_MO)
    expect(quotaStockageOctets({})).toBe(QUOTA_DEFAUT_MO * MO)
    expect(quotaStockageOctets({ ACRA_DEMO_MODE: 'true' })).toBe(QUOTA_DEMO_MO * MO)
    expect(quotaStockageOctets({ ACRA_DEMO_MODE: 'true', DOCUMENT_QUOTA_MO: '42' })).toBe(42 * MO)
    for (const v of ['', '0', '-5', 'abc']) expect(quotaStockageOctets({ DOCUMENT_QUOTA_MO: v })).toBe(QUOTA_DEFAUT_MO * MO)
  })
  it('somme robuste des rapports stockés en JSON', () => {
    expect(tailleRapports([{ taille: 5 }, { taille: -3 }, {}, null, 'x'])).toBe(5)
    expect(tailleRapports(null)).toBe(0)
  })
  it('compte documents, rapports d’audit et rapports de campagne de l’organisation seule', async () => {
    expect(await octetsStockes('o')).toBe(6 * MO)
    for (const f of [m.agg, m.missions, m.campagnes]) expect(f.mock.calls[0][0].where).toEqual({ organizationId: 'o' })
  })
  it('refuse (413, code stable) le dépôt qui dépasserait le quota, accepte celui qui l’atteint', async () => {
    vi.stubEnv('DOCUMENT_QUOTA_MO', '10')
    expect(await refusQuotaStockage('o', 4 * MO)).toBeNull()
    const r = await refusQuotaStockage('o', 4 * MO + 1)
    expect(r?.status).toBe(413)
    expect(await r?.json()).toEqual({ error: 'quota_stockage_depasse' })
  })
  it('l’insertion d’un modèle de document vérifie aussi le quota avant d’écrire', () => {
    const src = readFileSync('src/app/api/documents/template/route.ts', 'utf8')
    expect(src).toMatch(/await refusQuotaStockage\(orgId, bytes\.length\)[\s\S]*\.put\(storageKey/)
  })
  it('les quatre routes de dépôt vérifient le quota AVANT d’écrire et partagent la limite de débit des dépôts', () => {
    for (const route of ['documents', 'analyses/[id]/fichiers', 'audit/missions/[id]/rapports', 'controles/campagnes/[id]/rapports']) {
      const src = readFileSync(`src/app/api/${route}/route.ts`, 'utf8')
      const quota = src.indexOf('await refusQuotaStockage(')
      expect(quota, route).toBeGreaterThan(0)
      expect(quota, route).toBeLessThan(src.indexOf('.put(storageKey'))
      expect(src, route).toContain("rateLimit: { bucket: 'depot-fichier', ...LIMIT_UPLOAD }")
    }
  })
})
