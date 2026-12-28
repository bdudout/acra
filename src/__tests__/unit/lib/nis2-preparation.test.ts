// Préparation NIS 2 (docs/specs/preparation-nis2.md) : aide au statut (loi n° 2026-1234, art. 9 à 12), étapes, taux proportionné.
import { describe, expect, it } from 'vitest'
import {
  questionsUtiles, suggererStatut, refsApplicables, mesuresRecyf, calculerEtapes, prochaineEtape, avancement, lienNis2Pertinent,
  ecartsSansAction, estFinanciere, horsStatut, recyfObligatoire, reglementExecutionVise, TYPES_ENTITE, SECTEURS_NIS2, SECTEURS_FINANCE, type EntreeEtapes, type ReponsesNis2,
} from '@/lib/nis2-preparation'
import { schemaSaisieNis2 } from '@/lib/nis2-preparation-schema'
import { RECYF_CONTROLES } from '@/lib/ebios-data'
import { NIS2_ART21_MEASURES } from '@/lib/nis2-mapping'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

const s = (r: ReponsesNis2) => { const x = suggererStatut(r); return x && [x.statut, x.article] }
const ent = (secteur: string, effectif?: string, finances?: string) => ({ type: 'ENTREPRISE', secteur, effectif, finances }) as ReponsesNis2

describe('aide au statut — entreprises', () => {
  it('secteur hautement critique : 250 personnes, ou plus de 50 M€ ET plus de 43 M€ → essentielle (art. 10)', () => {
    expect(s(ent('ENERGIE', 'PLUS_250'))).toEqual(['ESSENTIELLE', '10, 1° et 2°'])
    expect(s(ent('ENERGIE', 'MOINS_50', 'PLUS_50_43'))).toEqual(['ESSENTIELLE', '10, 1° et 2°'])
    expect(s(ent('ENERGIE', 'DE_50_A_249', 'PLUS_10'))).toEqual(['IMPORTANTE', '11, 1° et 10°'])
    expect(s(ent('ENERGIE', 'DE_50_A_249', 'SOUS_10'))).toEqual(['IMPORTANTE', '11, 1° et 10°'])
    expect(s(ent('ENERGIE', 'MOINS_50', 'PLUS_10'))).toEqual(['IMPORTANTE', '11, 1° et 10°'])
    expect(s(ent('ENERGIE', 'MOINS_50', 'SOUS_10'))![0]).toBe('NON_CONCERNEE')
  })
  it('secteur critique : jamais essentielle par la taille', () => {
    expect(s(ent('POSTAL', 'PLUS_250'))![0]).toBe('IMPORTANTE')
    expect(s(ent('POSTAL', 'MOINS_50', 'PLUS_50_43'))![0]).toBe('IMPORTANTE')
    expect(s(ent('DECHETS', 'MOINS_50', 'SOUS_10'))![0]).toBe('NON_CONCERNEE')
  })
  it('chiffres inconnus : importante si 50 personnes, sinon à déterminer (jamais « non concernée »)', () => {
    expect(suggererStatut(ent('SANTE', 'DE_50_A_249', 'INCONNU'))).toMatchObject({ statut: 'IMPORTANTE', reserves: ['finances', 'decret'] })
    expect(s(ent('SANTE', 'MOINS_50', 'INCONNU'))![0]).toBe('A_DETERMINER')
  })
  it('télécoms, confiance, noms de domaine : règles propres', () => {
    expect(s(ent('TELECOM', 'DE_50_A_249'))).toEqual(['ESSENTIELLE', '10, 3°'])
    expect(s(ent('TELECOM', 'MOINS_50', 'PLUS_10'))).toEqual(['ESSENTIELLE', '10, 3°'])
    expect(s(ent('TELECOM', 'MOINS_50', 'SOUS_10'))).toEqual(['IMPORTANTE', '11, 2°'])
    expect(s(ent('CONFIANCE_QUALIFIE'))).toEqual(['ESSENTIELLE', '10, 4°'])
    expect(s(ent('CONFIANCE'))).toEqual(['IMPORTANTE', '11, 3°'])
    expect(s(ent('NOMS_DOMAINE'))).toEqual(['ESSENTIELLE', '10, 5° et 6°'])
  })
  it('hors secteur : non concernée ; le décret précisera les secteurs, la désignation (art. 12) suppose un secteur visé', () => {
    expect(suggererStatut(ent('AUCUN'))).toMatchObject({ statut: 'NON_CONCERNEE', article: '9', reserves: ['decret'] })
    expect(suggererStatut(ent('DECHETS', 'MOINS_50', 'SOUS_10'))!.reserves).toEqual(['designation'])
  })
  it('finance : seuils ordinaires et DORA d’abord ; assurance hors secteurs, DORA à examiner', () => {
    expect(suggererStatut(ent('BANQUES', 'PLUS_250'))).toMatchObject({ statut: 'ESSENTIELLE', dora: true })
    expect(suggererStatut(ent('ASSURANCE'))).toMatchObject({ statut: 'NON_CONCERNEE', dora: true })
    expect(suggererStatut(ent('ENERGIE', 'PLUS_250'))).toMatchObject({ dora: false })
  })
  it('autre entité financière soumise à DORA : hors art. 9, mais DORA d’abord', () => {
    expect(suggererStatut(ent('AUTRE_FINANCE'))).toMatchObject({ statut: 'NON_CONCERNEE', article: '9', dora: true })
  })
  it('bureau d’enregistrement ou agent : ni essentiel ni important à ce titre, obligations propres, jamais « rien à faire »', () => {
    for (const type of ['ENTREPRISE', 'AUTRE'] as const) expect(suggererStatut({ type, secteur: 'BUREAU_ENREGISTREMENT' })).toMatchObject({ statut: 'A_DETERMINER', motif: 'bureauEnregistrement', article: '14 et 20 à 24' })
  })
  it('infrastructure numérique sous les seuils : renvoi aux règles propres (DNS, télécoms, confiance)', () => {
    expect(suggererStatut(ent('INFRA_NUMERIQUE', 'MOINS_50', 'SOUS_10'))!.reserves).toContain('reglesPropres')
  })
  it('les secteurs attendent un décret : la réserve est toujours dite', () => {
    expect(suggererStatut(ent('ENERGIE', 'PLUS_250'))!.reserves).toEqual(['decret'])
    expect(suggererStatut(ent('ENERGIE', 'MOINS_50', 'INCONNU'))!.reserves).toEqual(['finances', 'decret'])
  })
})

