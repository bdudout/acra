/**
 * dora-reporting.test.ts — workflow de DÉCLARATION d'incident TIC majeur (DORA art. 19).
 *
 * Moteur PUR de délais : à partir des dates de détection et de classification d'un
 * incident MAJEUR, calcule les échéances des 3 phases réglementaires (initiale,
 * intermédiaire, finale) et leur statut (à faire / en retard / soumise), et ne
 * s'applique qu'aux incidents MAJEURS.
 */
import { describe, it, expect } from 'vitest'
import {
  planifierDeclarationDora,
  synthetiserDeclarationDora,
  evaluerReportingIncident,
  type DoraEcheance,
} from '@/lib/dora-reporting'
import { cleanDoraCriteres } from '@/lib/dora'

const at = (iso: string) => new Date(iso)
const phase = (r: DoraEcheance[], p: string) => r.find(e => e.phase === p)!

describe('planifierDeclarationDora — applicabilité', () => {
  it('un incident NON majeur → toutes les phases INAPPLICABLE, sans échéance', () => {
    for (const classe of ['SIGNIFICATIF', 'MINEUR', null] as const) {
      const r = planifierDeclarationDora({ classe, dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-01T08:00:00Z' })
      expect(r.map(e => e.statut)).toEqual(['INAPPLICABLE', 'INAPPLICABLE', 'INAPPLICABLE'])
      expect(r.every(e => e.echeance === null)).toBe(true)
    }
  })
})

describe('planifierDeclarationDora — échéance de la notification initiale', () => {
  it('classification immédiate → 4 h après classification (règle des 4 h prime)', () => {
    const r = planifierDeclarationDora({
      classe: 'MAJEUR', dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-01T08:00:00Z',
    }, at('2026-03-01T09:00:00Z'))
    expect(phase(r, 'INITIALE').echeance).toEqual(at('2026-03-01T12:00:00Z')) // 08:00 + 4 h
    expect(phase(r, 'INITIALE').statut).toBe('A_FAIRE') // 09:00 < 12:00
  })

  it('classification tardive → plafond des 24 h après détection', () => {
    const r = planifierDeclarationDora({
      classe: 'MAJEUR', dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-02T07:00:00Z', // +23 h
    }, at('2026-03-01T09:00:00Z'))
    // min(classif+4h = 03-02 11:00, détection+24h = 03-02 08:00) → 03-02 08:00
    expect(phase(r, 'INITIALE').echeance).toEqual(at('2026-03-02T08:00:00Z'))
  })

  it('classée majeure plus de 24 h après la détection → 4 h après le classement seulement (RTS 2025/301 art. 5 § 2)', () => {
    const r = planifierDeclarationDora({
      classe: 'MAJEUR', dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-03T08:00:00Z', // +48 h
    }, at('2026-03-03T09:00:00Z'))
    expect(phase(r, 'INITIALE').echeance).toEqual(at('2026-03-03T12:00:00Z'))
    expect(phase(r, 'INITIALE').statut).toBe('A_FAIRE')
  })

  it('EN_RETARD quand l’échéance initiale est dépassée et rien de soumis', () => {
    const r = planifierDeclarationDora({
      classe: 'MAJEUR', dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-01T08:00:00Z',
    }, at('2026-03-01T13:00:00Z')) // après 12:00
    expect(phase(r, 'INITIALE').statut).toBe('EN_RETARD')
  })
})

describe('planifierDeclarationDora — phases intermédiaire & finale', () => {
  it('les échéances suivantes se comptent depuis la soumission initiale si elle existe', () => {
    const r = planifierDeclarationDora({
      classe: 'MAJEUR',
      dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-01T08:00:00Z',
      initialeSoumiseLe: '2026-03-01T10:00:00Z',
    }, at('2026-03-01T11:00:00Z'))
    expect(phase(r, 'INITIALE').statut).toBe('SOUMIS')
    expect(phase(r, 'INTERMEDIAIRE').echeance).toEqual(at('2026-03-04T10:00:00Z')) // +72 h
    // RTS 2025/301 art. 5 : rapport final au plus tard UN MOIS après le rapport intermédiaire (ici projeté depuis son échéance)
    expect(phase(r, 'FINALE').echeance).toEqual(at('2026-04-04T10:00:00Z'))
  })

  it('« un mois après » le 31 janvier → dernier jour de février, sans débordement sur mars', () => {
    const r = planifierDeclarationDora({
      classe: 'MAJEUR', dateDetection: '2026-01-28T08:00:00Z', dateClassification: '2026-01-28T08:00:00Z',
      initialeSoumiseLe: '2026-01-28T10:00:00Z', intermediaireSoumiseLe: '2026-01-31T09:00:00Z',
    }, at('2026-02-01T00:00:00Z'))
    expect(phase(r, 'FINALE').echeance).toEqual(at('2026-02-28T09:00:00Z'))
  })

  it('le rapport final court un mois après la soumission du rapport intermédiaire, puis après sa dernière mise à jour', () => {
    const base = { classe: 'MAJEUR' as const, dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-01T08:00:00Z', initialeSoumiseLe: '2026-03-01T10:00:00Z' }
    const r = planifierDeclarationDora({ ...base, intermediaireSoumiseLe: '2026-03-03T09:00:00Z' }, at('2026-03-05T00:00:00Z'))
    expect(phase(r, 'FINALE').echeance).toEqual(at('2026-04-03T09:00:00Z')) // 3 mars + 1 mois
    const maj = planifierDeclarationDora({ ...base, intermediaireSoumiseLe: '2026-03-20T09:00:00Z' }, at('2026-03-21T00:00:00Z')) // intermédiaire mis à jour le 20 mars
    expect(phase(maj, 'FINALE').echeance).toEqual(at('2026-04-20T09:00:00Z'))
  })

  it('sans soumission initiale, elles se projettent depuis l’échéance initiale', () => {
    const r = planifierDeclarationDora({
      classe: 'MAJEUR', dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-01T08:00:00Z',
    }, at('2026-03-01T09:00:00Z'))
    // base = échéance initiale = 12:00
    expect(phase(r, 'INTERMEDIAIRE').echeance).toEqual(at('2026-03-04T12:00:00Z'))
    expect(phase(r, 'FINALE').echeance).toEqual(at('2026-04-04T12:00:00Z'))
  })

  it('une phase soumise est SOUMIS quelle que soit l’heure', () => {
    const r = planifierDeclarationDora({
      classe: 'MAJEUR', dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-01T08:00:00Z',
      initialeSoumiseLe: '2026-03-01T10:00:00Z', intermediaireSoumiseLe: '2026-03-03T10:00:00Z', finaleSoumiseLe: '2026-03-20T10:00:00Z',
    }, at('2026-04-15T00:00:00Z'))
    expect(r.map(e => e.statut)).toEqual(['SOUMIS', 'SOUMIS', 'SOUMIS'])
  })
})

describe('synthetiserDeclarationDora', () => {
  it('agrège applicabilité, prochaine échéance, retards et soumissions', () => {
    const r = planifierDeclarationDora({
      classe: 'MAJEUR', dateDetection: '2026-03-01T08:00:00Z', dateClassification: '2026-03-01T08:00:00Z',
    }, at('2026-03-01T13:00:00Z')) // initiale en retard, intermédiaire/finale à venir
    const s = synthetiserDeclarationDora(r, at('2026-03-01T13:00:00Z'))
    expect(s.applicable).toBe(true)
    expect(s.enRetard).toBe(1)
    expect(s.soumises).toBe(0)
    expect(s.prochaineEcheance).toEqual(at('2026-03-04T12:00:00Z')) // prochaine NON soumise à venir
  })

  it('un incident non majeur n’est pas applicable', () => {
    const r = planifierDeclarationDora({ classe: 'MINEUR' })
    expect(synthetiserDeclarationDora(r).applicable).toBe(false)
  })
})

describe('evaluerReportingIncident — pont classification → planification', () => {
  it('un incident classé MAJEUR déclenche le workflow (échéance initiale calculée)', () => {
    const rep = evaluerReportingIncident({
      // services critiques + 2 seuils (réputation, interruption > 2 h) → MAJEUR (RTS 2024/1772 art. 8 § 1 b)
      doraCriteres: { serviceCritique: true, reputation: true, dureeIndispoMinutes: 180 },
      dateDetection: '2026-03-01T08:00:00Z',
      doraClasseMajeurLe: '2026-03-01T08:00:00Z',
    }, at('2026-03-01T09:00:00Z'))
    expect(rep.classe).toBe('MAJEUR')
    expect(phase(rep.echeances, 'INITIALE').echeance).toEqual(at('2026-03-01T12:00:00Z'))
    expect(rep.synthese.applicable).toBe(true)
  })

  it('un incident non majeur → phases INAPPLICABLE, non applicable', () => {
    const rep = evaluerReportingIncident({
      doraCriteres: { serviceCritique: true, reputation: true }, // service critique + 1 seul seuil → non majeur (SIGNIFICATIF)
      dateDetection: '2026-03-01T08:00:00Z',
    })
    expect(rep.classe).toBe('SIGNIFICATIF')
    expect(rep.synthese.applicable).toBe(false)
  })

  it('reflète les soumissions de phase déjà enregistrées', () => {
    const rep = evaluerReportingIncident({
      doraCriteres: { serviceCritique: true, accesMalveillant: true },
      dateDetection: '2026-03-01T08:00:00Z', doraClasseMajeurLe: '2026-03-01T08:00:00Z',
      doraInitialeSoumiseLe: '2026-03-01T10:00:00Z',
    }, at('2026-03-01T11:00:00Z'))
    expect(rep.synthese.soumises).toBe(1)
    expect(phase(rep.echeances, 'INITIALE').statut).toBe('SOUMIS')
  })
})

describe('aReevaluer — incident déjà horodaté « majeur » ou notifié que la règle du RTS 2024/1772 ne classe plus majeur', () => {
  const ancien = { serviceCritique: true, clientsAffectes: 5000 } // majeur selon l'ancienne règle
  const ev = (rec: Parameters<typeof evaluerReportingIncident>[0]) => evaluerReportingIncident({ dateDetection: '2026-03-01T08:00:00Z', ...rec }, at('2026-03-02T08:00:00Z')).aReevaluer
  it('horodaté majeur, ou une phase soumise, et désormais non majeur → à réévaluer', () => {
    expect(ev({ doraCriteres: ancien, doraClasseMajeurLe: '2026-03-01T08:00:00Z' })).toBe(true)
    expect(ev({ doraCriteres: ancien, doraInitialeSoumiseLe: '2026-03-01T10:00:00Z' })).toBe(true)
    expect(ev({ doraCriteres: ancien, doraIntermediaireSoumiseLe: '2026-03-01T10:00:00Z' })).toBe(true)
    expect(ev({ doraCriteres: ancien, doraFinaleSoumiseLe: '2026-03-01T10:00:00Z' })).toBe(true)
  })
  it('ni horodaté ni notifié, ou toujours majeur → rien à signaler', () => {
    expect(ev({ doraCriteres: ancien })).toBe(false)
    expect(ev({ doraCriteres: { serviceCritique: true, reputation: true, pertesDonnees: true }, doraClasseMajeurLe: '2026-03-01T08:00:00Z' })).toBe(false)
  })
  it('réévalué avec les critères du RTS (enregistrement normalisé) → décision humaine, plus signalé', () => {
    expect(ev({ doraCriteres: cleanDoraCriteres(ancien), doraClasseMajeurLe: '2026-03-01T08:00:00Z' })).toBe(false)
  })
})
