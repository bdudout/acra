import { describe, it, expect } from 'vitest'
import { classeurParOrganisation } from '@/lib/risk-scale'
import { posture, rollupRisks, rollupByOrg, type RiskLite, type ScopedAction } from '@/lib/grc-rollup'

const E = { classeurDe: classeurParOrganisation(() => null), affichage: null }
const comptes = (t: { niveaux: { nombre: number }[] }) => t.niveaux.map(n => n.nombre)

describe('posture', () => {
  it('privilégie le résiduel, retombe sur l\'inhérent, sinon non coté', () => {
    const nom = (niveauInherent: number | null, niveauResiduel: number | null) => posture({ organizationId: 'o', niveauInherent, niveauResiduel }, E)?.label ?? null
    expect(nom(20, 4)).toBe('Modéré')
    expect(nom(20, null)).toBe('Critique')
    expect(nom(null, null)).toBeNull()
    expect(nom(null, 9)).toBe('Majeur')
    expect(nom(null, 3)).toBe('Mineur')
  })
})

describe('rollupRisks', () => {
  it('consolide les paliers', () => {
    const risks: RiskLite[] = [
      { organizationId: 'a', niveauInherent: 20, niveauResiduel: 16 }, // eleve
      { organizationId: 'a', niveauInherent: 7, niveauResiduel: null }, // moyen (inhérent 7)
      { organizationId: 'b', niveauInherent: 4, niveauResiduel: 2 },   // faible
      { organizationId: 'b', niveauInherent: null, niveauResiduel: null }, // nonCote
    ]
    const t = rollupRisks(risks, E)
    expect(t).toMatchObject({ total: 4, eleve: 1, moyen: 1, faible: 1, nonCote: 1 })
    expect(comptes(t)).toEqual([1, 1, 0, 1])
  })
})

describe('rollupByOrg', () => {
  const orgs = [{ id: 'a', nom: 'Direction A' }, { id: 'b', nom: 'Direction B' }, { id: 'c', nom: 'Direction C' }]
  const now = new Date('2026-07-29T12:00:00Z')
  const risks: RiskLite[] = [
    { organizationId: 'a', niveauInherent: 20, niveauResiduel: 16 }, // a: 1 eleve
    { organizationId: 'b', niveauInherent: 6, niveauResiduel: 6 },   // b: 1 moyen
    { organizationId: 'b', niveauInherent: 6, niveauResiduel: 6 },   // b: 1 moyen
  ]
  const actions: ScopedAction[] = [
    { organizationId: 'b', statut: 'A_FAIRE', echeance: '2026-07-01' }, // b: en retard
  ]
  it('une ligne par org ayant des risques, triée par exposition', () => {
    const rows = rollupByOrg(orgs, risks, actions, now, E)
    expect(rows.map(r => r.orgId)).toEqual(['a', 'b']) // c absent (aucun risque) ; a avant b (élevé)
    expect(rows[0].risques).toMatchObject({ total: 1, eleve: 1, moyen: 0, faible: 0, nonCote: 0 })
    expect(rows[1].risques.moyen).toBe(2)
    expect(rows[1].actions.enRetard).toBe(1)
    expect(rows[1].orgNom).toBe('Direction B')
  })
  it('à exposition risque égale, l\'org avec des actions en retard passe devant', () => {
    const rows = rollupByOrg(
      [{ id: 'x', nom: 'X' }, { id: 'y', nom: 'Y' }],
      [{ organizationId: 'x', niveauInherent: 6, niveauResiduel: 6 }, { organizationId: 'y', niveauInherent: 6, niveauResiduel: 6 }],
      [{ organizationId: 'y', statut: 'A_FAIRE', echeance: '2020-01-01' }],
      now, E,
    )
    expect(rows.map(r => r.orgId)).toEqual(['y', 'x'])
  })
})

describe('organisations aux échelles différentes', () => {
  const trois = { seuilsMatrice: [{ scoreMin: 1, scoreMax: 9, label: 'Vert', couleur: '#22c55e' }, { scoreMin: 10, scoreMax: 15, label: 'Orange', couleur: '#f97316' }, { scoreMin: 16, scoreMax: 25, label: 'Rouge', couleur: '#ef4444' }] }
  const echelles = { classeurDe: classeurParOrganisation(org => (org === 'b' ? trois : null)), affichage: null }
  it('chaque risque est classé avec l’échelle de SA propre organisation, puis compté sur celle affichée', () => {
    const r = (organizationId: string) => ({ organizationId, niveauInherent: 9, niveauResiduel: 9 })
    expect(posture(r('a'), echelles)?.label).toBe('Majeur')
    expect(posture(r('b'), echelles)?.label).toBe('Vert')
    const t = rollupRisks([r('a'), r('b')], echelles)
    expect(comptes(t)).toEqual([1, 0, 1, 0])
    expect(t).toMatchObject({ total: 2, eleve: 1, faible: 1 })
  })
})
