// Options de la donnée golden par organisation (D14a–D14f, spec puits-donnees-golden-reporting.md §2).
import { describe, expect, it } from 'vitest'
import {
  OPTIONS_GOLDEN_DEFAUT, GROUPES_CHAMPS_INCIDENT, SECTIONS_COMITE, resoudreOptionsGolden, optionsGoldenDepuisCorps,
  champsNeutresIncident, avantApresOptionsGolden, approbationBloqueeParValidationGlobale, cleBlocageArrete,
  ligneOptionsGolden, ecrireOptionsGolden,
} from '@/lib/options-golden'
import { CHAMPS_NEUTRES } from '@/lib/qualite-donnee'
import { patchQualiteSurEdition } from '@/lib/double-validation'
import { resolveOrgConfig, DEFAULT_ORG_CONFIG, type RawOrgConfig } from '@/lib/org-config'

describe('défauts (niveau 1)', () => {
  it('qualification, statut et clôture neutres ; gravité et classement majeur non neutres', () => {
    expect(OPTIONS_GOLDEN_DEFAUT.champsNeutresIncident).toEqual(['QUALIFICATION', 'STATUT', 'CLOTURE'])
    expect(GROUPES_CHAMPS_INCIDENT).toEqual(expect.arrayContaining(['GRAVITE', 'CLASSEMENT_MAJEUR']))
  })
  it('arrêté réglementaire bloquant, toutes les sections du comité (conformité et incidents comprises), approbation non bloquée', () => {
    expect(OPTIONS_GOLDEN_DEFAUT.qualiteReglementaire).toBe('BLOQUANT')
    expect(OPTIONS_GOLDEN_DEFAUT.sectionsComite).toEqual([...SECTIONS_COMITE])
    expect(SECTIONS_COMITE).toEqual(expect.arrayContaining(['conformite', 'incidents']))
    expect(OPTIONS_GOLDEN_DEFAUT.approbationApresValidationGlobale).toBe(false)
  })
  it('DEFAULT_ORG_CONFIG porte les défauts', () => {
    expect(DEFAULT_ORG_CONFIG.optionsGolden).toEqual(OPTIONS_GOLDEN_DEFAUT)
  })
})

describe('resoudreOptionsGolden', () => {
  it('absent ou invalide → défaut', () => {
    expect(resoudreOptionsGolden(undefined)).toEqual(OPTIONS_GOLDEN_DEFAUT)
    expect(resoudreOptionsGolden('x')).toEqual(OPTIONS_GOLDEN_DEFAUT)
    expect(resoudreOptionsGolden({ qualiteReglementaire: 'AUTRE', champsNeutresIncident: 'x', sectionsComite: 3, approbationApresValidationGlobale: 'oui' })).toEqual(OPTIONS_GOLDEN_DEFAUT)
  })
  it('valeurs nettoyées : groupes et sections connus, sans doublon, dans l\'ordre canonique ; [] conservé', () => {
    const r = resoudreOptionsGolden({
      champsNeutresIncident: ['GRAVITE', 'X', 'GRAVITE', 'STATUT'], qualiteReglementaire: 'AVERTISSEMENT',
      sectionsComite: ['conformite', 'inconnue', 'incidents'], approbationApresValidationGlobale: true,
    })
    expect(r).toEqual({ champsNeutresIncident: ['STATUT', 'GRAVITE'], qualiteReglementaire: 'AVERTISSEMENT', sectionsComite: ['incidents', 'conformite'], approbationApresValidationGlobale: true, mesActions: { correspondance: 'NOM_OU_EMAIL' }, recapActions: { actif: true, horizonJours: 14, plafond: 20 } })
    expect(resoudreOptionsGolden({ champsNeutresIncident: [] }).champsNeutresIncident).toEqual([])
  })
})