describe('aide au statut — public', () => {
  it.each([
    ['COLLECTIVITE_GRANDE', 'ESSENTIELLE', '10, 7° b'], ['INTERCO_GRANDE', 'ESSENTIELLE', '10, 7° e'], ['COMMUNAUTE_COMMUNES', 'IMPORTANTE', '11, 4°'],
    ['CDG_SDIS', 'ESSENTIELLE', '10, 7° c et d'], ['ETAT', 'ESSENTIELLE', '10, 7° a'], ['MISSION_NATIONALE', 'ESSENTIELLE', '10, 7° i'],
    ['ENSEIGNEMENT_RECHERCHE', 'IMPORTANTE', '11, 5°'], ['OSE', 'ESSENTIELLE', '10, 9°'], ['OIV', 'ESSENTIELLE', '10, 8°'], ['ETAT_REGALIEN', 'A_DETERMINER', '10, 7° a, 16, 18 et 19'], ['PETITE_COLLECTIVITE', 'NON_CONCERNEE', '10, 7° b et f'],
  ] as const)('%s → %s (art. %s)', (type, statut, article) => expect(s({ type })).toEqual([statut, article]))
  it('État, mission nationale, enseignement : un arrêté peut changer le statut', () => {
    for (const type of ['ETAT', 'MISSION_NATIONALE', 'ENSEIGNEMENT_RECHERCHE'] as const) expect(suggererStatut({ type })!.reserves).toContain('arrete')
    expect(suggererStatut({ type: 'ETAT' })!.reserves).toContain('regalien')
  })
  it('OIV : seulement pour ses services essentiels ; OIV ou OSE financier : DORA d’abord', () => {
    expect(suggererStatut({ type: 'OIV' })!.reserves).toEqual(['oivServices'])
    expect(suggererStatut({ type: 'OSE' })!.reserves).toEqual([])
    for (const type of ['OIV', 'OSE'] as const) {
      expect(questionsUtiles({ type })).toEqual(['type', 'secteur'])
      expect(suggererStatut({ type, secteur: 'BANQUES' })).toMatchObject({ statut: 'ESSENTIELLE', dora: true })
      expect(suggererStatut({ type, secteur: 'ASSURANCE' })).toMatchObject({ statut: 'ESSENTIELLE', dora: true })
    }
  })
  it('syndicat de plus de 30 000 habitants : seulement dans un secteur visé', () => {
    expect(s({ type: 'SYNDICAT', secteur: 'EAU_POTABLE' })).toEqual(['ESSENTIELLE', '10, 7° f et g'])
    expect(s({ type: 'SYNDICAT', secteur: 'AUCUN' })![0]).toBe('NON_CONCERNEE')
  })
  it('établissement public local : dépend du rattachement → à déterminer', () => {
    expect(s({ type: 'EPA_LOCAL', secteur: 'SANTE' })![0]).toBe('A_DETERMINER')
    expect(s({ type: 'EPA_LOCAL', secteur: 'AUCUN' })![0]).toBe('NON_CONCERNEE')
  })
  it('santé publique ou non lucrative : seuils, sans question de secteur', () => {
    expect(s({ type: 'SANTE_PUBLIC', effectif: 'PLUS_250' })).toEqual(['ESSENTIELLE', '10, 7° h'])
    expect(s({ type: 'SANTE_PRIVE', effectif: 'PLUS_250' })).toEqual(['ESSENTIELLE', '10, 11°'])
    expect(s({ type: 'SANTE_PUBLIC', effectif: 'DE_50_A_249', finances: 'SOUS_10' })).toEqual(['IMPORTANTE', '11, 7°'])
    expect(s({ type: 'SANTE_PRIVE', effectif: 'DE_50_A_249', finances: 'SOUS_10' })).toEqual(['IMPORTANTE', '11, 8°'])
    expect(s({ type: 'SANTE_PUBLIC', effectif: 'MOINS_50', finances: 'SOUS_10' })![0]).toBe('NON_CONCERNEE')
  })
})

