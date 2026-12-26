// Saisie du responsable : seule une adresse e-mail exacte désigne un compte (docs/specs/plan-action-unique.md, R4).
import { describe, expect, it } from 'vitest'
import { lirePorteur, saisiePorteur } from '@/lib/porteur'

describe('lirePorteur', () => {
  it.each([
    ['Alice Martin', 'Alice Martin', null], ['  a@x.fr ', 'a@x.fr', 'a@x.fr'], ['Alice Martin <A@X.fr>', 'Alice Martin', 'a@x.fr'],
    ['<a@x.fr>', 'a@x.fr', 'a@x.fr'], ['Martin, Alice <a@x.fr>', 'Martin, Alice', 'a@x.fr'], ['', null, null], [null, null, null],
  ])('%s', (saisie, nom, email) => expect(lirePorteur(saisie)).toEqual({ nom, email }))
  it.each(['a@x.fr; b@x.fr', 'A <a@x.fr>; B <b@x.fr>', 'A <a@x.fr> et B', 'A; B <b@x.fr>', 'A <pas une adresse>', 'voir a@x.fr'])('aucun compte : %s', s => expect(lirePorteur(s).email).toBeNull())
})
describe('adresse : bornes et coût', () => {
  it.each(['@x.fr', 'a@', '<@>', 'A <@x.fr>', 'A <a@>', 'A <a@x.fr', 'A a@x.fr>', 'A <<a@x.fr>', 'A > <a@x.fr>', 'A <a b@x.fr>'])('aucun compte : %s', s => expect(lirePorteur(s).email).toBeNull())
  it('espaces autour de l’adresse, plusieurs « @ »', () => {
    expect(lirePorteur('A < a@x.fr >')).toEqual({ nom: 'A', email: 'a@x.fr' })
    expect(lirePorteur('a@b@x.fr').email).toBe('a@b@x.fr')
  })
  it('temps linéaire sur une entrée répétitive', () => {
    const t = performance.now()
    lirePorteur('<!@' + '!@'.repeat(100_000)); lirePorteur('!@'.repeat(100_000) + ' ')
    lirePorteur('!@'.repeat(100_000) + ';')
    expect(performance.now() - t).toBeLessThan(500)
  })
})
describe('saisiePorteur', () => {
  it('borne le texte, garde entière une adresse après un nom long', () => {
    expect(saisiePorteur('x'.repeat(500))).toHaveLength(120)
    const long = `${'N'.repeat(119)} <${'a'.repeat(60)}@x.fr>`
    expect(saisiePorteur(long)).toBe(long)
    expect([saisiePorteur('  '), saisiePorteur(3), saisiePorteur(null)]).toEqual([null, null, null])
  })
})