describe('champsNeutresIncident (D14a)', () => {
  it('défaut : neutres de base + qualification, statut, clôture ; gravité et classement majeur non neutres', () => {
    const n = champsNeutresIncident(OPTIONS_GOLDEN_DEFAUT)
    expect(n).toEqual(expect.arrayContaining([...CHAMPS_NEUTRES, 'statut', 'qualifiePar', 'qualifieLe', 'clotureLe', 'clotureCommentaire']))
    // Décision du 2026-11-14 : la catégorie (taxonomieCode) change ce qui est déclaré → non neutre par défaut.
    expect(n).not.toContain('taxonomieCode')
    expect(n).not.toContain('impactEstime')
    expect(n).not.toContain('doraCriteres')
    expect(n).not.toContain('doraClasseMajeurLe')
  })
  it('options absentes → défaut ; liste vide → seulement les neutres de base', () => {
    expect(champsNeutresIncident(undefined)).toEqual(champsNeutresIncident(OPTIONS_GOLDEN_DEFAUT))
    expect(champsNeutresIncident({ ...OPTIONS_GOLDEN_DEFAUT, champsNeutresIncident: [] })).toEqual([...CHAMPS_NEUTRES])
  })
  it('appliqué à l\'édition : une clôture ne fait plus redescendre un incident validé, une gravité si', () => {
    const neutres = champsNeutresIncident(OPTIONS_GOLDEN_DEFAUT)
    expect(patchQualiteSurEdition('VALIDE', { statut: 'QUALIFIE', clotureLe: null }, { statut: 'CLOTURE', clotureLe: new Date() }, neutres)).toEqual({})
    expect(patchQualiteSurEdition('VALIDE', { impactEstime: 2 }, { impactEstime: 4 }, neutres)).toMatchObject({ statutQualite: 'BROUILLON' })
    expect(patchQualiteSurEdition('VALIDE', { taxonomieCode: 'A' }, { taxonomieCode: 'B' }, neutres)).toMatchObject({ statutQualite: 'BROUILLON' })
    expect(patchQualiteSurEdition('VALIDE', { qualifiePar: 'u1' }, { qualifiePar: 'u2' }, neutres)).toEqual({})
    // Sans liste fournie : comportement historique (statut non neutre).
    expect(patchQualiteSurEdition('VALIDE', { statut: 'QUALIFIE' }, { statut: 'CLOTURE' })).toMatchObject({ statutQualite: 'BROUILLON' })
  })
})

