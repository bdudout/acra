// Outils MCP de contexte (phase 2) : read_taxonomie (statique), read_sector_examples
// (catalogue livré), read_risk_posture (agrégat org-scopé). On mocke prisma pour la
// posture ; taxonomie/exemples utilisent les données livrées réelles.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const groupBy = vi.fn()
const findMany = vi.fn()
const count = vi.fn()
const planGroupBy = vi.fn()
const planFindMany = vi.fn()
const analyseIds = vi.fn(async (..._a: unknown[]) => [{ id: 'a-visible' }])
vi.mock('@/lib/configuration-server', () => import('../../helpers/echelles-livrees'))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    analyse: { groupBy: (...a: unknown[]) => groupBy(...a), count: (...a: unknown[]) => count(...a), findMany: (...a: unknown[]) => analyseIds(...a) },
    risque: { findMany: (...a: unknown[]) => findMany(...a) },
    planAction: { groupBy: (...a: unknown[]) => planGroupBy(...a), findMany: (...a: unknown[]) => planFindMany(...a) },
  },
}))

import { readTaxonomieTool, readSectorExamplesTool, readRiskPostureTool } from '@/lib/mcp/tools-context.server'

const ctx = { organizationId: 'orgA', keyId: 'k1', acteur: { userId: 'u1', role: 'ADMIN' as const } }
const parse = (r: { content: { text: string }[] }) => JSON.parse(r.content[0].text)

describe('read_taxonomie', () => {
  it('renvoie le vocabulaire méthode SANS habillage UI (couleurs/emojis)', async () => {
    const out = parse(await readTaxonomieTool.handler({}, ctx))
    expect(out.criteresSecurite).toEqual(expect.arrayContaining([
      expect.objectContaining({ value: 'D', label: 'Disponibilité' }),
    ]))
    expect(out.niveauxGravite).toHaveLength(4)
    expect(out.strategiesTraitement.map((s: { value: string }) => s.value)).toContain('REDUIRE')
    expect(out.ateliers).toHaveLength(5)
    // Aucun champ d'habillage UI ne doit fuiter.
    const flat = JSON.stringify(out)
    expect(flat).not.toContain('bg-')
    expect(flat).not.toContain('text-')
    expect(out.categoriesBiensSupports[0]).not.toHaveProperty('color')
    expect(out.categoriesBiensSupports[0]).not.toHaveProperty('emoji')
  })
})

describe('read_sector_examples', () => {
  it('sans secteur → liste les familles disponibles + catégories', async () => {
    const out = parse(await readSectorExamplesTool.handler({}, ctx))
    expect(out.secteur).toBeNull()
    expect(out.famillesDisponibles.some((f: { key: string }) => f.key === 'sante')).toBe(true)
    expect(out.categories).toContain('valeursMetier')
  })

  it('secteur reconnu → exemples par catégorie (valeurs métier non vides)', async () => {
    const out = parse(await readSectorExamplesTool.handler({ secteur: 'santé' }, ctx))
    expect(out.secteur).toBe('santé')
    expect(out.total).toBeGreaterThan(0)
    expect(Array.isArray(out.exemples.valeursMetier)).toBe(true)
    expect(out.exemples.valeursMetier.length).toBeGreaterThan(0)
  })

  it('expose les ateliers 3 à 5 (actions élémentaires, mesures) et les sous-secteurs de la famille (sans catégorie technique : remplacée par les patterns)', async () => {
    const all = parse(await readSectorExamplesTool.handler({}, ctx))
    expect(all.categories).toEqual(expect.arrayContaining(['actionsElementaires', 'mesuresEcosysteme', 'mesures']))
    expect(all.famillesDisponibles.some((f: { key: string }) => f.key === 'technique')).toBe(false)
    const out = parse(await readSectorExamplesTool.handler({ patterns: ['EXTERNALISATION_DONNEES'] }, ctx))
    // Plafonné pour ne pas surcharger (MAX_EXEMPLES_PAR_PATTERN), mais jamais vide.
    expect(out.exemples.mesures.length).toBeGreaterThan(0)
    expect(out.exemples.mesures.length).toBeLessThanOrEqual(4)
    const sante = parse(await readSectorExamplesTool.handler({ secteur: 'santé' }, ctx))
    expect(sante.sousSecteursDisponibles).toContain('sante-portail')
  })

  it('filtre par catégorie unique', async () => {
    const out = parse(await readSectorExamplesTool.handler({ secteur: 'santé', category: 'biensSupports' }, ctx))
    expect(Object.keys(out.exemples)).toEqual(['biensSupports'])
  })

  it('secteur inconnu → exemples vides (pas d\'erreur)', async () => {
    const out = parse(await readSectorExamplesTool.handler({ secteur: 'zzz-inconnu' }, ctx))
    expect(out.total).toBe(0)
  })
})

