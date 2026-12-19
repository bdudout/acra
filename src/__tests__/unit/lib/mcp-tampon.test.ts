// Tampon MCP unique (spec puits-donnees-golden-reporting §5) : nature UNITAIRE | LOT, expiration (30 j par défaut),
// transitions de statut, clé d'idempotence, sélection ligne par ligne d'un LOT (acceptation TOTALE ou PARTIELLE).
import { describe, it, expect } from 'vitest'
import {
  natureDuType, TYPES_LOT, TYPES_UNITAIRE, EXPIRATION_DEFAUT_JOURS, bornerJoursExpiration, expirationParDefaut,
  estExpiree, transitionAutorisee, STATUTS_PROPOSITION, normaliserCleIdempotence, lignesDuLot, appliquerSelection,
  decisionRejeu, idsPourAudit,
} from '@/lib/mcp/tampon'

describe('natureDuType', () => {
  it('imports, nouvelle analyse, PSSI et projet 360 sont des LOTS', () => {
    for (const t of ['analysis_import', 'analysis_create', 'pssi', 'projet360']) expect(natureDuType(t)).toBe('LOT')
    expect([...TYPES_LOT].sort()).toEqual(['analysis_create', 'analysis_import', 'projet360', 'pssi'])
  })
  it('risque, mesure, plan d’action et conformité sont UNITAIRES ; un type inconnu aussi', () => {
    for (const t of ['risk', 'measure', 'plan_action', 'conformite']) expect(natureDuType(t)).toBe('UNITAIRE')
    expect([...TYPES_UNITAIRE].sort()).toEqual(['conformite', 'measure', 'plan_action', 'risk'])
    expect(natureDuType('inconnu')).toBe('UNITAIRE')
  })
})

describe('expiration', () => {
  it('30 jours par défaut, paramètre borné entre 1 et 365', () => {
    expect(EXPIRATION_DEFAUT_JOURS).toBe(30)
    expect(bornerJoursExpiration(undefined)).toBe(30)
    expect(bornerJoursExpiration('abc')).toBe(30)
    expect(bornerJoursExpiration(0)).toBe(1)
    expect(bornerJoursExpiration(-5)).toBe(1)
    expect(bornerJoursExpiration(1000)).toBe(365)
    expect(bornerJoursExpiration(7.8)).toBe(7)
  })
  it('expirationParDefaut ajoute les jours à la date de dépôt', () => {
    const d = new Date('2026-11-14T10:00:00Z')
    expect(expirationParDefaut(d).toISOString()).toBe('2026-12-14T10:00:00.000Z')
    expect(expirationParDefaut(d, 2).toISOString()).toBe('2026-11-16T10:00:00.000Z')
    expect(expirationParDefaut(d, 9999).toISOString()).toBe(new Date(d.getTime() + 365 * 86_400_000).toISOString())
  })
  it('estExpiree : seulement une proposition EN_ATTENTE dont l’échéance est passée, ou déjà EXPIREE', () => {
    const now = new Date('2026-11-14T10:00:00Z')
    expect(estExpiree({ statut: 'EN_ATTENTE', expiresAt: new Date('2026-11-14T09:59:59Z') }, now)).toBe(true)
    expect(estExpiree({ statut: 'EN_ATTENTE', expiresAt: '2026-11-13T00:00:00Z' }, now)).toBe(true)
    expect(estExpiree({ statut: 'EN_ATTENTE', expiresAt: new Date('2026-11-14T10:00:01Z') }, now)).toBe(false)
    expect(estExpiree({ statut: 'EN_ATTENTE', expiresAt: null }, now)).toBe(false) // existant sans échéance
    expect(estExpiree({ statut: 'ACCEPTEE', expiresAt: new Date('2020-01-01') }, now)).toBe(false)
    expect(estExpiree({ statut: 'EXPIREE', expiresAt: null }, now)).toBe(true)
  })
})

describe('transitions de statut', () => {
  it('EN_ATTENTE → ACCEPTEE | REJETEE | EXPIREE ; rien depuis un statut final', () => {
    expect(STATUTS_PROPOSITION).toEqual(['EN_ATTENTE', 'ACCEPTEE', 'REJETEE', 'EXPIREE'])
    for (const v of ['ACCEPTEE', 'REJETEE', 'EXPIREE']) expect(transitionAutorisee('EN_ATTENTE', v)).toBe(true)
    expect(transitionAutorisee('EN_ATTENTE', 'EN_ATTENTE')).toBe(false)
    for (const de of ['ACCEPTEE', 'REJETEE', 'EXPIREE']) for (const v of STATUTS_PROPOSITION) expect(transitionAutorisee(de, v)).toBe(false)
    expect(transitionAutorisee('EN_ATTENTE', 'BIDON')).toBe(false)
  })
})