describe('questions', () => {
  it('quatre au plus, et seulement celles qui changent la réponse', () => {
    expect(questionsUtiles({})).toEqual(['type'])
    expect(questionsUtiles({ type: 'ETAT' })).toEqual(['type'])
    expect(questionsUtiles(ent('AUCUN'))).toEqual(['type', 'secteur'])
    expect(questionsUtiles(ent('ENERGIE', 'PLUS_250'))).toEqual(['type', 'secteur', 'effectif'])
    expect(questionsUtiles(ent('ENERGIE', 'DE_50_A_249'))).toEqual(['type', 'secteur', 'effectif', 'finances'])
    expect(questionsUtiles(ent('POSTAL', 'DE_50_A_249'))).toEqual(['type', 'secteur', 'effectif'])
  })
  it('réponse incomplète : aucune suggestion', () => {
    for (const r of [{}, { type: 'ENTREPRISE' }, ent('ENERGIE'), ent('ENERGIE', 'MOINS_50')] as ReponsesNis2[]) expect(suggererStatut(r)).toBeNull()
  })
})

describe('proportionnalité (R3)', () => {
  it('importante : 1 à 15 ; essentielle ou à déterminer : 1 à 20 ; références du ReCyF livré', () => {
    expect(refsApplicables('IMPORTANTE')).toEqual(RECYF_CONTROLES.slice(0, 15).map(c => c.ref))
    expect(refsApplicables('ESSENTIELLE')).toEqual(RECYF_CONTROLES.map(c => c.ref))
    expect(refsApplicables('A_DETERMINER')).toHaveLength(20)
  })
  it('taux hors facultatifs et hors anciennes références', () => {
    const entries = [{ ref: 'RECYF-OS1', statut: 'conforme' }, { ref: 'RECYF-OS2', statut: 'non_conforme' }, { ref: 'RECYF-OS16', statut: 'non_conforme' }, { ref: 'RECYF-3', statut: 'conforme' }] as const
    expect(mesuresRecyf([[...entries]], 'IMPORTANTE')).toEqual({ evalues: 2, total: 15, taux: 50, facultatifs: { evalues: 1, total: 5 } })
    expect(mesuresRecyf([[...entries]], 'ESSENTIELLE')).toEqual({ evalues: 3, total: 20, taux: 33, facultatifs: null })
  })
  it('plusieurs suivis : mis en commun ; aucun : zéro sur le total', () => {
    expect(mesuresRecyf([[{ ref: 'RECYF-OS1', statut: 'conforme' }], [{ ref: 'RECYF-OS1', statut: 'non_conforme' }]], 'IMPORTANTE')).toMatchObject({ evalues: 2, total: 30, taux: 50 })
    expect(mesuresRecyf([], 'IMPORTANTE')).toMatchObject({ evalues: 0, total: 15, taux: 0 })
  })
})

