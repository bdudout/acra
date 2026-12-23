import { describe, it, expect } from 'vitest'
import { candidatsIds, generateurIds, idDerive, resoudreIds } from '@/lib/atelier-ids-stables'

// Recette 2026-12-23, B1 : enregistrer un atelier ne doit jamais changer l'id de ses lignes.
const resoudre = (bruts: unknown[], foreign: string[] = []) => resoudreIds(bruts, new Set(foreign), generateurIds('a1'))

describe('resoudreIds', () => {
  it('conserve les ids valides (existants ou créés côté client)', () => {
    expect(resoudre(['s1', 'client-uuid']).ids).toEqual(['s1', 'client-uuid'])
  })

  it('un id d’une autre analyse est remplacé par un id dérivé, identique à chaque sauvegarde', () => {
    const a = resoudre(['etranger'], ['etranger'])
    expect(a.ids[0]).not.toBe('etranger')
    expect(a.idMap.get('etranger')).toBe(a.ids[0])
    expect(resoudre(['etranger'], ['etranger']).ids).toEqual(a.ids)
    expect(idDerive('a2', 'etranger', 0)).not.toBe(a.ids[0])
  })

  it('un doublon garde le premier et dérive les suivants ; invalide dérivé ; absent généré ; tous uniques', () => {
    const r = resoudre(['s1', 's1', 's1', 'x y', null, undefined, { a: 1 }])
    expect(r.ids[0]).toBe('s1')
    expect(new Set(r.ids).size).toBe(7)
    expect(r.idMap.has('s1')).toBe(false)
    expect(resoudre(['s1', 's1', 's1', 'x y']).ids).toEqual(r.ids.slice(0, 4))
  })

  it('un id dérivé lui-même pris ailleurs n’est pas réutilisé', () => {
    const d = idDerive('a1', 'etranger', 0)
    const r = resoudre(['etranger'], ['etranger', d])
    expect([d, 'etranger']).not.toContain(r.ids[0])
  })
})

describe('candidatsIds', () => {
  it('liste les ids à rechercher en base : reçus et dérivés, sans les valeurs invalides', () => {
    const c = candidatsIds(['s1', 'x y', null], 'a1')
    expect(c).toEqual(expect.arrayContaining(['s1', idDerive('a1', 's1', 0), idDerive('a1', 'x y', 0)]))
    expect(c).not.toContain('x y')
  })
})
