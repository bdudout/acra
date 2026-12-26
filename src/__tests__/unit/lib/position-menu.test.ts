import { describe, expect, it } from 'vitest'
import { positionMenu } from '@/lib/position-menu'

const ecran = { width: 400, height: 600 }
const bouton = (left: number, top: number) => ({ left, right: left + 100, top, bottom: top + 40 })

describe('positionMenu', () => {
  it('sous le déclencheur, aligné à droite ou à gauche', () => {
    expect(positionMenu(bouton(250, 50), { width: 200, height: 100 }, ecran, 'fin')).toMatchObject({ top: 94, left: 150 })
    expect(positionMenu(bouton(50, 50), { width: 200, height: 100 }, ecran, 'debut')).toMatchObject({ top: 94, left: 50 })
  })
  it('ne sort jamais de l’écran, ni à gauche ni à droite', () => {
    expect(positionMenu(bouton(10, 50), { width: 300, height: 100 }, ecran, 'fin').left).toBe(8)
    expect(positionMenu(bouton(290, 50), { width: 300, height: 100 }, ecran, 'debut').left).toBe(92)
  })
  it('s’ouvre vers le haut quand la place manque en bas, avec une hauteur bornée', () => {
    const p = positionMenu(bouton(100, 520), { width: 200, height: 300 }, ecran, 'debut')
    expect(p.top).toBe(216)
    expect(positionMenu(bouton(100, 100), { width: 200, height: 2000 }, ecran, 'debut').maxHeight).toBe(448)
  })
})
