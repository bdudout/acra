// Recette 2026-12-16 (rejeu droits, observation 1) : une même règle de visibilité pour la liste des contrôles et
// l'exécution d'un contrôle — la 1re ligne ne voit (et n'exécute) que les contrôles dont elle est responsable.
import { describe, it, expect } from 'vitest'
import { controleVisible, filtrerControlesVisibles } from '@/lib/controle'
import type { AccesResultats } from '@/lib/acces-resultats'

const tout: AccesResultats = { tout: true, concerne: () => true }
const moi: AccesResultats = { tout: false, concerne: r => r === 'Marie Métier' }

describe('controleVisible', () => {
  it('lecture globale (2e ligne, contrôleur, admin) : tout contrôle, même sans responsable', () => {
    expect(controleVisible({ responsable: null }, tout)).toBe(true)
    expect(controleVisible({ responsable: 'Autre' }, tout)).toBe(true)
  })
  it('1re ligne : seulement les contrôles dont elle est responsable', () => {
    expect(controleVisible({ responsable: 'Marie Métier' }, moi)).toBe(true)
    expect(controleVisible({ responsable: 'Autre' }, moi)).toBe(false)
    expect(controleVisible({ responsable: null }, moi)).toBe(false)
  })
})

describe('filtrerControlesVisibles', () => {
  it('applique la même règle à une liste', () => {
    const l = [{ id: 'a', responsable: 'Marie Métier' }, { id: 'b', responsable: null }, { id: 'c', responsable: 'Autre' }]
    expect(filtrerControlesVisibles(l, moi).map(c => c.id)).toEqual(['a'])
    expect(filtrerControlesVisibles(l, tout)).toHaveLength(3)
  })
})
