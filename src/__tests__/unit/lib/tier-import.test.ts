import { describe, expect, it } from 'vitest'
import { mapTierColumns, planTierImport, codePays, type TierImportRow } from '@/lib/tier-import'
import { findTierCandidates, indexTierCandidates } from '@/lib/tier-identity'

const LEI_A = 'A'.repeat(20), LEI_B = 'B'.repeat(20)
const ligne = (line: number, nom: string, v: Partial<TierImportRow> = {}): TierImportRow => ({ line, nom, ...v })
const connu = [{ id: 't1', nom: 'Nuagia Cloud SAS', lei: LEI_A, aliases: ['Nuagia'] }]

describe('mapTierColumns', () => {
  it('reconnaît les en-têtes usuels', () => {
    expect(mapTierColumns(['Nom du tiers', 'LEI', 'Pays', 'Autres noms', 'Services fournis'])).toEqual({ nom: 'Nom du tiers', lei: 'LEI', pays: 'Pays', alias: 'Autres noms', services: 'Services fournis' })
    expect(mapTierColumns(['Supplier', 'Country', 'Aliases', 'Services'])).toEqual({ nom: 'Supplier', pays: 'Country', alias: 'Aliases', services: 'Services' })
    expect(mapTierColumns(['Fornitore', 'Paese'])).toEqual({ nom: 'Fornitore', pays: 'Paese' })
  })
  it('sans colonne de nom : absente', () => expect(mapTierColumns(['Montant']).nom).toBeUndefined())
})

describe('codePays', () => {
  it('accepte un code ou un nom de pays dans les cinq langues', () => {
    expect(codePays('fr')).toBe('FR'); expect(codePays('France')).toBe('FR'); expect(codePays('Allemagne')).toBe('DE')
    expect(codePays('Deutschland')).toBe('DE'); expect(codePays('España')).toBe('ES'); expect(codePays('')).toBeNull()
  })
  it('refuse une valeur inconnue', () => { expect(codePays('Atlantide')).toBeUndefined(); expect(codePays('XX')).toBeUndefined() })
})

describe('volume et équivalence de la recherche', () => {
  const tiers = Array.from({ length: 2000 }, (_, i) => ({ id: `t${i}`, nom: `Société ${i} SA`, lei: i % 3 ? null : String(i).padStart(20, 'A'), aliases: [`Alias ${i}`, `Commun ${i % 50}`] }))
  it('l’index rend les mêmes candidats que la recherche simple', () => {
    const chercher = indexTierCandidates(tiers)
    for (const e of [{ nom: 'societe 12' }, { nom: 'Commun 7' }, { nom: 'Commun 7', lei: tiers[57].lei }, { nom: 'Autre', lei: tiers[3].lei }, { nom: 'Rien' }, { nom: '—' }]) expect(chercher(e)).toEqual(findTierCandidates(e, tiers))
  })
  it('1000 lignes de 20 autres noms face à 2000 tiers : aperçu en moins de 5 s', () => {
    const lignes = Array.from({ length: 1000 }, (_, i) => ({ line: i + 2, nom: `Nouveau ${i}`, alias: Array.from({ length: 20 }, (_, j) => `Nom ${i} ${j}`).join('|') }))
    const debut = performance.now()
    expect(planTierImport(lignes, tiers).counts.ready).toBe(1000)
    expect(performance.now() - debut).toBeLessThan(5000)
  })
})

describe('planTierImport', () => {
  it('prépare une ligne valide avec ses autres noms et services, sans répétition', () => {
    const p = planTierImport([ligne(2, ' Alpha ', { lei: LEI_B.toLowerCase(), pays: 'Belgique', alias: 'Alpha Pay | AP|alpha pay', services: 'Paiement | Paiement| Support' })], connu)
    expect(p.lines[0]).toMatchObject({ status: 'READY', nom: 'Alpha', lei: LEI_B, pays: 'BE', aliases: ['Alpha Pay', 'AP'], services: ['Paiement', 'Support'] })
    expect(p.counts).toEqual({ ready: 1, existing: 0, possibleDuplicate: 0, rejected: 0 })
  })
  it('explique chaque rejet', () => {
    const p = planTierImport([
      ligne(2, ''), ligne(3, 'x'.repeat(201)), ligne(4, 'C', { lei: '123' }), ligne(5, 'D', { pays: 'Atlantide' }),
      ligne(6, 'E', { lei: LEI_B }), ligne(7, 'F', { lei: LEI_B }), ligne(8, 'G', { services: 'y'.repeat(201) }),
    ], connu)
    expect(p.lines.map(l => l.reason)).toEqual(['nom_requis', 'nom_trop_long', 'lei_invalide', 'pays_invalide', undefined, 'lei_en_double', 'service_trop_long'])
  })
  it('même LEI qu’un tiers connu : déjà présent, jamais recréé même si confirmé', () => {
    const p = planTierImport([ligne(2, 'Autre nom', { lei: LEI_A })], connu, { createAnyway: [2] })
    expect(p.lines[0]).toMatchObject({ status: 'EXISTING', duplicateOf: 'Nuagia Cloud SAS' }); expect(p.toCreate).toEqual([])
  })
  it('même nom ou autre nom : doublon possible, créé seulement si confirmé', () => {
    const rows = [ligne(2, 'Nuagia Cloud'), ligne(3, 'NUAGIA')]
    expect(planTierImport(rows, connu).lines.map(l => l.status)).toEqual(['POSSIBLE_DUPLICATE', 'POSSIBLE_DUPLICATE'])
    expect(planTierImport(rows, connu, { createAnyway: [3] }).toCreate.map(l => l.line)).toEqual([3])
  })
  it('compare aussi les autres noms du fichier avec les tiers connus', () => {
    expect(planTierImport([ligne(2, 'Marque X', { alias: 'Nuagia Cloud' })], connu).lines[0].status).toBe('POSSIBLE_DUPLICATE')
  })
  it('doublon dans le fichier : signalé avec sa première ligne ; deux LEI différents = deux tiers', () => {
    const p = planTierImport([ligne(2, 'Bêta SA'), ligne(3, 'beta'), ligne(4, 'Gamma', { lei: LEI_B }), ligne(5, 'Gamma', { lei: 'C'.repeat(20) })], [])
    expect(p.lines[1]).toMatchObject({ status: 'POSSIBLE_DUPLICATE', duplicateOfLine: 2 })
    expect(p.lines.slice(2).map(l => l.status)).toEqual(['READY', 'READY'])
  })
  it('LEI porté par un tiers du groupe non partagé : refusé sans donner son nom', () => {
    const p = planTierImport([ligne(2, 'Delta', { lei: LEI_B })], [], { leisDuGroupe: [LEI_B] })
    expect(p.lines[0]).toMatchObject({ status: 'REJECTED', reason: 'tiers_du_groupe' }); expect(p.lines[0].duplicateOf).toBeUndefined()
  })
})