describe('normaliserCleIdempotence', () => {
  it('accepte une clé de 8 à 120 caractères sûrs (taillée)', () => {
    expect(normaliserCleIdempotence('  lot-2026_11:A.b  ')).toBe('lot-2026_11:A.b')
    expect(normaliserCleIdempotence('a'.repeat(120))).toBe('a'.repeat(120))
  })
  it('refuse trop court, trop long, caractères non sûrs, non-chaîne', () => {
    expect(normaliserCleIdempotence('court')).toBeNull()
    expect(normaliserCleIdempotence('a'.repeat(121))).toBeNull()
    expect(normaliserCleIdempotence('cle avec espace')).toBeNull()
    expect(normaliserCleIdempotence('cle/<script>')).toBeNull()
    expect(normaliserCleIdempotence(12345678)).toBeNull()
    expect(normaliserCleIdempotence(undefined)).toBeNull()
  })
})

const IMPORT = {
  idempotencyKey: 'mcp-123456789',
  analysis: { title: 'Portail' },
  risks: [{ externalId: 'R1', title: 'Fuite' }, { externalId: 'R2', title: 'Rançon' }],
  vulnerabilities: [{ riskExternalId: 'R1', title: 'V1' }, { riskExternalId: 'R2', title: 'V2' }],
  measures: [{ externalId: 'M1', title: 'MFA', riskExternalId: 'R2' }],
  actions: [{ externalId: 'A1', title: 'Durcir', riskExternalId: 'R1' }, { externalId: 'A2', title: 'Former', riskExternalId: 'R2' }],
  links: [{ riskExternalId: 'R1', actionExternalId: 'A1' }, { riskExternalId: 'R2', actionExternalId: 'A2' }, { riskExternalId: 'R1', actionExternalId: 'A2' }],
  residualRisks: [{ riskExternalId: 'R1' }, { riskExternalId: 'r-2' }],
}

describe('lignesDuLot', () => {
  it('import d’analyse : risques, puis mesures, puis plans d’action, numérotés globalement', () => {
    const l = lignesDuLot('analysis_import', IMPORT)
    expect(l.map(x => [x.index, x.collection, x.ref, x.libelle])).toEqual([
      [0, 'risks', 'R1', 'Fuite'], [1, 'risks', 'R2', 'Rançon'], [2, 'measures', 'M1', 'MFA'], [3, 'actions', 'A1', 'Durcir'], [4, 'actions', 'A2', 'Former'],
    ])
    expect(lignesDuLot('analysis_create', IMPORT)).toHaveLength(5)
  })
  it('PSSI : une ligne par exigence', () => {
    const l = lignesDuLot('pssi', { referentiel: { exigences: [{ ref: 'GOV-01', nom: 'RSSI' }, { ref: 'ACC-01', nom: 'Accès' }] } })
    expect(l.map(x => [x.index, x.collection, x.ref])).toEqual([[0, 'exigences', 'GOV-01'], [1, 'exigences', 'ACC-01']])
  })
  it('projet 360, types unitaires, payload absurde : aucune ligne', () => {
    expect(lignesDuLot('projet360', { nom: 'P' })).toEqual([])
    expect(lignesDuLot('risk', { nom: 'R' })).toEqual([])
    expect(lignesDuLot('analysis_import', null)).toEqual([])
    expect(lignesDuLot('pssi', { referentiel: 'x' })).toEqual([])
  })
})

