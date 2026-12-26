// ─── Arbitrages de droits 1.0.6 : options réglables (SoA en lecture seule, plans des analyses privées, même valideur N1/N2) ───
// Modèle à 3 niveaux : défaut probable (DEFAULT_ORG_CONFIG, éteint), toggle d'organisation (BOOL_KEYS, hérité), politique
// d'instance (GOVERNABLE_MODULES). Les règles de décision sont pures et partagées par l'API et l'interface.
import { describe, it, expect } from 'vitest'
import { DEFAULT_ORG_CONFIG, resolveOrgConfig, BOOL_KEYS, type RawOrgConfig } from '@/lib/org-config'
import { GOVERNABLE_MODULES, sanitizeModulesPolicy, ecritureRefuseeParPolitique } from '@/lib/module-policy'
import { menuDuChamp } from '@/lib/fonctionnalites-menus'
import { peutTelechargerSoa, motifRefusSoa } from '@/lib/soa-acces'
import { voitPlansAnalysesPrivees, analysePlansWhereClause } from '@/lib/plans-visibilite'
import type { UserRole } from '@/lib/permissions'

const OPTIONS = [
  ['soaLectureSeuleActive', 'soaLectureSeule'],
  ['plansPrivesSecondeLigneActive', 'plansPrivesSecondeLigne'],
  ['memeValideurDeuxNiveauxActive', 'memeValideurDeuxNiveaux'],
  ['ajustementsAccordPorteurActive', 'ajustementsAccordPorteur'],
] as const

describe('options 1.0.6 : modèle de configuration à 3 niveaux', () => {
  for (const [champ, module] of OPTIONS) {
    it(`${champ} : éteinte par défaut, héritée, gouvernable par l'instance`, () => {
      expect((DEFAULT_ORG_CONFIG as unknown as Record<string, unknown>)[champ]).toBe(false)
      expect((resolveOrgConfig([]) as unknown as Record<string, unknown>)[champ]).toBe(false)
      expect(BOOL_KEYS as readonly string[]).toContain(champ)
      const parent = { [champ]: true } as unknown as RawOrgConfig
      expect((resolveOrgConfig([null, parent]) as unknown as Record<string, unknown>)[champ]).toBe(true)
      expect(GOVERNABLE_MODULES as readonly string[]).toContain(module)
      expect(sanitizeModulesPolicy({ [module]: 'FORCE_OFF' })).toEqual({ [module]: 'FORCE_OFF' })
      expect(ecritureRefuseeParPolitique({ [module]: 'FORCE_OFF' }, { [champ]: true })).toBe(module)
    })
  }
  it('rangées sous les menus où l’administrateur les cherche', () => {
    expect(menuDuChamp('soaLectureSeuleActive')).toBe('conformite')
    expect(menuDuChamp('plansPrivesSecondeLigneActive')).toBe('analyses')
    expect(menuDuChamp('memeValideurDeuxNiveauxActive')).toBe('general')
  })
})

describe('peutTelechargerSoa (LOT 2)', () => {
  const off = { soaLectureSeuleActive: false }
  const on = { soaLectureSeuleActive: true }
  it('par défaut : RSSI, RISK_MANAGER, ADMIN, SUPER_ADMIN et les rôles déjà autorisés gardent le droit', () => {
    for (const r of ['RSSI', 'RISK_MANAGER', 'ADMIN', 'SUPER_ADMIN', 'DPO', 'CONFORMITE', 'CONTROLEUR', 'AUDITEUR', 'ANALYSTE', 'DIRECTION_METIER'] as UserRole[]) {
      expect(peutTelechargerSoa(r, off)).toBe(true)
      expect(motifRefusSoa(r, off)).toBeNull()
    }
  })
  it('par défaut : Lecteur et Métier refusés, avec un motif stable', () => {
    for (const r of ['LECTEUR', 'METIER'] as UserRole[]) {
      expect(peutTelechargerSoa(r, off)).toBe(false)
      expect(motifRefusSoa(r, off)).toBe('SOA_LECTURE_SEULE')
    }
  })
  it('option activée : Lecteur et Métier autorisés', () => {
    expect(peutTelechargerSoa('LECTEUR', on)).toBe(true)
    expect(peutTelechargerSoa('METIER', on)).toBe(true)
  })
  it('rôle inconnu ou absent : refusé', () => {
    expect(peutTelechargerSoa(null, on)).toBe(false)
  })
})

describe('voitPlansAnalysesPrivees / analysePlansWhereClause (LOT 3)', () => {
  const off = { plansPrivesSecondeLigneActive: false }
  const on = { plansPrivesSecondeLigneActive: true }
  const scope = { visibleOrgIds: ['org1'], isSuperAdmin: false }
  it('défaut : privés pour tous (y compris la 2ᵉ ligne)', () => {
    for (const r of ['CONTROLEUR', 'CONFORMITE', 'DPO'] as UserRole[]) expect(voitPlansAnalysesPrivees(r, off)).toBe(false)
  })
  it('option : seule la 2ᵉ ligne (CONTROLEUR, CONFORMITE, DPO) les voit', () => {
    for (const r of ['CONTROLEUR', 'CONFORMITE', 'DPO'] as UserRole[]) expect(voitPlansAnalysesPrivees(r, on)).toBe(true)
    for (const r of ['LECTEUR', 'ANALYSTE', 'METIER', 'AUDITEUR', 'DIRECTION_METIER'] as UserRole[]) expect(voitPlansAnalysesPrivees(r, on)).toBe(false)
  })
  it('clause : inchangée par défaut ; avec l’option, toutes les analyses non supprimées DU PÉRIMÈTRE (isolation conservée)', () => {
    const def = analysePlansWhereClause('u', 'CONTROLEUR', scope, off)
    expect(def).toHaveProperty('OR')
    const opt = analysePlansWhereClause('u', 'CONTROLEUR', scope, on)
    expect(opt).toEqual({ deletedAt: null, organizationId: { in: ['org1'] } })
    expect(analysePlansWhereClause('u', 'ANALYSTE', scope, on)).toHaveProperty('OR')
  })
})
