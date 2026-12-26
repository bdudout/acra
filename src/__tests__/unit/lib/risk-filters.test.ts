import { describe, it, expect } from 'vitest'
import {
  matchesFilters, applyFilters, activeFilterCount,
  parseFilters, filtersToQuery, distinctEntites, FAMILLE_TIC_NON_RENSEIGNEE, type FilterableRisk,
} from '@/lib/risk-filters'

function mk(p: Partial<FilterableRisk>): FilterableRisk {
  return {
    taxonomieCode: p.taxonomieCode ?? null, processusId: p.processusId ?? null,
    entite: p.entite ?? null, statut: p.statut ?? 'IDENTIFIE',
    niveauInherent: p.niveauInherent ?? null, niveauResiduel: p.niveauResiduel ?? null,
  }
}

describe('filtre de niveau', () => {
  it('rang du palier, sur le résiduel puis l’inhérent, ou sur l’inhérent seul', () => {
    expect(matchesFilters(mk({ niveauInherent: 20, niveauResiduel: 4 }), { niveau: '2' })).toBe(true)
    expect(matchesFilters(mk({ niveauInherent: 20 }), { niveau: '4' })).toBe(true)
    expect(matchesFilters(mk({ niveauInherent: 20, niveauResiduel: 2 }), { niveau: '4', mode: 'inherent' })).toBe(true)
    expect(matchesFilters(mk({ niveauResiduel: 2 }), { niveau: 'nonCote', mode: 'inherent' })).toBe(true)
  })
  it('anciens liens : eleve = Majeur et Critique, moyen = Modéré, faible = Mineur', () => {
    const garde = (niveau: string) => [2, 6, 9, 16].filter(n => matchesFilters(mk({ niveauResiduel: n }), { niveau }))
    expect(garde('eleve')).toEqual([9, 16])
    expect(garde('moyen')).toEqual([6])
    expect(garde('faible')).toEqual([2])
  })
})

describe('matchesFilters', () => {
  const r = mk({ taxonomieCode: 'BALE_2', processusId: 'p1', entite: 'DAF', statut: 'EVALUE', niveauInherent: 20, niveauResiduel: 16 })
  it('aucun filtre → tout passe', () => {
    expect(matchesFilters(r, {})).toBe(true)
  })
  it('critères combinés en ET', () => {
    expect(matchesFilters(r, { taxonomieCode: 'BALE_2', entite: 'DAF' })).toBe(true)
    expect(matchesFilters(r, { taxonomieCode: 'BALE_2', entite: 'DSI' })).toBe(false)
    expect(matchesFilters(r, { processusId: 'p1', statut: 'EVALUE' })).toBe(true)
    expect(matchesFilters(r, { statut: 'CLOTURE' })).toBe(false)
  })
  it('filtre par palier de niveau selon le mode', () => {
    expect(matchesFilters(r, { niveau: 'eleve' })).toBe(true)              // résiduel 16
    expect(matchesFilters(r, { niveau: 'faible' })).toBe(false)
    expect(matchesFilters(mk({ niveauInherent: 2 }), { niveau: 'faible' })).toBe(true)
    expect(matchesFilters(mk({}), { niveau: 'nonCote' })).toBe(true)
  })
  it('valeurs nulles du risque ne matchent pas un critère renseigné', () => {
    expect(matchesFilters(mk({ taxonomieCode: null }), { taxonomieCode: 'BALE_1' })).toBe(false)
  })
})

describe('applyFilters', () => {
  it('filtre la liste', () => {
    const risks = [
      mk({ taxonomieCode: 'BALE_1', niveauResiduel: 20 }),
      mk({ taxonomieCode: 'BALE_2', niveauResiduel: 2 }),
      mk({ taxonomieCode: 'BALE_1', niveauResiduel: 2 }),
    ]
    expect(applyFilters(risks, { taxonomieCode: 'BALE_1' })).toHaveLength(2)
    expect(applyFilters(risks, { taxonomieCode: 'BALE_1', niveau: 'eleve' })).toHaveLength(1)
    expect(applyFilters(risks, {})).toHaveLength(3)
  })
})

