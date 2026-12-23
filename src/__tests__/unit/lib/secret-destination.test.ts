import { describe, expect, it } from 'vitest'
import { destinationModifiee, secretARessaisir } from '@/lib/secret-destination'

describe('destinationModifiee', () => {
  it('même hôte (casse, chemin) → inchangée', () => {
    expect(destinationModifiee('https://siem.ex.fr/a', 'https://SIEM.ex.fr/b')).toBe(false)
    expect(destinationModifiee('smtp.ex.fr', ' SMTP.ex.fr ')).toBe(false)
  })
  it('hôte, port d’URL ou protocole différent → modifiée', () => {
    expect(destinationModifiee('https://siem.ex.fr', 'https://pirate.ex')).toBe(true)
    expect(destinationModifiee('https://siem.ex.fr', 'https://siem.ex.fr:8443')).toBe(true)
    expect(destinationModifiee('https://siem.ex.fr', 'http://siem.ex.fr')).toBe(true)
    expect(destinationModifiee('ldaps://a.ex', 'ldaps://b.ex')).toBe(true)
    expect(destinationModifiee('smtp.ex.fr', 'pirate.ex')).toBe(true)
  })
  it('hôte vidé → rien n’est envoyé ; vide puis renseigné → modifiée (pas de contournement en deux temps)', () => {
    expect(destinationModifiee('smtp.ex.fr', '')).toBe(false)
    expect(destinationModifiee(null, 'pirate.ex')).toBe(true)
  })
})

describe('secretARessaisir', () => {
  const base = { stocke: 'enc:v1:x', avant: 'a.ex', apres: 'b.ex' }
  it('secret conservé + hôte modifié → à ressaisir', () => {
    expect(secretARessaisir({ ...base, saisi: undefined })).toBe(true)
    expect(secretARessaisir({ ...base, saisi: '[CONFIGURED]' })).toBe(true)
  })
  it('secret ressaisi ou effacé, aucun secret stocké, ou même hôte → accepté', () => {
    expect(secretARessaisir({ ...base, saisi: 'nouveau' })).toBe(false)
    expect(secretARessaisir({ ...base, saisi: '' })).toBe(false)
    expect(secretARessaisir({ ...base, saisi: undefined, stocke: null })).toBe(false)
    expect(secretARessaisir({ ...base, saisi: undefined, apres: 'a.ex' })).toBe(false)
  })
})
