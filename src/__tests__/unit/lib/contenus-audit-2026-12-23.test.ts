// Contenus corrigés à la suite de l'audit du 23/12/2026.
import { describe, expect, it } from 'vitest'
import { fr, en, de, es, it as ital } from '@/lib/i18n'
import { ACTIONS_ELEMENTAIRES_EXEMPLES, MESURES_SECURITE_EXEMPLES } from '@/lib/ebios-data'
import { getEbiosData } from '@/lib/ebios-data-i18n'

describe('mesures ISO/IEC 27002:2022', () => {
  it('messagerie → 8.7 ; WAF → 8.26', () => {
    const ref = (motif: RegExp) => MESURES_SECURITE_EXEMPLES.find(m => motif.test(m.nom))?.iso27005
    expect(ref(/messagerie/)).toBe('8.7')
    expect(ref(/WAF/)).toBe('8.26')
  })
})
describe('accès distant', () => {
  it('ne cite plus ProxyLogon (Exchange), dans aucune langue', () => {
    expect(JSON.stringify(ACTIONS_ELEMENTAIRES_EXEMPLES)).not.toMatch(/ProxyLogon/i)
    for (const l of ['fr', 'en', 'de', 'es', 'it'] as const) expect(JSON.stringify(getEbiosData(l).ACTIONS_ELEMENTAIRES_EXEMPLES), l).not.toMatch(/ProxyLogon/i)
  })
})
describe('textes de démo : inactivité ET durée de vie maximale', () => {
  it.each([['fr', fr, /durée de vie maximale/], ['en', en, /maximum lifetime/], ['de', de, /maximalen? Lebensdauer/], ['es', es, /vida máxima/], ['it', ital, /durata massima/]] as const)('%s', (_l, t, motif) => {
    for (const k of ['expiresInTitle', 'homeRule4', 'registerNote', 'notice'] as const) expect(t.demo[k], k).toMatch(motif)
  })
})
describe('NIS2 : le statut dépend aussi de la taille', () => {
  it.each([['fr', fr, /taille/], ['en', en, /size/], ['de', de, /Größe/], ['es', es, /tamaño/], ['it', ital, /dimension/]] as const)('%s', (_l, t, motif) => {
    expect(t.workshop.a1.nis2SuggestText).toMatch(motif)
    expect(t.workshop.a1.nis2AssuranceDora).toMatch(/2022\/2554/)
  })
})