describe('activeFilterCount', () => {
  it('compte les critères renseignés', () => {
    expect(activeFilterCount({})).toBe(0)
    expect(activeFilterCount({ mode: 'inherent' })).toBe(0) // le mode n'est pas un filtre
    expect(activeFilterCount({ taxonomieCode: 'BALE_1', niveau: 'eleve' })).toBe(2)
  })
})

describe('parseFilters / filtersToQuery', () => {
  const params = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null })
  it('parse en ignorant les valeurs vides', () => {
    const f = parseFilters(params({ taxonomieCode: 'BALE_2', entite: '  ', niveau: 'eleve' }))
    expect(f.taxonomieCode).toBe('BALE_2')
    expect(f.entite).toBeNull()
    expect(f.niveau).toBe('eleve')
    expect(f.mode).toBe('residual')
  })
  it('mode inherent reconnu', () => {
    expect(parseFilters(params({ mode: 'inherent' })).mode).toBe('inherent')
  })
  it('aller-retour query string', () => {
    const q = filtersToQuery({ taxonomieCode: 'BALE_2', niveau: 'eleve', mode: 'inherent' })
    expect(q).toContain('taxonomieCode=BALE_2')
    expect(q).toContain('niveau=eleve')
    expect(q).toContain('mode=inherent')
    const back = parseFilters(new URLSearchParams(q))
    expect(back.taxonomieCode).toBe('BALE_2')
    expect(back.niveau).toBe('eleve')
    expect(back.mode).toBe('inherent')
  })
  it('filtres vides → query vide', () => {
    expect(filtersToQuery({})).toBe('')
  })
})

describe('distinctEntites', () => {
  it('valeurs uniques triées, sans vides', () => {
    expect(distinctEntites([mk({ entite: 'DSI' }), mk({ entite: 'DAF' }), mk({ entite: 'DSI' }), mk({ entite: null }), mk({ entite: '  ' })]))
      .toEqual(['DAF', 'DSI'])
  })
})

describe('filtre par entité du référentiel (consolidation des entités, tableaux de bord)', () => {
  const E = (id: string, nom: string, o: Record<string, unknown> = {}) => ({ id, nom, type: 'DIRECTION', alias: [] as string[], codeExterne: null, parentId: null, source: 'MANUEL', valideAu: null, ...o })
  const entites = [E('dsi', 'DSI'), E('ret', 'Réseaux', { parentId: 'dsi' }), E('rh', 'RH')]
  const risques = [
    { ...mk({}), id: 'a', entiteId: 'ret' },
    { ...mk({ entite: 'dsi' }), id: 'b', entiteId: null },     // texte identique, sans lien
    { ...mk({ entite: 'Achats' }), id: 'c', entiteId: null },
    { ...mk({}), id: 'd', entiteId: 'rh' },
  ]
  it('lien ou texte identique, sous-entités incluses par défaut, exclues sur demande', () => {
    expect(applyFilters(risques, { entiteId: 'dsi' }, { entites }).map(r => r.id)).toEqual(['a', 'b'])
    expect(applyFilters(risques, { entiteId: 'dsi', sousEntites: false }, { entites }).map(r => r.id)).toEqual(['b'])
  })
  it('sans référentiel fourni : égalité stricte du lien', () => {
    expect(applyFilters(risques, { entiteId: 'rh' }).map(r => r.id)).toEqual(['d'])
  })
  it('compté comme filtre actif ; aller-retour dans l’URL (sous-entités exclues → sousEntites=0)', () => {
    expect(activeFilterCount({ entiteId: 'dsi' })).toBe(1)
    const q = filtersToQuery({ entiteId: 'dsi', sousEntites: false })
    expect(q).toContain('entiteId=dsi'); expect(q).toContain('sousEntites=0')
    expect(parseFilters(new URLSearchParams(q))).toMatchObject({ entiteId: 'dsi', sousEntites: false })
    expect(parseFilters(new URLSearchParams('entiteId=dsi')).sousEntites).toBe(true)
  })
})