describe('écarts sans action (étape 6)', () => {
  const ref = (r: string, plus: object = {}) => ({ ref: r, statut: 'non_conforme', ...plus })
  it('une étiquette ne suffit pas : il faut une action ouverte ou une dérogation active ; l’acceptation du risque suffit', () => {
    const e = [ref('a', { traitement: 'plan_action' }), ref('b', { traitement: 'derogation' }), ref('c', { traitement: 'acceptation_risque' }), ref('d'), { ref: 'e', statut: 'conforme' }] as never
    const refs = new Set(['a', 'b', 'c', 'd', 'e'])
    expect(ecartsSansAction([{ entries: e, couvertes: new Set() }], refs)).toEqual({ total: 4, sansAction: 3 })
    expect(ecartsSansAction([{ entries: e, couvertes: new Set(['a', 'b', 'd']) }], refs)).toEqual({ total: 4, sansAction: 0 })
  })
  it('par entité : l’action d’une entité ne couvre pas l’écart d’une autre', () => {
    const e = [ref('a')] as never
    expect(ecartsSansAction([{ entries: e, couvertes: new Set(['a']) }, { entries: e, couvertes: new Set() }], new Set(['a']))).toEqual({ total: 2, sansAction: 1 })
  })
})

describe('ReCyF obligatoire (art. 18), règlement d’exécution (UE) 2024/2690 (art. 15)', () => {
  it('toute administration essentielle ou importante, y compris désignée ; défense, sécurité et juridictions sans statut', () => {
    for (const type of ['SANTE_PUBLIC', 'PETITE_COLLECTIVITE', 'COLLECTIVITE_GRANDE', 'ETAT', 'MISSION_NATIONALE', 'EPA_LOCAL'] as const) {
      expect(recyfObligatoire({ type }, 'IMPORTANTE'), type).toBe(true)
      expect(recyfObligatoire({ type }, 'A_DETERMINER'), type).toBe(false)
      expect(recyfObligatoire({ type }, 'NON_CONCERNEE'), type).toBe(false)
    }
    expect(recyfObligatoire({ type: 'ETAT_REGALIEN' }, 'A_DETERMINER')).toBe(true)
    for (const type of ['ENTREPRISE', 'SANTE_PRIVE', 'OIV', 'OSE'] as const) expect(recyfObligatoire({ type }, 'ESSENTIELLE'), type).toBe(false)
    expect(recyfObligatoire(null, 'ESSENTIELLE')).toBe(false)
  })
  it('règlement d’exécution : seulement les services numériques qu’il cite', () => {
    for (const x of ['NOMS_DOMAINE', 'INFRA_NUMERIQUE', 'SERVICES_TIC', 'SERVICES_NUMERIQUES', 'CONFIANCE', 'CONFIANCE_QUALIFIE']) expect(reglementExecutionVise(ent(x)), x).toBe(true)
    for (const x of ['TELECOM', 'ENERGIE', 'BUREAU_ENREGISTREMENT', 'AUCUN']) expect(reglementExecutionVise(ent(x)), x).toBe(false)
    expect(reglementExecutionVise(null)).toBe(false)
  })
})

