// NIS 2 en France : loi n° 2026-1234 du 23/12/2026 et ReCyF v2.5 (ANSSI, 17/03/2026, version de travail).
// Tests de garde : objectifs, piliers, EI/EE, correspondance officielle, anciennes références, notification à l'ANSSI.
import { describe, expect, it } from 'vitest'
import { fr, en, de, es, it as ital } from '@/lib/i18n'
import { FRAMEWORK_IDS, FRAMEWORK_META, getFrameworkCategories, getFrameworkControles, recommendedFrameworksForSector } from '@/lib/frameworks-data'
import { SECTEURS_ACTIVITE } from '@/lib/ebios-data'
import { ANCIENNES_EXIGENCES, avecAnciennesExigences } from '@/lib/anciennes-exigences'
import { NIS2_ART21_MEASURES, RECYF_NIS2, nis2CoverageForFramework } from '@/lib/nis2-mapping'
import { eeiAuthorityKeys, nis2Classification, regulatoryObligations } from '@/lib/regulatory-guidance'
import { regimeInfo } from '@/lib/regime-info'
import { conformiteStats } from '@/lib/conformite'

const LOCALES = ['fr', 'en', 'de', 'es', 'it'] as const
const T = { fr, en, de, es, it: ital }
const INTITULES = [
  'Recensement des systèmes d’information',
  'Mise en œuvre d’un cadre de gouvernance de la sécurité numérique',
  'Maîtrise de l’écosystème',
  'Intégration de la sécurité numérique dans la gestion des ressources humaines',
  'Maîtrise des systèmes d’information',
  'Maîtrise des accès physiques aux locaux',
  'Sécurisation de l’architecture des systèmes d’information',
  'Sécurisation des accès distants aux systèmes d’information',
  'Protection des systèmes d’information contre les codes malveillants',
  'Gestion des identités et des accès des utilisateurs aux systèmes d’information',
  'Maîtrise de l’administration des systèmes d’information',
  'Identification et réaction aux incidents de sécurité',
  'Continuité et reprise d’activité',
  'Réaction aux crises d’origine cyber',
  'Exercices, tests et entraînements',
  'Mise en œuvre d’une approche par les risques',
  'Audit de la sécurité des systèmes d’information',
  'Sécurisation de la configuration des ressources des systèmes d’information',
  'Administration des systèmes d’information depuis des ressources dédiées',
  'Supervision de la sécurité des systèmes d’information',
]
const num = (ref: string) => Number(ref.replace('RECYF-OS', ''))

describe('ReCyF v2.5 : les 20 objectifs officiels', () => {
  it.each(LOCALES)('%s : 20 références, intitulés officiels en français', l => {
    const c = getFrameworkControles('RECYF', undefined, l)
    expect(c.map(x => x.ref)).toEqual(INTITULES.map((_, i) => `RECYF-OS${i + 1}`))
    expect(c.map(x => x.nom)).toEqual(INTITULES)
  })
  it('4 piliers et leur répartition', () => {
    expect(Object.values(getFrameworkCategories('RECYF', 'fr')).map(c => c.label)).toEqual(['Gouvernance', 'Protection', 'Défense', 'Résilience'])
    const par = (k: string) => getFrameworkControles('RECYF').filter(c => c.categorie === k).map(c => num(c.ref)).sort((a, b) => a - b)
    expect([par('GOUV'), par('PROT'), par('DEF'), par('RES')]).toEqual([[1, 2, 3, 4, 16, 17], [5, 6, 7, 8, 9, 10, 11, 18, 19], [12, 20], [13, 14, 15]])
  })
  it('1 à 15 : importantes et essentielles ; 16 à 20 : essentielles seulement', () => {
    for (const c of getFrameworkControles('RECYF')) {
      expect(c.description, c.ref).toMatch(num(c.ref) <= 15 ? /^Entités importantes et essentielles : / : /^Entités essentielles seulement : /)
    }
  })
  it('version citée, et référentiel recommandé sans être imposé', () => {
    expect(FRAMEWORK_META.RECYF.version).toBe('v2.5 du 17/03/2026 (version de travail)')
    expect(FRAMEWORK_IDS).toContain('RECYF')
    expect(SECTEURS_ACTIVITE.filter(s => recommendedFrameworksForSector(s)[0] === 'RECYF')).toEqual(['Services postaux et d’expédition'])
  })
})

