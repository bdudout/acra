// Lot G3b (relecture) — chargeur serveur des éditions arrêtées : isolation par organisation, une seule lecture du
// registre pour la garde et le contenu, quatre yeux transmis depuis la configuration.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ arr: vi.fn(), risk: vi.fn(), inc: vi.fn(), ras: vi.fn(), pack: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { arrangementTic: { findMany: m.arr }, riskItem: { findMany: m.risk }, incident: { findMany: m.inc } } }))
vi.mock('@/lib/ras-rad.server', () => ({ loadRasRad: m.ras }))
vi.mock('@/lib/comite-historique.server', () => ({ chargerPackComite: m.pack }))

import { genererContenuArrete } from '@/lib/rapport-arretes.server'
import { EditionBloqueeQualite } from '@/lib/rapport-arretes'
import type { OrgConfigResolved } from '@/lib/org-config'

const cfg = (o: Record<string, unknown> = {}) => ({ quatreYeuxNiveau: 'DESACTIVE', quatreYeuxActions: [], registreRisquesActive: true, incidentsActive: true, incidentsConfig: null, vocabulaire: null, ...o }) as unknown as OrgConfigResolved
const periode = { debut: '2026-01-01', fin: '2026-12-31' }
const now = new Date('2027-01-02T05:00:00Z')
const contrat = (o = {}) => ({ id: 'a1', reference: 'C-1', prestataireNom: 'X', typeService: 'CLOUD', criticite: 'NON_CRITIQUE', statutQualite: 'VALIDE', contestee: false, ...o })

beforeEach(() => {
  vi.clearAllMocks()
  m.arr.mockResolvedValue([contrat()])
  m.risk.mockResolvedValue([{ statutQualite: 'BROUILLON', contestee: false }])
  m.inc.mockResolvedValue([])
  m.ras.mockResolvedValue({ global: 'VERT', modules: { registre: false, maturite: false, kri: false }, appetit: null, maturite: [], kri: null })
  m.pack.mockResolvedValue({ type: 'RISQUES', sections: [], highlights: [] })
})

describe('genererContenuArrete', () => {
  it('R-TIC : une seule lecture du registre, filtrée sur l\'organisation, sans plafond', async () => {
    const c = await genererContenuArrete('R-TIC', 'o1', cfg(), periode, 'fr', now)
    expect(c.code).toBe('R-TIC')
    expect(m.arr).toHaveBeenCalledTimes(1)
    expect(m.arr.mock.calls[0][0].where).toEqual({ organizationId: 'o1' })
    expect(m.arr.mock.calls[0][0].take).toBeUndefined()
  })
  it('R-TIC : contrat en brouillon → refus (EditionBloqueeQualite) à partir des mêmes lignes', async () => {
    m.arr.mockResolvedValue([contrat({ statutQualite: 'BROUILLON' })])
    const p = genererContenuArrete('R-TIC', 'o1', cfg(), periode, 'fr', now)
    await expect(p).rejects.toBeInstanceOf(EditionBloqueeQualite)
    await p.catch((e: EditionBloqueeQualite) => expect(e.bloquants.map(b => [b.id, b.raison, b.href])).toEqual([['a1', 'non_valide', '/registre-tic#contrat-a1']]))
  })
  it('quatre yeux couvrant CONTRAT_TIC (ACTIF ou LIMITE coché) : VALIDE ne suffit plus', async () => {
    await expect(genererContenuArrete('R-TIC', 'o1', cfg({ quatreYeuxNiveau: 'ACTIF' }), periode, 'fr', now)).rejects.toBeInstanceOf(EditionBloqueeQualite)
    await expect(genererContenuArrete('R-TIC', 'o1', cfg({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['CONTRAT_TIC'] }), periode, 'fr', now)).rejects.toBeInstanceOf(EditionBloqueeQualite)
    await expect(genererContenuArrete('R-TIC', 'o1', cfg({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] }), periode, 'fr', now)).resolves.toMatchObject({ code: 'R-TIC' })
  })
  it('D14b : option « avertissement seulement » → l\'édition se fait, la part non validée est embarquée', async () => {
    m.arr.mockResolvedValue([contrat({ statutQualite: 'BROUILLON' }), contrat({ id: 'a2' })])
    const c = await genererContenuArrete('R-TIC', 'o1', cfg({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } }), periode, 'fr', now)
    expect(c.code).toBe('R-TIC')
    expect(c.qualite).toMatchObject({ total: 2, brouillon: 1, pourcentBrouillon: 50 })
    await expect(genererContenuArrete('R-TIC', 'o1', cfg({ optionsGolden: { qualiteReglementaire: 'BLOQUANT' } }), periode, 'fr', now)).rejects.toBeInstanceOf(EditionBloqueeQualite)
    // Une donnée contestée bloque toujours, même en avertissement seulement.
    m.arr.mockResolvedValue([contrat({ contestee: true })])
    await expect(genererContenuArrete('R-TIC', 'o1', cfg({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } }), periode, 'fr', now)).rejects.toBeInstanceOf(EditionBloqueeQualite)
  })
  it('D14c : sections du dossier de comité réglées par l\'ADMIN transmises au chargeur', async () => {
    await genererContenuArrete('R-COM', 'o1', cfg({ optionsGolden: { sectionsComite: ['incidents'] } }), periode, 'fr', now)
    expect(m.pack.mock.calls[0][1].optionsGolden.sectionsComite).toEqual(['incidents'])
  })
  it('R-COM : qualité lue sur les risques et incidents de l\'organisation seulement', async () => {
    const c = await genererContenuArrete('R-COM', 'o1', cfg(), periode, 'fr', now)
    expect(m.pack).toHaveBeenCalledWith('o1', expect.anything(), 'RISQUES', now)
    expect(m.risk.mock.calls[0][0].where).toEqual({ organizationId: 'o1' })
    expect(m.inc.mock.calls[0][0].where).toEqual({ organizationId: 'o1' })
    expect(c.qualite).toMatchObject({ total: 1, brouillon: 1 })
  })
  it('R-RAD : appétence de l\'organisation ; registre inactif → pas de qualité ni de lecture des risques', async () => {
    const c = await genererContenuArrete('R-RAD', 'o1', cfg({ registreRisquesActive: false }), periode, 'fr', now)
    expect(m.ras.mock.calls[0][0]).toBe('o1')
    expect(m.risk).not.toHaveBeenCalled()
    expect(c.qualite).toBeUndefined()
  })
})