const base: EntreeEtapes = {
  statut: 'A_DETERMINER', horsStatut: null, recyfImpose: false, financiere: false, preEnregistreLe: null, contactNom: null, contactEmail: null, mesuresApprouveesLe: null, directionFormeeLe: null,
  contactAnssiVerifieLe: null, exerciceLe: null, incidentsActive: false, delaisNis2Suivis: false, mesures: { evalues: 0, total: 20 }, ecarts: { total: 0, sansAction: 0 },
}
const complet: EntreeEtapes = {
  ...base, statut: 'IMPORTANTE', preEnregistreLe: '2026-12-01', contactNom: 'A', contactEmail: 'a@b.fr', mesuresApprouveesLe: '2026-12-01', directionFormeeLe: '2026-12-01',
  contactAnssiVerifieLe: '2026-12-01', exerciceLe: '2026-12-01', incidentsActive: true, delaisNis2Suivis: true, mesures: { evalues: 15, total: 15 }, ecarts: { total: 2, sansAction: 0 },
}
const etats = (e: EntreeEtapes) => calculerEtapes(e).map(x => x.etat)

describe('étapes (R2, R5)', () => {
  it('rien de saisi : tout à faire, on commence par le statut', () => {
    expect(etats(base)).toEqual(Array(6).fill('a_faire'))
    expect(prochaineEtape(calculerEtapes(base))).toBe('statut')
  })
  it('tout fait : plus de prochaine étape', () => {
    expect(etats(complet)).toEqual(Array(6).fill('fait'))
    expect(prochaineEtape(calculerEtapes(complet))).toBeNull()
    expect(avancement(calculerEtapes(complet))).toEqual({ faites: 6, total: 6 })
  })
  it('saisie partielle : en cours', () => {
    expect(etats({ ...complet, contactEmail: null, directionFormeeLe: null, exerciceLe: null, mesures: { evalues: 3, total: 15 } })).toEqual(['fait', 'en_cours', 'en_cours', 'en_cours', 'en_cours', 'en_cours'])
  })
  it('incidents : jamais « fait » si les délais NIS 2 ne sont pas suivis ; DORA garde la priorité', () => {
    expect(etats({ ...complet, delaisNis2Suivis: false })[4]).toBe('en_cours')
    expect(etats({ ...complet, delaisNis2Suivis: false, financiere: true })[4]).toBe('dora')
  })
  it('plan d’action : à faire sans évaluation, en cours tant qu’un écart n’a pas d’action', () => {
    expect(etats({ ...complet, mesures: { evalues: 0, total: 15 }, ecarts: { total: 0, sansAction: 0 } })[5]).toBe('a_faire')
    expect(etats({ ...complet, ecarts: { total: 2, sansAction: 1 } })[5]).toBe('en_cours')
  })
  it('entité financière : étapes 3 à 5 renvoyées vers DORA, hors avancement et jamais proposées', () => {
    const e = calculerEtapes({ ...base, statut: 'ESSENTIELLE', financiere: true, preEnregistreLe: '2026-12-01', contactNom: 'A', contactEmail: 'a@b.fr' })
    expect(e.map(x => x.etat)).toEqual(['fait', 'fait', 'dora', 'dora', 'dora', 'a_faire'])
    expect(prochaineEtape(e)).toBe('plan')
    expect(avancement(e)).toEqual({ faites: 2, total: 3 })
  })
  it('ReCyF obligatoire et autre référentiel suivi : l’étape 4 reste en cours', () => {
    expect(etats({ ...complet, recyfImpose: true })).toEqual(['fait', 'fait', 'fait', 'en_cours', 'fait', 'fait'])
    expect(etats({ ...complet, recyfImpose: true, mesures: { evalues: 0, total: 15 } })[3]).toBe('a_faire')
  })
  it('sans statut mais avec des obligations : étapes utiles seulement, le statut ne bloque pas', () => {
    expect(horsStatut(ent('BUREAU_ENREGISTREMENT'), 'A_DETERMINER')).toBe('BUREAU')
    expect(horsStatut({ type: 'ETAT_REGALIEN' }, 'A_DETERMINER')).toBe('REGALIEN')
    expect(horsStatut({ type: 'ETAT_REGALIEN' }, 'ESSENTIELLE')).toBeNull()
    expect(horsStatut(ent('ENERGIE'), 'A_DETERMINER')).toBeNull()
    expect(calculerEtapes({ ...base, horsStatut: 'BUREAU' })).toEqual([{ id: 'statut', etat: 'fait' }, { id: 'enregistrement', etat: 'a_faire' }])
    expect(calculerEtapes({ ...base, horsStatut: 'REGALIEN' }).map(x => x.id)).toEqual(['statut', 'direction', 'mesures', 'incidents', 'plan'])
  })
  it('non concernée : aucune étape', () => { expect(calculerEtapes({ ...complet, statut: 'NON_CONCERNEE' })).toEqual([]) })
})

