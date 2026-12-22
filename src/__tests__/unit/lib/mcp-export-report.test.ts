// export_report (grammaire MCP §7.1) : renvoie la dernière édition ARRÊTÉE (validée ou diffusée) d'un rapport du catalogue,
// bornée à l'organisation de la clé, enveloppée ; jamais de création d'édition ; journalisation EXPORT si une donnée sort.
// Et l'enveloppe serveur des outils list_ (qualité comptée dans l'organisation de la clé).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), groupBy: vi.fn(),
  auditLog: vi.fn(async () => {}),
  cfg: { rapportsGrcActive: true, reglementaireActive: true, incidentsActive: true } as Record<string, unknown>,
  acteur: { value: { userId: 'u1', role: 'RSSI' } as { userId: string; role: string } | null },
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    rapportEdition: { findFirst: h.findFirst, create: h.create, update: h.update },
    riskItem: { groupBy: h.groupBy }, incident: { groupBy: h.groupBy }, arrangementTic: { groupBy: h.groupBy },
  },
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => h.cfg) }))
vi.mock('@/lib/mcp/acteur.server', () => ({ acteurMcp: vi.fn(async () => h.acteur.value) }))
vi.mock('@/lib/logger', () => ({ auditLog: h.auditLog, logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { exportReportTool } from '@/lib/mcp/tools-export.server'
import { avecEnveloppe } from '@/lib/mcp/enveloppe.server'
import { toolText, type McpTool } from '@/lib/mcp/protocol'
import type { McpContext } from '@/lib/mcp/tools.server'

const ctx = { organizationId: 'orgA', keyId: 'k1', acteur: { userId: 'u1', role: 'RSSI' as const } }
const parse = (r: { content: { text: string }[] }) => JSON.parse(r.content[0].text)
const EDITION = { id: 'ed1', code: 'R-TIC', statut: 'VALIDE', langue: 'fr', periodeDebut: new Date('2025-01-01'), periodeFin: new Date('2025-12-31'), valideLe: new Date('2026-01-10'), diffuseLe: null, createdAt: new Date('2026-01-05'), contenu: { sections: [] } }

beforeEach(() => {
  h.findFirst.mockReset(); h.create.mockReset(); h.update.mockReset(); h.groupBy.mockReset(); h.auditLog.mockClear()
  h.cfg = { rapportsGrcActive: true, reglementaireActive: true, incidentsActive: true }
  h.acteur.value = { userId: 'u1', role: 'RSSI' }
})

describe('export_report', () => {
  it('code du catalogue → dernière édition arrêtée de l’org, enveloppée, journalisée EXPORT', async () => {
    h.findFirst.mockResolvedValue(EDITION)
    const res = await exportReportTool.handler({ code: 'REGISTRE-TIC', periode: 'derniere', format: 'json' }, ctx)
    expect(res.isError).toBeUndefined()
    const q = h.findFirst.mock.calls[0][0]
    expect(q.where).toMatchObject({ organizationId: 'orgA', code: 'R-TIC', statut: { in: ['VALIDE', 'DIFFUSE'] } })
    const out = parse(res)
    expect(out).toMatchObject({ page: 1, taille: 1, total: 1, qualite: null, source: { organisation: 'orgA', edition: 'ed1' } })
    expect(out.data[0]).toMatchObject({ id: 'ed1', code: 'R-TIC', statut: 'VALIDE', periodeDebut: '2025-01-01', periodeFin: '2025-12-31', contenu: { sections: [] } })
    expect(h.auditLog).toHaveBeenCalledWith('EXPORT', expect.objectContaining({ userId: 'u1', organizationId: 'orgA', targetType: 'rapport-edition', targetId: 'ed1' }))
    expect(h.create).not.toHaveBeenCalled(); expect(h.update).not.toHaveBeenCalled()
  })
  it('période ISO : édition contenue dans la période ; format par défaut json', async () => {
    h.findFirst.mockResolvedValue(null)
    await exportReportTool.handler({ code: 'R-INC-1', periode: { debut: '2026-01-01', fin: '2026-03-31' } }, ctx)
    const w = h.findFirst.mock.calls[0][0].where
    expect(w).toMatchObject({ organizationId: 'orgA', code: 'R-INC-1' })
    expect(w.periodeDebut.gte.toISOString().slice(0, 10)).toBe('2026-01-01')
    expect(w.periodeFin.lte.toISOString().slice(0, 10)).toBe('2026-03-31')
  })
  it('code inconnu ou sans édition figée → résultat vide, sans requête ni journal', async () => {
    for (const code of ['NIMPORTE', 'MATURITE']) {
      const out = parse(await exportReportTool.handler({ code, periode: 'derniere' }, ctx))
      expect(out).toMatchObject({ data: [], total: 0, source: { organisation: 'orgA', edition: null } })
    }
    expect(h.findFirst).not.toHaveBeenCalled()
    expect(h.auditLog).not.toHaveBeenCalled()
  })
  it('aucune édition arrêtée → résultat vide, pas de journal EXPORT', async () => {
    h.findFirst.mockResolvedValue(null)
    const out = parse(await exportReportTool.handler({ code: 'REGISTRE-TIC', periode: 'derniere' }, ctx))
    expect(out).toMatchObject({ data: [], total: 0 })
    expect(h.auditLog).not.toHaveBeenCalled()
  })
  it('format autre que json → code stable format_non_supporte', async () => {
    const res = await exportReportTool.handler({ code: 'REGISTRE-TIC', periode: 'derniere', format: 'pdf' }, ctx)
    expect(res.isError).toBe(true)
    expect(res.content[0].text).toMatch(/^format_non_supporte/)
    expect(h.findFirst).not.toHaveBeenCalled()
  })
  it('période invalide → periode_invalide', async () => {
    for (const periode of [{ debut: 'x', fin: '2026-01-01' }, { debut: '2026-05-01', fin: '2026-01-01' }, 'hier', { debut: '2026-02-30', fin: '2026-03-31' }, { debut: '2026-01-01', fin: '2026-13-01' }, { debut: '2026-04-31', fin: '2026-05-01' }]) {
      const res = await exportReportTool.handler({ code: 'REGISTRE-TIC', periode }, ctx)
      expect(res.content[0].text, JSON.stringify(periode)).toMatch(/^periode_invalide/)
    }
    expect(h.findFirst).not.toHaveBeenCalled()
  })
  it('D14d : module Rapports GRC inactif mais réglementaire actif → arrêté réglementaire servi ; les autres refusés', async () => {
    h.cfg = { rapportsGrcActive: false, reglementaireActive: true, incidentsActive: true }
    h.findFirst.mockResolvedValue(EDITION)
    expect(parse(await exportReportTool.handler({ code: 'REGISTRE-TIC' }, ctx)).total).toBe(1)
    expect((await exportReportTool.handler({ code: 'R-INC-1' }, ctx)).content[0].text).toMatch(/^module_inactif/)
  })
  it('module Rapports GRC inactif, rôle non lecteur ou clé sans membre → refus avant toute lecture', async () => {
    h.cfg = { rapportsGrcActive: false }
    expect((await exportReportTool.handler({ code: 'REGISTRE-TIC' }, ctx)).content[0].text).toMatch(/^module_inactif/)
    h.cfg = { rapportsGrcActive: true }; h.acteur.value = { userId: 'u2', role: 'LECTEUR' }
    expect((await exportReportTool.handler({ code: 'REGISTRE-TIC' }, ctx)).content[0].text).toMatch(/^role_non_autorise/)
    h.acteur.value = null
    expect((await exportReportTool.handler({ code: 'REGISTRE-TIC' }, ctx)).content[0].text).toMatch(/^cle_sans_membre/)
    expect(h.findFirst).not.toHaveBeenCalled()
  })
  it('module source inactif (rapportsDisponibles) : REGISTRE-TIC sans réglementaire, R-RAD sans appétence', async () => {
    h.cfg = { rapportsGrcActive: true, reglementaireActive: false, registreRisquesActive: true, appetenceActive: true }
    expect((await exportReportTool.handler({ code: 'REGISTRE-TIC' }, ctx)).content[0].text).toMatch(/^module_inactif/)
    h.cfg = { rapportsGrcActive: true, registreRisquesActive: true, appetenceActive: false }
    expect((await exportReportTool.handler({ code: 'R-RAD' }, ctx)).content[0].text).toMatch(/^module_inactif/)
    expect((await exportReportTool.handler({ code: 'APPETENCE-EXPORT' }, ctx)).content[0].text).toMatch(/^module_inactif/)
    h.cfg = { rapportsGrcActive: true, registreRisquesActive: true, appetenceActive: true }
    h.findFirst.mockResolvedValue(null)
    expect((await exportReportTool.handler({ code: 'R-RAD' }, ctx)).isError).toBeUndefined()
    expect(h.findFirst).toHaveBeenCalledTimes(1)
  })
  it('contenu trop volumineux → export_trop_volumineux, sans journal', async () => {
    h.findFirst.mockResolvedValue({ ...EDITION, contenu: { gros: 'x'.repeat(1_100_000) } })
    const res = await exportReportTool.handler({ code: 'REGISTRE-TIC' }, ctx)
    expect(res.isError).toBe(true)
    expect(res.content[0].text).toMatch(/^export_trop_volumineux/)
    expect(h.auditLog).not.toHaveBeenCalled()
  })
  it('langue facultative : filtre l’édition ; invalide → langue_invalide', async () => {
    h.findFirst.mockResolvedValue(null)
    await exportReportTool.handler({ code: 'REGISTRE-TIC', langue: 'de' }, ctx)
    expect(h.findFirst.mock.calls[0][0].where).toMatchObject({ langue: 'de' })
    await exportReportTool.handler({ code: 'REGISTRE-TIC' }, ctx)
    expect(h.findFirst.mock.calls[1][0].where.langue).toBeUndefined()
    expect((await exportReportTool.handler({ code: 'REGISTRE-TIC', langue: 'pt' }, ctx)).content[0].text).toMatch(/^langue_invalide/)
  })
  it('argument inconnu (dont organizationId) refusé', async () => {
    const res = await exportReportTool.handler({ code: 'REGISTRE-TIC', organizationId: 'orgB' }, ctx)
    expect(res.content[0].text).toMatch(/^argument_inconnu/)
  })
})

describe('avecEnveloppe (outils list_)', () => {
  const brut: McpTool<McpContext> = { name: 'read_risk_register', description: 'd', inputSchema: { type: 'object' }, handler: async () => toolText({ pagination: { page: 2, taille: 25, total: 40, pages: 2 }, risques: [{ id: 'r1' }] }) }
  it('conserve la réponse dans data, pagination reprise, qualité comptée dans l’org de la clé', async () => {
    h.groupBy.mockResolvedValue([{ statutQualite: 'VALIDE', contestee: false, _count: { _all: 4 } }, { statutQualite: 'BROUILLON', contestee: true, _count: { _all: 1 } }])
    const out = parse(await avecEnveloppe(brut, { qualite: 'riskItem' })({}, ctx))
    expect(h.groupBy.mock.calls[0][0].where).toEqual({ organizationId: 'orgA' })
    expect(out).toMatchObject({ page: 2, taille: 25, total: 40, qualite: { brouillon: 1, valide: 4, valide4yeux: 0, contestees: 1 }, source: { organisation: 'orgA', edition: null } })
    expect(out.data.risques).toEqual([{ id: 'r1' }])
    expect(typeof out.asOf).toBe('string')
  })
  it('sans statut qualité : qualite null, aucune requête ; une erreur d’outil passe telle quelle', async () => {
    expect(parse(await avecEnveloppe(brut, null)({}, ctx)).qualite).toBeNull()
    expect(h.groupBy).not.toHaveBeenCalled()
    const ko: McpTool<McpContext> = { ...brut, handler: async () => ({ content: [{ type: 'text', text: 'module_inactif : x' }], isError: true }) }
    expect(await avecEnveloppe(ko, { qualite: 'riskItem' })({}, ctx)).toEqual({ content: [{ type: 'text', text: 'module_inactif : x' }], isError: true })
  })
})