describe('filtres famille TIC et provenance (L5)', () => {
  const base = mk({})
  const cyber = { ...base, familleRisqueTic: 'CYBER', provenance: 'ACRA' }
  const sans = { ...base, familleRisqueTic: null, provenance: 'MANUEL' }
  const absent = { ...base } // champs non fournis

  it('familleTic : code exact', () => {
    expect(matchesFilters(cyber, { familleTic: 'CYBER' })).toBe(true)
    expect(matchesFilters(cyber, { familleTic: 'IT' })).toBe(false)
  })
  it('familleTic NONE : famille non renseignée (null ou absente)', () => {
    expect(matchesFilters(sans, { familleTic: FAMILLE_TIC_NON_RENSEIGNEE })).toBe(true)
    expect(matchesFilters(absent, { familleTic: FAMILLE_TIC_NON_RENSEIGNEE })).toBe(true)
    expect(matchesFilters(cyber, { familleTic: FAMILLE_TIC_NON_RENSEIGNEE })).toBe(false)
    expect(matchesFilters(sans, { familleTic: 'CYBER' })).toBe(false)
  })
  it('provenance : valeur exacte', () => {
    expect(matchesFilters(cyber, { provenance: 'ACRA' })).toBe(true)
    expect(matchesFilters(sans, { provenance: 'ACRA' })).toBe(false)
    expect(matchesFilters(absent, { provenance: 'MANUEL' })).toBe(false)
  })
  it('applyFilters combine les deux critères (ET)', () => {
    expect(applyFilters([cyber, sans], { familleTic: 'CYBER', provenance: 'ACRA' })).toEqual([cyber])
    expect(applyFilters([cyber, sans], { familleTic: 'CYBER', provenance: 'MANUEL' })).toEqual([])
  })
  it('compte les filtres actifs', () => {
    expect(activeFilterCount({ familleTic: 'IT', provenance: 'ACRA' })).toBe(2)
  })
  it('URL : parse et sérialise, ignore codes inconnus', () => {
    const p = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null })
    expect(parseFilters(p({ familleTic: 'CYBER', provenance: 'ACRA' }))).toMatchObject({ familleTic: 'CYBER', provenance: 'ACRA' })
    expect(parseFilters(p({ familleTic: 'NONE' })).familleTic).toBe('NONE')
    expect(parseFilters(p({ familleTic: 'bidon', provenance: 'bidon' }))).toMatchObject({ familleTic: null, provenance: null })
    expect(filtersToQuery({ familleTic: 'IT', provenance: 'AUDIT' })).toBe('familleTic=IT&provenance=AUDIT')
  })
})

import { fusionnerFiltresDansParams } from '@/lib/risk-filters'

describe('fusionnerFiltresDansParams', () => {
  it('écrit les filtres et conserve les autres paramètres', () => {
    expect(fusionnerFiltresDansParams('tab=x', { statut: 'OUVERT', niveau: 'eleve' })).toBe('tab=x&statut=OUVERT&niveau=eleve')
  })
  it('remplace les anciens filtres et supprime ceux effacés, sans toucher au reste', () => {
    expect(fusionnerFiltresDansParams('tab=x&statut=A&niveau=eleve&mode=inherent&sousEntites=0&entiteId=e1', { niveau: 'faible' })).toBe('tab=x&niveau=faible')
  })
  it('réinitialiser ne retire que les paramètres de filtre', () => {
    expect(fusionnerFiltresDansParams('page=2&statut=A', {})).toBe('page=2')
  })
})