describe('entité financière et lien d’entrée (R5, R7)', () => {
  it('les réponses priment sur le secteur de l’organisation', () => {
    expect(estFinanciere({ type: 'ENTREPRISE', secteur: 'BANQUES' }, [])).toBe(true)
    expect(estFinanciere({ type: 'ENTREPRISE', secteur: 'ENERGIE' }, ['FINANCE'])).toBe(false)
    expect(estFinanciere(null, ['ASSURANCE'])).toBe(true)
    expect(estFinanciere(null, ['SANTE'])).toBe(false)
    // Secteur pas encore répondu : secteurs de l'organisation.
    for (const type of ['ENTREPRISE', 'OSE', 'OIV'] as const) expect(estFinanciere({ type }, ['FINANCE']), type).toBe(true)
    expect(estFinanciere({ type: 'OSE', secteur: 'ENERGIE' }, ['FINANCE'])).toBe(false)
    expect(estFinanciere({ type: 'ENTREPRISE', secteur: 'AUTRE_FINANCE' }, [])).toBe(true)
    expect(estFinanciere({ type: 'COLLECTIVITE_GRANDE' }, ['FINANCE'])).toBe(false)
  })
  it('lien : statut, secteur visé ou évaluation ReCyF ; jamais si non concernée', () => {
    expect(lienNis2Pertinent({ statut: null, secteurs: [], evaluationRecyf: false })).toBe(false)
    expect(lienNis2Pertinent({ statut: null, secteurs: ['TOURISME'], evaluationRecyf: false })).toBe(false)
    expect(lienNis2Pertinent({ statut: null, secteurs: ['POSTAL'], evaluationRecyf: false })).toBe(true)
    expect(lienNis2Pertinent({ statut: null, secteurs: [], evaluationRecyf: true })).toBe(true)
    expect(lienNis2Pertinent({ statut: 'IMPORTANTE', secteurs: [], evaluationRecyf: false })).toBe(true)
    expect(lienNis2Pertinent({ statut: 'NON_CONCERNEE', secteurs: ['POSTAL'], evaluationRecyf: true })).toBe(false)
    expect(lienNis2Pertinent({ statut: 'A_DETERMINER', secteurs: [], evaluationRecyf: false, reponses: ent('BUREAU_ENREGISTREMENT') })).toBe(true)
  })
})