describe('optionsGoldenDepuisCorps', () => {
  it('options PROPRES : celles déjà propres + celles envoyées (valides), jamais les valeurs héritées ; rien de valide → null', () => {
    expect(optionsGoldenDepuisCorps({}, undefined)).toBeNull()
    expect(optionsGoldenDepuisCorps({ optionsGolden: 'x' }, undefined)).toBeNull()
    expect(optionsGoldenDepuisCorps({ optionsGolden: { qualiteReglementaire: 'AUTRE' } }, undefined)).toBeNull()
    const r = optionsGoldenDepuisCorps({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT', inconnue: 1 } }, { approbationApresValidationGlobale: true, sectionsComite: 'x' })
    expect(r).toEqual({ qualiteReglementaire: 'AVERTISSEMENT', approbationApresValidationGlobale: true })
  })
})

describe('avantApresOptionsGolden', () => {
  it('seulement les options modifiées ; null si rien ne change', () => {
    const apres = { ...OPTIONS_GOLDEN_DEFAUT, sectionsComite: ['risques' as const] }
    expect(avantApresOptionsGolden(OPTIONS_GOLDEN_DEFAUT, apres)).toEqual({ sectionsComite: { avant: [...SECTIONS_COMITE], apres: ['risques'] } })
    expect(avantApresOptionsGolden(OPTIONS_GOLDEN_DEFAUT, OPTIONS_GOLDEN_DEFAUT)).toBeNull()
  })
})

describe('approbationBloqueeParValidationGlobale (D14f)', () => {
  const actif = { ...OPTIONS_GOLDEN_DEFAUT, approbationApresValidationGlobale: true }
  it('option désactivée (défaut) : jamais bloquée', () => {
    expect(approbationBloqueeParValidationGlobale(OPTIONS_GOLDEN_DEFAUT, 'EN_ATTENTE')).toBe(false)
  })
  it('option active : bloquée tant que la dernière demande n\'est pas approuvée ; aucune demande → pas bloquée', () => {
    expect(approbationBloqueeParValidationGlobale(actif, 'EN_ATTENTE')).toBe(true)
    expect(approbationBloqueeParValidationGlobale(actif, 'REJETEE')).toBe(true)
    expect(approbationBloqueeParValidationGlobale(actif, 'APPROUVEE')).toBe(false)
    expect(approbationBloqueeParValidationGlobale(actif, null)).toBe(false)
  })
})

describe('cleBlocageArrete (D14e)', () => {
  it('stable pour un rapport et une période', () => {
    expect(cleBlocageArrete('R-TIC', { debut: '2026-01-01', fin: '2026-12-31' })).toBe('R-TIC:2026-01-01:2026-12-31')
  })
})

describe('héritage (resolveOrgConfig)', () => {
  const row = (rapportsConfig: unknown) => ({ rapportsConfig } as unknown as RawOrgConfig)
  it('1ʳᵉ ligne portant des options gagne, indépendamment des gabarits', () => {
    const enfant = row({ gabarits: { 'R-TIC': { titre: 'x' } } })
    const parent = row({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } })
    expect(resolveOrgConfig([enfant, parent]).optionsGolden.qualiteReglementaire).toBe('AVERTISSEMENT')
    // Héritage option par option : une option absente de l'enfant vient du parent.
    expect(resolveOrgConfig([row({ optionsGolden: {} }), parent]).optionsGolden.qualiteReglementaire).toBe('AVERTISSEMENT')
    const r = resolveOrgConfig([row({ optionsGolden: { approbationApresValidationGlobale: true } }), parent]).optionsGolden
    expect(r).toEqual({ ...OPTIONS_GOLDEN_DEFAUT, qualiteReglementaire: 'AVERTISSEMENT', approbationApresValidationGlobale: true })
    const enfantBloque = row({ optionsGolden: { qualiteReglementaire: 'BLOQUANT' } })
    expect(resolveOrgConfig([enfantBloque, parent]).optionsGolden.qualiteReglementaire).toBe('BLOQUANT')
    expect(resolveOrgConfig([null]).optionsGolden).toEqual(OPTIONS_GOLDEN_DEFAUT)
  })
  it('des options seules n\'interrompent pas l\'héritage des gabarits / planifications du parent', () => {
    const enfant = row({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } })
    const parent = row({ gabarits: { 'R-TIC': { titre: 'x' } } })
    const r = resolveOrgConfig([enfant, parent])
    expect(r.rapportsConfig).toEqual({ gabarits: { 'R-TIC': { titre: 'x' } } })
    expect(r.optionsGolden.qualiteReglementaire).toBe('AVERTISSEMENT')
  })
  it('ecrireOptionsGolden : options posées sur le JSON propre de l\'organisation, autres clés conservées', () => {
    expect(ecrireOptionsGolden({ planifies: [{ code: 'R-TIC' }] }, OPTIONS_GOLDEN_DEFAUT)).toEqual({ planifies: [{ code: 'R-TIC' }], optionsGolden: OPTIONS_GOLDEN_DEFAUT })
    expect(ecrireOptionsGolden(null, OPTIONS_GOLDEN_DEFAUT)).toEqual({ optionsGolden: OPTIONS_GOLDEN_DEFAUT })
  })
  it('ligneOptionsGolden : options brutes portées par un rapportsConfig, sinon undefined', () => {
    expect(ligneOptionsGolden({ optionsGolden: { a: 1 } })).toEqual({ a: 1 })
    expect(ligneOptionsGolden({})).toBeUndefined()
    expect(ligneOptionsGolden(null)).toBeUndefined()
  })
})

