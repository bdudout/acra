// Journal d'audit infalsifiable : empreinte déterministe de chaque entrée chaînée à la précédente ; toute modification,
// suppression ou insertion au milieu de la chaîne est détectée et localisée.
import { describe, expect, it } from 'vitest'
import { empreinte, verifierSegment, controlerAncres, GENESE, type EntreeAudit, type AncrePurge, type RaisonRupture } from '@/lib/audit-chaine'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as it_ } from '@/lib/i18n/it'

const e = (seq: number, o: Partial<EntreeAudit> = {}): EntreeAudit => ({
  seq: BigInt(seq), createdAt: new Date(`2026-11-03T08:00:0${seq % 10}Z`), action: 'LOGIN_SUCCESS', userId: 'u1', userEmail: 'a@b.fr', userRole: 'RSSI',
  targetId: null, targetType: null, ip: '10.0.0.1', details: null, organizationId: 'org1', ...o,
})
function chainer(entrees: EntreeAudit[], cle?: string) {
  let prev = GENESE
  return entrees.map(x => { const h = empreinte(x, prev, cle); const r = { ...x, hashPrecedent: prev, hash: h }; prev = h; return r })
}

describe('empreinte', () => {
  it('déterministe, dépend du contenu, de la précédente et de la clé', () => {
    expect(empreinte(e(1), GENESE)).toBe(empreinte(e(1), GENESE))
    expect(empreinte(e(1), GENESE)).not.toBe(empreinte(e(1, { action: 'LOGIN_FAILED' }), GENESE))
    expect(empreinte(e(1), GENESE)).not.toBe(empreinte(e(1), 'autre'))
    expect(empreinte(e(1), GENESE, 'cle-secrete')).not.toBe(empreinte(e(1), GENESE))
    expect(empreinte(e(1), GENESE)).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('verifierSegment', () => {
  const chaine = chainer([e(1), e(2), e(3), e(4)])
  it('chaîne intacte', () => {
    expect(verifierSegment(chaine, GENESE)).toEqual({ ok: true, verifiees: 4, dernierHash: chaine[3].hash, sansCle: 4 })
  })
  it('contenu modifié : rupture localisée', () => {
    const k = chaine.map((x, i) => (i === 2 ? { ...x, details: '{"falsifie":true}' } : x))
    expect(verifierSegment(k, GENESE)).toEqual({ ok: false, verifiees: 2, rupture: { seq: '3', raison: 'contenu_modifie' } })
  })
  it('entrée supprimée : maillon manquant détecté sur la suivante', () => {
    const k = [chaine[0], chaine[2], chaine[3]]
    expect(verifierSegment(k, GENESE)).toMatchObject({ ok: false, rupture: { seq: '3', raison: 'maillon_manquant' } })
  })
  it('avec clé : chaîne vérifiée ; contenu altéré puis recalculé AVEC une autre clé : détecté', () => {
    expect(verifierSegment(chainer([e(1), e(2)], 'cle-secrete'), GENESE, 'cle-secrete')).toMatchObject({ ok: true, sansCle: 0 })
    expect(verifierSegment(chainer([e(1), e(2)], 'autre-cle'), GENESE, 'cle-secrete')).toMatchObject({ ok: false, rupture: { seq: '1', raison: 'contenu_modifie' } })
  })
  it('chaîne entièrement sans clé alors qu’une clé est configurée : valide (antérieure à la clé) mais COMPTÉE pour être signalée', () => {
    expect(verifierSegment(chainer([e(1), e(2)]), GENESE, 'cle-secrete')).toMatchObject({ ok: true, sansCle: 2 })
  })
  it('vérification par lots : reprise à partir de la dernière empreinte', () => {
    const r1 = verifierSegment(chaine.slice(0, 2), GENESE)
    expect(r1.ok && verifierSegment(chaine.slice(2), r1.dernierHash).ok).toBe(true)
  })
})

describe('mode de scellement mémorisé par entrée (ajout de la clé en cours de vie)', () => {
  function chainerMixte(entrees: EntreeAudit[], cles: (string | null)[]) {
    let prev = GENESE
    return entrees.map((x, i) => { const h = empreinte(x, prev, cles[i]); const r = { ...x, hashPrecedent: prev, hash: h }; prev = h; return r })
  }
  it('empreinte avec clé préfixée « k1: », sans clé hexadécimale nue', () => {
    expect(empreinte(e(1), GENESE, 'cle')).toMatch(/^k1:[0-9a-f]{64}$/)
    expect(empreinte(e(1), GENESE)).toMatch(/^[0-9a-f]{64}$/)
  })
  it('entrées anciennes sans clé puis scellées avec clé : chaîne intègre une fois la clé configurée', () => {
    const c = chainerMixte([e(1), e(2), e(3)], [null, null, 'cle'])
    expect(verifierSegment(c, GENESE, 'cle').ok).toBe(true)
  })
  it('retour au mode sans clé après une entrée avec clé : falsification (rétrogradation) détectée', () => {
    const c = chainerMixte([e(1), e(2)], ['cle', null])
    expect(verifierSegment(c, GENESE, 'cle')).toMatchObject({ ok: false, rupture: { seq: '2', raison: 'mode_degrade' } })
  })
  it('entrée scellée avec clé mais clé absente de la configuration : invérifiable, signalé', () => {
    const c = chainerMixte([e(1)], ['cle'])
    expect(verifierSegment(c, GENESE, null)).toMatchObject({ ok: false, rupture: { seq: '1', raison: 'cle_absente' } })
  })
})

// SEC-3 (audit 2026-11-28) : une ancre de purge ne fait foi que si elle est cohérente. Une fausse ancre insérée en base
// (« tout est purgé jusqu'à N ») masquerait sinon toute altération des entrées ≤ N encore présentes.
describe('controlerAncres', () => {
  const a = (jusquaSeq: number, o: Partial<AncrePurge> = {}): AncrePurge => ({ jusquaSeq: BigInt(jusquaSeq), dernierHash: `h${jusquaSeq}`, nb: 1, ...o })
  const refus = (seq: number) => ({ ok: false, rupture: { seq: String(seq), raison: 'ancre_incoherente' } })
  it('aucune ancre : départ de la genèse', () => {
    expect(controlerAncres([], null)).toEqual({ ok: true, ancre: null })
  })
  it('ancres cohérentes, aucune entrée restante ≤ N : la plus haute fait foi, quel que soit l’ordre reçu', () => {
    expect(controlerAncres([a(9, { nb: 3 }), a(5, { nb: 5 })], null)).toEqual({ ok: true, ancre: a(9, { nb: 3 }) })
    expect(controlerAncres([a(9, { nb: 3 })], { seq: BigInt(10) })).toEqual({ ok: true, ancre: a(9, { nb: 3 }) })
  })
  it('entrées encore présentes ≤ N (fausse ancre de l’attaque, empreinte recopiée ou non) : ancre refusée', () => {
    expect(controlerAncres([a(10)], { seq: BigInt(3) })).toEqual(refus(10))
    expect(controlerAncres([a(10)], { seq: BigInt(10) })).toEqual(refus(10))
  })
  it('deux ancres au même numéro : refusée', () => {
    expect(controlerAncres([a(9), a(9)], null)).toEqual(refus(9))
  })
  it('nombre purgé impossible (plus d’entrées que de numéros disponibles, ou nul) : ancre refusée', () => {
    expect(controlerAncres([a(5, { nb: 5 }), a(7, { nb: 3 })], null)).toEqual(refus(7))
    expect(controlerAncres([a(3, { nb: 4 })], null)).toEqual(refus(3))
    expect(controlerAncres([a(3, { nb: 0 })], null)).toEqual(refus(3))
  })
  it('chaque raison de rupture a un libellé dans les 5 langues', () => {
    const raisons: RaisonRupture[] = ['maillon_manquant', 'contenu_modifie', 'mode_degrade', 'cle_absente', 'ancre_incoherente']
    for (const d of [fr, en, de, es, it_]) for (const r of raisons) expect((d.auditIntegrite.raisons as Record<string, string>)[r], r).toBeTruthy()
  })
})