describe('validation de la saisie (R9)', () => {
  const ok = (b: unknown) => schemaSaisieNis2.safeParse(b).success
  const jour = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10)
  it('dates réelles, passées, ou effacées', () => {
    expect(ok({ preEnregistreLe: jour(0) })).toBe(true)
    expect(ok({ preEnregistreLe: null })).toBe(true)
    for (const d of ['2026-02-30', '01/02/2026', '2026-1-1', '1990-01-01', jour(5), 20260101]) expect(ok({ preEnregistreLe: d }), String(d)).toBe(false)
  })
  it('e-mail valide, statut connu, réponses connues, corps non vide', () => {
    expect(ok({ contactEmail: 'rssi@exemple.fr', contactNom: ' Alex ' })).toBe(true)
    expect(ok({ contactEmail: 'pas-un-mail' })).toBe(false)
    expect(ok({ contactNom: 'x'.repeat(121) })).toBe(false)
    expect(ok({ statut: 'IMPORTANTE', reponses: { type: 'ETAT' } })).toBe(true)
    expect(ok({ statut: 'AUTRE' })).toBe(false)
    expect(ok({ statut: 'IMPORTANTE', reponses: { type: 'PIRATE' } })).toBe(false)
    expect(ok({})).toBe(false)
    expect(ok({ adresseIp: '1.2.3.4' })).toBe(false)
  })
})

describe('i18n ×5', () => {
  const langues = { fr, en, de, es, it: itLang }
  it('mêmes clés, chaque type, secteur, motif et réserve a son libellé', () => {
    const cles = (o: unknown, p = ''): string[] => o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => cles(v, `${p}.${k}`)) : [p]
    for (const [l, d] of Object.entries(langues)) {
      expect(cles(d.nis2Prep), l).toEqual(cles(fr.nis2Prep))
      expect(Object.keys(d.nis2Prep.types).sort(), l).toEqual([...TYPES_ENTITE].sort())
      expect(Object.keys(d.nis2Prep.secteurs).sort(), l).toEqual([...SECTEURS_NIS2].sort())
    }
    for (const type of TYPES_ENTITE) for (const secteur of SECTEURS_NIS2) for (const effectif of ['MOINS_50', 'DE_50_A_249', 'PLUS_250'] as const) for (const finances of ['SOUS_10', 'PLUS_10', 'PLUS_50_43', 'INCONNU'] as const) {
      const x = suggererStatut({ type, secteur, effectif, finances })!
      expect(fr.nis2Prep.motifs[x.motif], x.motif).toBeTruthy()
      for (const k of x.reserves) expect(fr.nis2Prep.reserves[k], k).toBeTruthy()
    }
    expect(SECTEURS_FINANCE).toContain('BANQUES')
    expect(NIS2_ART21_MEASURES).toHaveLength(10)
  })
  it('terminologie officielle « entité essentielle / importante »', () => {
    expect(Object.values(langues).map(d => [d.nis2Prep.statuts.ESSENTIELLE, d.nis2Prep.statuts.IMPORTANTE])).toEqual([
      ['Entité essentielle', 'Entité importante'], ['Essential entity', 'Important entity'], ['Wesentliche Einrichtung', 'Wichtige Einrichtung'],
      ['Entidad esencial', 'Entidad importante'], ['Soggetto essenziale', 'Soggetto importante'],
    ])
  })
  it('contenu : contact = bonne pratique, activité secondaire, options de chiffres sans recouvrement, clinique', () => {
    expect(fr.nis2Prep.etapes.enregistrement.texte).toMatch(/Bonne pratique/)
    expect(fr.nis2Prep.ui.question_secteur).toMatch(/même secondaire/)
    expect(fr.nis2Prep.types.ENTREPRISE).toMatch(/clinique à but lucratif/)
    for (const d of Object.values(langues)) {
      expect(d.nis2Prep.finances.PLUS_10).toMatch(/50.*43/)
      expect(d.nis2Prep.ui.aideTaille).toMatch(/2003\/361/)
      expect(d.nis2Prep.ui.reglementExecution).toMatch(/2024\/2690/)
    }
  })
})
