// Redirection ouverte (CWE-601) : callbackUrl n'accepte qu'un chemin de la même origine.
import { describe, expect, it } from 'vitest'
import { cheminRetourSur } from '@/lib/callback-url'

const O = 'https://acra.exemple.fr'

describe('cheminRetourSur', () => {
  it('garde un chemin interne avec paramètres et ancre', () => {
    expect(cheminRetourSur('/invitations/abc?x=1#y', O)).toBe('/invitations/abc?x=1#y')
  })
  it('réduit une URL absolue de même origine à son chemin (NextAuth en produit)', () => {
    expect(cheminRetourSur(`${O}/analyses?p=2`, O)).toBe('/analyses?p=2')
  })
  it('absent ou vide : tableau de bord', () => {
    for (const v of [null, undefined, '', '   ']) expect(cheminRetourSur(v, O)).toBe('/dashboard')
  })
  it.each([
    'https://evil.example/x', '//evil.example', '/\\evil.example', '\\\\evil.example', '/\t/evil.example', '\n//evil.example',
    '/.//evil.example', '/a/..//evil.example', 'javascript:alert(1)', 'data:text/html,x', 'http://acra.exemple.fr/x',
    'https://acra.exemple.fr.evil.example/', 'https://acra.exemple.fr@evil.example/', 'https://acra.exemple.fr:8443/x', 'http://[',
  ])('refuse %j', v => {
    expect(cheminRetourSur(v, O)).toBe('/dashboard')
  })
})
