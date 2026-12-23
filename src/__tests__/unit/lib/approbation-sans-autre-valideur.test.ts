// Recette 2026-12-23, B2 : l'auteur seul à pouvoir valider ne reste pas coincé devant son analyse approuvée ;
// le quatre yeux ne bouge pas dès qu'un autre valideur éligible existe.
import { describe, expect, it } from 'vitest'
import { autreValideurEligible, droitsApprobation, type OptionsApprobation } from '@/lib/analyse-statut-transition'
import type { UserRole } from '@/lib/permissions'

const analyse = { userId: 'auteur', accesUtilisateurs: [] as { userId: string; permission: 'LECTURE' | 'EDITION' | 'APPROBATION' }[] }
const QUATRE_YEUX: OptionsApprobation = { interdireAutoApprobation: true, petiteStructure: false }
const m = (userId: string, role: UserRole) => ({ userId, role })

describe('autreValideurEligible', () => {
  it('RISK_MANAGER, RSSI ou ADMIN autre que l’utilisateur : oui', () => {
    for (const r of ['RISK_MANAGER', 'RSSI', 'ADMIN'] as const) {
      expect(autreValideurEligible('auteur', analyse, [m('auteur', 'ADMIN'), m('x', r)], QUATRE_YEUX)).toBe(true)
    }
  })
  it('seul, ou avec des membres sans droit d’approbation : non', () => {
    expect(autreValideurEligible('auteur', analyse, [m('auteur', 'ADMIN')], QUATRE_YEUX)).toBe(false)
    expect(autreValideurEligible('auteur', analyse, [m('auteur', 'ADMIN'), m('a', 'ANALYSTE'), m('l', 'LECTEUR')], QUATRE_YEUX)).toBe(false)
  })
  it('RSSI au partage restrictif (LECTURE) : non éligible', () => {
    const a = { ...analyse, accesUtilisateurs: [{ userId: 'x', permission: 'LECTURE' as const }] }
    expect(autreValideurEligible('auteur', a, [m('auteur', 'ADMIN'), m('x', 'RSSI')], QUATRE_YEUX)).toBe(false)
  })
  it('liste de membres vide (organisation inconnue) : prudence, on suppose qu’un valideur existe', () => {
    expect(autreValideurEligible('auteur', analyse, [], QUATRE_YEUX)).toBe(true)
  })
})

describe('droitsApprobation', () => {
  const admin = { id: 'auteur', role: 'ADMIN' as const }
  it('ADMIN auteur seul : valide directement, puis peut rouvrir (dérogation tracée) sans pouvoir « approuver » au sens du quatre yeux', () => {
    expect(droitsApprobation(admin, analyse, { structure: QUATRE_YEUX, nbMembres: 1, autreValideur: false }))
      .toEqual({ approuver: false, autoValider: true, revenir: true, revenirSansAutreValideur: true, sansAutreValideur: true })
  })
  it('un autre valideur existe : ni auto-validation, ni réouverture par l’auteur', () => {
    for (const nbMembres of [1, 2]) { // 1 membre direct + un valideur hérité d’une organisation parente
      expect(droitsApprobation(admin, analyse, { structure: QUATRE_YEUX, nbMembres, autreValideur: true }))
        .toEqual({ approuver: false, autoValider: false, revenir: false, revenirSansAutreValideur: false, sansAutreValideur: false })
    }
  })
  it('plusieurs membres, aucun autre valideur : réouverture permise, auto-validation toujours fermée', () => {
    expect(droitsApprobation(admin, analyse, { structure: QUATRE_YEUX, nbMembres: 3, autreValideur: false })).toMatchObject({ autoValider: false, revenir: true })
  })
  it('ANALYSTE auteur dont le valideur est parti : peut rouvrir, jamais approuver', () => {
    expect(droitsApprobation({ id: 'auteur', role: 'ANALYSTE' }, analyse, { structure: QUATRE_YEUX, nbMembres: 1, autreValideur: false }))
      .toMatchObject({ approuver: false, autoValider: false, revenir: true, revenirSansAutreValideur: true })
  })
  it('auteur sans droit d’édition (LECTEUR) ou non-auteur : rien de plus', () => {
    expect(droitsApprobation({ id: 'auteur', role: 'LECTEUR' }, analyse, { structure: QUATRE_YEUX, nbMembres: 1, autreValideur: false }).revenir).toBe(false)
    const a = { ...analyse, accesUtilisateurs: [{ userId: 'ed', permission: 'EDITION' as const }] }
    expect(droitsApprobation({ id: 'ed', role: 'ANALYSTE' }, a, { structure: QUATRE_YEUX, nbMembres: 2, autreValideur: false }).revenir).toBe(false)
  })
  it('approbateur habilité et petite structure : inchangés, sans dérogation', () => {
    expect(droitsApprobation({ id: 'rm', role: 'RISK_MANAGER' }, analyse, { structure: QUATRE_YEUX, nbMembres: 3, autreValideur: true }))
      .toMatchObject({ approuver: true, revenir: true, revenirSansAutreValideur: false })
    expect(droitsApprobation(admin, analyse, { structure: { ...QUATRE_YEUX, petiteStructure: true }, nbMembres: 3, autreValideur: true }))
      .toMatchObject({ approuver: true, autoValider: true, revenir: true, revenirSansAutreValideur: false })
  })
})