describe('appliquerSelection', () => {
  it('sans sélection → TOTALE, payload inchangé', () => {
    const r = appliquerSelection('analysis_import', IMPORT, undefined)
    expect(r).toEqual({ ok: true, acceptation: 'TOTALE', lignesAcceptees: null, payload: IMPORT })
  })
  it('toutes les lignes sélectionnées (même en désordre, doublons) → TOTALE', () => {
    const r = appliquerSelection('analysis_import', IMPORT, [4, 3, 2, 1, 0, 0])
    expect(r).toMatchObject({ ok: true, acceptation: 'TOTALE', lignesAcceptees: null })
  })
  it('sélection partielle : ne garde que les lignes choisies et retire les références aux risques et plans écartés', () => {
    const r = appliquerSelection('analysis_import', IMPORT, [0, 2, 3])
    if (!r.ok) throw new Error('attendu ok')
    expect(r.acceptation).toBe('PARTIELLE')
    expect(r.lignesAcceptees).toEqual([0, 2, 3])
    const p = r.payload as typeof IMPORT
    expect(p.risks.map(x => x.externalId)).toEqual(['R1'])
    expect(p.vulnerabilities.map(x => x.riskExternalId)).toEqual(['R1'])
    expect(p.measures).toEqual([{ externalId: 'M1', title: 'MFA' }]) // R2 écarté : rattachement retiré, la mesure reste
    expect(p.actions.map(x => x.externalId)).toEqual(['A1'])
    expect(p.links).toEqual([{ riskExternalId: 'R1', actionExternalId: 'A1' }])
    expect(p.residualRisks).toEqual([{ riskExternalId: 'R1' }]) // r-2 ≡ R2 (référence canonique)
    expect(p.analysis).toEqual(IMPORT.analysis)
    expect(p.idempotencyKey).toBe(IMPORT.idempotencyKey)
    expect(IMPORT.risks).toHaveLength(2) // aucune mutation de l'entrée
  })
  it('PSSI partielle : seules les exigences choisies', () => {
    const pssi = { referentiel: { code: 'PSSI-1', exigences: [{ ref: 'A', nom: 'a' }, { ref: 'B', nom: 'b' }, { ref: 'C', nom: 'c' }] }, texte: null }
    const r = appliquerSelection('pssi', pssi, [2, 0])
    if (!r.ok) throw new Error('attendu ok')
    expect(r).toMatchObject({ acceptation: 'PARTIELLE', lignesAcceptees: [0, 2] })
    expect((r.payload as typeof pssi).referentiel.exigences.map(e => e.ref)).toEqual(['A', 'C'])
    expect((r.payload as typeof pssi).referentiel.code).toBe('PSSI-1')
  })
  it('indices invalides → selection_invalide', () => {
    for (const bad of [[], [5], [-1], [1.5], ['0'], 'tout', {}, [0, 99]]) {
      expect(appliquerSelection('analysis_import', IMPORT, bad)).toEqual({ ok: false, erreur: 'selection_invalide' })
    }
  })
  it('lot sans lignes (projet 360) : sélection explicite refusée, absence acceptée', () => {
    expect(appliquerSelection('projet360', { nom: 'P' }, [0])).toEqual({ ok: false, erreur: 'selection_invalide' })
    expect(appliquerSelection('projet360', { nom: 'P' }, undefined)).toMatchObject({ ok: true, acceptation: 'TOTALE' })
  })
})

describe('decisionRejeu (même clé d’idempotence déjà déposée)', () => {
  const now = new Date('2026-11-14T10:00:00Z')
  const demande = { type: 'risk', targetType: 'ANALYSE', targetId: 'an1', payload: { nom: 'X', gravite: 2, idempotencyKey: 'mcp-a' } }
  const existante = { ...demande, payload: { gravite: 2, nom: 'X', idempotencyKey: 'mcp-b' }, statut: 'EN_ATTENTE', expiresAt: new Date('2026-12-01') }
  it('même type, même ancre, même contenu (ordre des clés et clé d’import interne ignorés), EN_ATTENTE ou ACCEPTEE → rejeu', () => {
    expect(decisionRejeu(existante, demande, now)).toBe('rejeu')
    expect(decisionRejeu({ ...existante, statut: 'ACCEPTEE' }, demande, now)).toBe('rejeu')
  })
  it('contenu, type ou ancre différents → idempotence_conflit', () => {
    expect(decisionRejeu(existante, { ...demande, payload: { nom: 'Y', gravite: 2 } }, now)).toBe('idempotence_conflit')
    expect(decisionRejeu(existante, { ...demande, type: 'measure' }, now)).toBe('idempotence_conflit')
    expect(decisionRejeu(existante, { ...demande, targetId: 'an2' }, now)).toBe('idempotence_conflit')
    expect(decisionRejeu(existante, { ...demande, payload: { nom: 'X', gravite: 2, mesures: [{ nom: 'm' }] } }, now)).toBe('idempotence_conflit')
  })
  it('REJETEE, EXPIREE ou échue → idempotence_cle_consommee', () => {
    expect(decisionRejeu({ ...existante, statut: 'REJETEE' }, demande, now)).toBe('idempotence_cle_consommee')
    expect(decisionRejeu({ ...existante, statut: 'EXPIREE' }, demande, now)).toBe('idempotence_cle_consommee')
    expect(decisionRejeu({ ...existante, expiresAt: new Date('2026-11-01') }, demande, now)).toBe('idempotence_cle_consommee')
  })
})

describe('idsPourAudit', () => {
  it('borne la liste à 200 identifiants, puis « +n »', () => {
    expect(idsPourAudit(['a', 'b'])).toEqual({ ids: ['a', 'b'] })
    const ids = Array.from({ length: 205 }, (_, i) => `p${i}`)
    expect(idsPourAudit(ids)).toEqual({ ids: ids.slice(0, 200), autres: '+5' })
  })
})