describe('correspondance officielle ReCyF ↔ NIS 2', () => {
  it('table « mesures nationales → mesures NIS 2 »', () => {
    const attendu = ['i', '20 a f h i', 'd i', 'g', 'e i', '21.2', 'e h', 'e h j', 'e', 'e i j', 'e i', 'b', 'c', 'c j', 'b c g', 'a', 'f', 'e', 'e', 'b']
    expect(Object.fromEntries(Object.entries(RECYF_NIS2).map(([k, v]) => [k, v.join(' ')]))).toEqual(Object.fromEntries(attendu.map((v, i) => [`RECYF-OS${i + 1}`, v])))
  })
  it('la couverture suit la table, pas les mots-clés', () => {
    const cov = nis2CoverageForFramework('RECYF')
    expect(cov.map(m => m.id)).toEqual(NIS2_ART21_MEASURES.map(m => m.id))
    expect(cov.every(m => m.covered)).toBe(true)
    expect(cov.find(m => m.id === 'd')!.controls).toEqual(['RECYF-OS3'])
    expect(cov.find(m => m.id === 'b')!.controls).toEqual(['RECYF-OS12', 'RECYF-OS15', 'RECYF-OS20'])
  })
})

describe('anciennes références RECYF-1 à RECYF-20', () => {
  const actuels = getFrameworkControles('RECYF')
  it('jamais réaffectées, et leur ancien libellé reste connu', () => {
    const anciennes = ANCIENNES_EXIGENCES.RECYF
    expect(anciennes.map(a => a.ref)).toEqual(Array.from({ length: 20 }, (_, i) => `RECYF-${i + 1}`))
    expect(anciennes[6].nom).toBe('Gestion des identités et des accès')
    expect(anciennes[16].nom).toBe("Sécurité de la chaîne d'approvisionnement")
    const refs = new Set(actuels.map(c => c.ref))
    expect(anciennes.some(a => refs.has(a.ref))).toBe(false)
  })
  it('invisibles sans évaluation ; ajoutées et marquées si elles sont utilisées', () => {
    expect(avecAnciennesExigences('RECYF', actuels, [], 'fr')).toBe(actuels)
    expect(avecAnciennesExigences('RECYF', actuels, ['RECYF-OS1', 'INCONNU'], 'fr')).toBe(actuels)
    const r = avecAnciennesExigences('RECYF', actuels, ['RECYF-7', 'RECYF-7'], 'fr')
    expect(r).toHaveLength(21)
    expect(r[20]).toMatchObject({ ref: 'RECYF-7', nom: 'Gestion des identités et des accès (ancienne version)' })
    expect(new Set(LOCALES.map(l => avecAnciennesExigences('RECYF', actuels, ['RECYF-7'], l)[20].nom)).size).toBe(5)
  })
  it('sans effet sur les autres référentiels, idempotent', () => {
    const iso = getFrameworkControles('ISO27001', undefined, 'fr')
    expect(iso.length).toBeGreaterThan(0)
    expect(avecAnciennesExigences('ISO27001', iso, ['RECYF-7'], 'fr')).toBe(iso)
    const une = avecAnciennesExigences('RECYF', actuels, ['RECYF-7'], 'fr')
    expect(avecAnciennesExigences('RECYF', une, ['RECYF-7'], 'fr')).toHaveLength(21)
  })
  it('le taux d’une évaluation existante ne bouge pas, le total suit', () => {
    const entries = [{ ref: 'RECYF-1', statut: 'conforme' as const }, { ref: 'RECYF-2', statut: 'non_conforme' as const }]
    const s = conformiteStats(entries, avecAnciennesExigences('RECYF', actuels, entries.map(e => e.ref), 'fr').length)
    expect([s.tauxConformite, s.evalues, s.total]).toEqual([50, 2, 22])
  })
})

