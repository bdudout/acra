// D14c — chargeur du dossier de comité : sections cochées par l'ADMIN (optionsGolden.sectionsComite) appliquées.
import { totauxRisques } from '../../helpers/totaux-risques'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ gather: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn() }))
vi.mock('@/lib/grc-consolide.server', () => ({ gatherGrcConsolide: m.gather }))
import { chargerPackComite } from '@/lib/comite-historique.server'
import { OPTIONS_GOLDEN_DEFAUT } from '@/lib/options-golden'

const cfg = (o: Record<string, unknown> = {}) => ({ incidentsActive: true, controlePermanentActive: false, auditInterneActive: false, kriActive: false, reglementaireActive: false, appetitRisque: {}, conformiteActive: true, ...o })

beforeEach(() => {
  vi.clearAllMocks()
  m.gather.mockResolvedValue({
    consolide: { risques: totauxRisques({ total: 3, eleve: 1, moyen: 1, faible: 1, nonCote: 0 }), incidents: { total: 2, ouverts: 1, perteNette: 0 }, conformite: { referentiels: 1, tauxConformite: 90, nonConformes: 0 } },
    modules: { risques: true, appetit: false, incidents: true, controles: false, audit: false, regulateur: false, kri: false, dora: false, conformite: true },
  })
})

describe('chargerPackComite', () => {
  it('défaut : toutes les sections disponibles (risques, incidents, conformité)', async () => {
    const p = await chargerPackComite('o1', cfg({ optionsGolden: OPTIONS_GOLDEN_DEFAUT }), 'RISQUES')
    expect(p.sections.map(s => s.id)).toEqual(['risques', 'incidents', 'conformite'])
    expect(m.gather.mock.calls[0][0]).toBe('o1')
  })
  it('sections réglées par l\'ADMIN', async () => {
    const p = await chargerPackComite('o1', cfg({ optionsGolden: { ...OPTIONS_GOLDEN_DEFAUT, sectionsComite: ['conformite'] } }), 'RISQUES')
    expect(p.sections.map(s => s.id)).toEqual(['conformite'])
  })
})