describe('read_risk_posture', () => {
  beforeEach(() => { groupBy.mockReset(); findMany.mockReset(); count.mockReset(); planGroupBy.mockReset() })

  it('agrège en restant STRICTEMENT borné à l\'organisation', async () => {
    groupBy
      .mockResolvedValueOnce([{ statut: 'EN_COURS', _count: 2 }, { statut: 'TERMINE', _count: 1 }]) // parStatut
      .mockResolvedValueOnce([{ risquesResiduelsStatut: 'EN_ATTENTE', _count: 3 }])                 // parResiduel
    findMany.mockResolvedValue([
      { niveauRisque: 16, niveauResiduel: 4 },  // critique → modéré (seuil modéré ≥4)
      { niveauRisque: 9, niveauResiduel: 6 },   // élevé → modéré
      { niveauRisque: 2, niveauResiduel: 1 },   // faible → faible
    ])
    planGroupBy.mockResolvedValue([{ statut: 'A_FAIRE', _count: 5 }])
    count.mockResolvedValue(3)

    const out = parse(await readRiskPostureTool.handler({}, ctx))

    // Toutes les requêtes filtrent sur organizationId = orgA.
    expect(groupBy.mock.calls[0][0].where).toMatchObject({ organizationId: 'orgA', deletedAt: null })
    expect(findMany.mock.calls[0][0].where).toMatchObject({ analyse: { organizationId: 'orgA', deletedAt: null } })
    expect(planGroupBy.mock.calls[0][0].where).toEqual({ organizationId: 'orgA' })

    expect(out.analyses).toEqual({
      total: 3,
      parStatut: { EN_COURS: 2, TERMINE: 1 },
      risquesResiduels: { EN_ATTENTE: 3 },
    })
    expect(out.risques.total).toBe(3)
    expect(out.risques.parNiveauInitial).toEqual({ faible: 1, modere: 0, eleve: 1, critique: 1 })
    expect(out.risques.parNiveauResiduel).toEqual({ faible: 1, modere: 2, eleve: 0, critique: 0 })
    expect(out.plansAction).toEqual({ total: 5, parStatut: { A_FAIRE: 5 } })
  })

  it('analyses et risques limités aux analyses visibles du créateur de la clé (MCP-1)', async () => {
    groupBy.mockResolvedValue([]); findMany.mockResolvedValue([]); planFindMany.mockResolvedValue([]); count.mockResolvedValue(0)
    await readRiskPostureTool.handler({}, { ...ctx, acteur: { userId: 'u9', role: 'ANALYSTE' as const } })
    const vis = expect.arrayContaining([{ userId: 'u9' }])
    expect(groupBy.mock.calls[0][0].where.AND[0].OR).toEqual(vis)
    expect(groupBy.mock.calls[1][0].where.AND[0].OR).toEqual(vis)
    expect(count.mock.calls[0][0].where.AND[0].OR).toEqual(vis)
    expect(findMany.mock.calls[0][0].where.analyse.AND[0].OR).toEqual(vis)
    expect(analyseIds.mock.calls[0][0]).toMatchObject({ where: { organizationId: 'orgA' }, select: { id: true } })
    expect(planFindMany.mock.calls[0][0].where).toEqual({ organizationId: 'orgA' })
  })
  it('plans comptés selon leur origine NATIVE : une action publique complétée par une analyse privée reste comptée', async () => {
    const t = new Date(), prive = { type: 'RISQUE_ANALYSE', targetId: 'r', ref: 'a-privee', createdAt: t }
    groupBy.mockResolvedValue([]); findMany.mockResolvedValue([]); count.mockResolvedValue(0)
    planFindMany.mockResolvedValue([
      { statut: 'A_FAIRE', liens: [prive], ajustements: [] },
      { statut: 'EN_COURS', liens: [prive], ajustements: [{ statut: 'RETENU', createdAt: t, lienType: 'RISQUE_ANALYSE', lienTargetId: 'r', lienRef: 'a-privee' }] },
      { statut: 'FAIT', liens: [{ type: 'ANALYSE', targetId: 'a-visible', ref: null, createdAt: t }], ajustements: [] },
    ])
    const out = JSON.stringify(parse(await readRiskPostureTool.handler({}, { ...ctx, acteur: { userId: 'u9', role: 'ANALYSTE' as const } })))
    expect(out).toContain('EN_COURS'); expect(out).toContain('FAIT'); expect(out).not.toContain('A_FAIRE')
  })
})

describe('read_sector_examples — patterns d’architecture (lot A5)', () => {
  it('sans secteur ni pattern : les familles ET les patterns disponibles sont listés', async () => {
    const out = parse(await readSectorExamplesTool.handler({}, ctx))
    expect(out.patternsDisponibles).toHaveLength(25)
    expect(out.patternsDisponibles[0]).toMatchObject({ code: 'EXPOSITION_INTERNET', famille: 'exposition' })
  })
  it('les patterns apportent leurs exemples, avec ou sans secteur ; codes inconnus ignorés', async () => {
    const seul = parse(await readSectorExamplesTool.handler({ patterns: ['EXPOSITION_INTERNET', 'PIRATE'], category: 'biensSupports' }, ctx))
    expect(seul.patterns).toEqual(['EXPOSITION_INTERNET'])
    expect(seul.exemples.biensSupports.length).toBeGreaterThan(0)
    const base = parse(await readSectorExamplesTool.handler({ secteur: 'santé', category: 'biensSupports' }, ctx))
    const comb = parse(await readSectorExamplesTool.handler({ secteur: 'santé', patterns: ['EXPOSITION_INTERNET'], category: 'biensSupports' }, ctx))
    expect(comb.exemples.biensSupports.length).toBeGreaterThan(base.exemples.biensSupports.length)
  })
  it('les consignes distinguent la vision métier de la vision technique', async () => {
    const out = parse(await readSectorExamplesTool.handler({ secteur: 'santé' }, ctx))
    expect(out.consignes).toMatch(/MÉTIER/); expect(out.consignes).toMatch(/TECHNIQUE/); expect(out.consignes).toMatch(/patterns d’architecture/)
  })
})