describe('G5a : mesActions.correspondance', () => {
  it('défaut NOM_OU_EMAIL ; valeur invalide → défaut', () => {
    expect(OPTIONS_GOLDEN_DEFAUT.mesActions).toEqual({ correspondance: 'NOM_OU_EMAIL' })
    expect(resoudreOptionsGolden({ mesActions: { correspondance: 'AUTRE' } }).mesActions.correspondance).toBe('NOM_OU_EMAIL')
    expect(resoudreOptionsGolden({ mesActions: { correspondance: 'EMAIL_SEUL' } }).mesActions.correspondance).toBe('EMAIL_SEUL')
  })
  it('réglage ADMIN par le corps du PUT, hérité par les filiales', () => {
    expect(optionsGoldenDepuisCorps({ optionsGolden: { mesActions: { correspondance: 'EMAIL_SEUL' } } }, undefined)).toEqual({ mesActions: { correspondance: 'EMAIL_SEUL' } })
    expect(optionsGoldenDepuisCorps({ optionsGolden: { mesActions: { correspondance: 'X' } } }, undefined)).toBeNull()
    const row = (rapportsConfig: unknown) => ({ rapportsConfig } as unknown as RawOrgConfig)
    expect(resolveOrgConfig([row(null), row({ optionsGolden: { mesActions: { correspondance: 'EMAIL_SEUL' } } })]).optionsGolden.mesActions.correspondance).toBe('EMAIL_SEUL')
  })
  it('journal : changement de correspondance tracé', () => {
    const apres = { ...OPTIONS_GOLDEN_DEFAUT, mesActions: { correspondance: 'EMAIL_SEUL' as const } }
    expect(avantApresOptionsGolden(OPTIONS_GOLDEN_DEFAUT, apres)).toEqual({ mesActions: { avant: { correspondance: 'NOM_OU_EMAIL' }, apres: { correspondance: 'EMAIL_SEUL' } } })
  })
})

describe('G5b : recapActions (récapitulatif « Mes actions »)', () => {
  it('défaut : actif, horizon 14 j, plafond 20 ; entrée invalide → défaut ; nombres bornés', () => {
    expect(OPTIONS_GOLDEN_DEFAUT.recapActions).toEqual({ actif: true, horizonJours: 14, plafond: 20 })
    expect(resoudreOptionsGolden({ recapActions: 'x' }).recapActions).toEqual(OPTIONS_GOLDEN_DEFAUT.recapActions)
    expect(resoudreOptionsGolden({ recapActions: { actif: false, horizonJours: 365, plafond: 2 } }).recapActions).toEqual({ actif: false, horizonJours: 90, plafond: 5 })
  })
  it('réglage ADMIN par le corps du PUT, hérité par les filiales, tracé au journal', () => {
    expect(optionsGoldenDepuisCorps({ optionsGolden: { recapActions: { actif: false } } }, undefined)).toEqual({ recapActions: { actif: false, horizonJours: 14, plafond: 20 } })
    const row = (rapportsConfig: unknown) => ({ rapportsConfig } as unknown as RawOrgConfig)
    expect(resolveOrgConfig([row(null), row({ optionsGolden: { recapActions: { actif: false, horizonJours: 7, plafond: 10 } } })]).optionsGolden.recapActions).toEqual({ actif: false, horizonJours: 7, plafond: 10 })
    const apres = { ...OPTIONS_GOLDEN_DEFAUT, recapActions: { actif: false, horizonJours: 14, plafond: 20 } }
    expect(Object.keys(avantApresOptionsGolden(OPTIONS_GOLDEN_DEFAUT, apres) ?? {})).toEqual(['recapActions'])
  })
})