describe('obligations : la notification va à l’ANSSI pour tous les secteurs', () => {
  const secteurs = SECTEURS_ACTIVITE.filter(s => s !== 'Banque / Finance')
  it('mêmes clés partout, sauf la finance (DORA d’abord)', () => {
    for (const s of [...secteurs, null]) expect(eeiAuthorityKeys(s), String(s)).toEqual(['eeiRegister', 'eeiIncident'])
    expect(eeiAuthorityKeys('Banque / Finance')).toEqual(['eeiRegisterFinance', 'eeiIncidentFinance'])
    expect(eeiAuthorityKeys('Place de marché en ligne')).toEqual(['eeiRegister', 'eeiIncident'])
  })
  it('EEI et OSE : direction, référentiel, sanctions ; OSE reçoit aussi les obligations NIS 2', () => {
    const communes = ['eeiRegister', 'eeiIncident', 'nis2Direction', 'nis2Referentiel', 'nis2Sanctions']
    expect(regulatoryObligations('EEI', 'Industrie manufacturière')).toEqual(communes)
    expect(regulatoryObligations('OSE', 'Énergie / Utilities')).toEqual(['oseEntiteEssentielle', ...communes])
  })
  it('finance : art. 16, 17 et 19 remplacés par DORA (art. 15)', () => {
    expect(regulatoryObligations('EEI', 'Banque / Finance')).toEqual(['eeiRegisterFinance', 'eeiIncidentFinance'])
  })
  it.each(LOCALES)('%s : textes présents, destinataires et montants exacts', l => {
    const reg = T[l].workshop.a5.reg as Record<string, string>
    for (const st of ['EEI', 'OSE', 'OIV']) for (const s of ['Banque / Finance', 'Autre']) for (const k of regulatoryObligations(st, s)) expect(reg[k], `${l}.${k}`).toBeTruthy()
    const { santeCertSante: _sante, ...autres } = reg // obligation distincte, propre à la santé
    expect(JSON.stringify(autres)).not.toMatch(/CERT Santé|ANS\b|ARCEP|CRE\b|MonEspaceNIS2|NIS1/)
    expect(reg.eeiRegister).toMatch(/ANSSI/)
    expect(reg.eeiRegister).toContain('messervices.cyber.gouv.fr/nis2')
    expect(reg.eeiIncident).toMatch(/ANSSI.*24.*72/)
    expect(reg.eeiIncidentFinance).toMatch(/ACPR\/AMF/)
    expect(reg.nis2Sanctions).toMatch(/10.*2\s?%.*7.*1[.,]4\s?%/)
    for (const k of ['eeiRegister', 'eeiIncident', 'nis2Direction', 'nis2Referentiel', 'nis2Sanctions', 'oseEntiteEssentielle', 'oivNis2Cumul']) expect(reg[k], k).toMatch(/^(En France|In France|In Frankreich|En Francia|In Francia)/)
    expect(T[l].workshop.a1.nis2Seuils).toMatch(/250.*50.*30/)
    expect(T[l].workshop.a1.nis2Seuils).toMatch(/métropoles/i)
    expect(reg.nis2Sanctions).toMatch(/groupements|groupings|Zusammenschlüsse|agrupaciones|raggruppamenti/)
    expect(reg.eeiIncident).toMatch(/rapport d’avancement|progress report|Fortschrittsbericht|informe de situación|relazione sui progressi/)
  })
  it.each(LOCALES)('%s : fiche du régime NIS 2 (ANSSI, services de confiance 24 h, incident qui dure)', l => {
    const i = regimeInfo('NIS2', l)!
    expect(i.recipient).toMatch(/ANSSI/)
    expect(i.recipient).not.toMatch(/CERT-FR/)
    expect(i.notes).toMatch(/24/)
    expect(i.notes).toMatch(/2026-1234/)
  })
})

describe('classification NIS 2 (loi, art. 9 à 11)', () => {
  it.each([
    ['Secteur spatial', 'essentielle'], ['Gestion des eaux usées', 'essentielle'],
    ['Communauté de communes', 'importante'], ['Plateforme de facturation électronique', 'importante'],
    ['Réseaux sociaux', 'importante'], ['Gestion des déchets', 'importante'],
    ['Bureau d’études', null], ['Agence de publicité', null],
  ])('%s → %s', (s, attendu) => { expect(nis2Classification(s)).toBe(attendu) })
})

// Santé : la déclaration au CERT Santé (décret n° 2022-715 du 27/04/2022) s'ajoute à la notification à l'ANSSI, sans la remplacer.
describe('santé — deux déclarations distinctes', () => {
  it.each(['EEI', 'OSE'])('%s en santé : ANSSI et CERT Santé', async statut => {
    const { regulatoryObligations } = await import('@/lib/regulatory-guidance')
    expect(regulatoryObligations(statut, 'Santé')).toEqual(expect.arrayContaining(['eeiIncident', 'santeCertSante']))
    expect(regulatoryObligations(statut, 'Énergie')).not.toContain('santeCertSante')
  })
  it('libellé présent dans les 5 langues, référentiel obligatoire aussi pour les systèmes d’importance vitale', async () => {
    for (const l of ['fr', 'en', 'de', 'es', 'it']) {
      const m = await import(`@/lib/i18n/${l}.ts`)
      const reg = (m.default ?? m[l]).workshop.a5.reg
      expect(reg.santeCertSante).toContain('CERT Santé')
      expect(reg.nis2Referentiel).toMatch(/vitale|vital|lebenswichtig/)
    }
  })
})
