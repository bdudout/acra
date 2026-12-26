// G5b — récapitulatif périodique « Mes actions » : échéance d'envoi, sélection plafonnée, rendu localisé et échappé.
import { describe, expect, it } from 'vitest'
import {
  recapEstDu, frequenceRecap, contenuRecap, recapEmail, lireRecapActions, RECAP_ACTIONS_DEFAUT, LIEN_RECAP_MES_ACTIONS,
  type ActionRecapable,
} from '@/lib/recap-mes-actions'

const NOW = new Date('2026-11-14T07:00:00Z')
const jours = (n: number) => new Date(NOW.getTime() + n * 86_400_000)
const action = (titre: string, echeance: Date | null, statut = 'A_FAIRE', lien: string | null = '/x'): ActionRecapable => ({ titre, echeance, statut, lien })

describe('recapEstDu', () => {
  it('jamais envoyé → dû pour toute fréquence périodique', () => {
    for (const f of ['HEBDOMADAIRE', 'MENSUEL', 'TRIMESTRIEL', 'ANNUEL'] as const) expect(recapEstDu(f, null, NOW)).toBe(true)
  })
  it('hebdomadaire : dû 7 jours après le dernier envoi (tolérance de quelques heures sur l’heure du passage), pas avant', () => {
    expect(recapEstDu('HEBDOMADAIRE', jours(-7), NOW)).toBe(true)
    expect(recapEstDu('HEBDOMADAIRE', new Date(jours(-7).getTime() + 60_000), NOW)).toBe(true)
    expect(recapEstDu('HEBDOMADAIRE', jours(-6), NOW)).toBe(false)
  })
  it('mensuel : dû au même jour du mois suivant', () => {
    expect(recapEstDu('MENSUEL', new Date('2026-10-14T07:00:00Z'), NOW)).toBe(true)
    expect(recapEstDu('MENSUEL', new Date('2026-10-20T07:00:00Z'), NOW)).toBe(false)
  })
  it('fréquence non périodique ou absente → jamais', () => {
    for (const f of ['A_LA_DEMANDE', 'EVENEMENT', 'PROGRAMME', null, undefined] as const) expect(recapEstDu(f, null, NOW)).toBe(false)
  })
})

describe('frequenceRecap', () => {
  it('retient la fréquence périodique la plus rapprochée', () => {
    expect(frequenceRecap(['MENSUEL', 'HEBDOMADAIRE', 'ANNUEL'])).toBe('HEBDOMADAIRE')
    expect(frequenceRecap(['TRIMESTRIEL', 'A_LA_DEMANDE'])).toBe('TRIMESTRIEL')
    expect(frequenceRecap(['A_LA_DEMANDE', null])).toBeNull()
    expect(frequenceRecap([])).toBeNull()
  })
})

describe('lireRecapActions', () => {
  it('défauts : actif, horizon 14 j, plafond 20', () => {
    expect(RECAP_ACTIONS_DEFAUT).toEqual({ actif: true, horizonJours: 14, plafond: 20 })
    expect(lireRecapActions(undefined)).toBeNull()
    expect(lireRecapActions('x')).toBeNull()
  })
  it('bornes : horizon 1–90, plafond 5–100, entiers ; champ invalide → défaut', () => {
    expect(lireRecapActions({ actif: false, horizonJours: 500, plafond: 1 })).toEqual({ actif: false, horizonJours: 90, plafond: 5 })
    expect(lireRecapActions({ horizonJours: 0, plafond: 1000 })).toEqual({ actif: true, horizonJours: 1, plafond: 100 })
    expect(lireRecapActions({ horizonJours: 7.6, plafond: 'x', actif: 'oui' })).toEqual({ actif: true, horizonJours: 8, plafond: 20 })
  })
})

describe('contenuRecap', () => {
  it('rien en retard, rien dans l’horizon, aucune validation → null (pas d’e-mail)', () => {
    expect(contenuRecap([action('loin', jours(30)), action('sans', null), action('faite', jours(-3), 'FAIT')], [], 20, 14, NOW)).toBeNull()
  })
  it('retient les retards et les échéances dans l’horizon, retard d’abord (le plus ancien en tête), puis par échéance', () => {
    const c = contenuRecap([
      action('bientot', jours(10)), action('retard-1', jours(-1)), action('loin', jours(20)),
      action('retard-9', jours(-9)), action('demain', jours(1)), action('faite', jours(-2), 'FAIT'),
    ], [], 20, 14, NOW)!
    expect(c.actions.map(a => a.titre)).toEqual(['retard-9', 'retard-1', 'demain', 'bientot'])
    expect(c.actions[0].joursRetard).toBe(9)
    expect(c.actions[2].joursRetard).toBe(0)
    expect(c.enRetard).toBe(2)
    expect(c.autres).toBe(0)
  })
  it('plafond sur les éléments listés (actions puis validations) + « N autres »', () => {
    const actions = Array.from({ length: 6 }, (_, i) => action(`a${i}`, jours(-(i + 1))))
    const validations = [{ id: 'v1', type: 'REVUE_DONNEE', libelle: 'Revue', createdAt: NOW, lien: '/validations' }]
    const c = contenuRecap(actions, validations, 5, 14, NOW)!
    expect(c.actions).toHaveLength(5)
    expect(c.validations).toHaveLength(0)
    expect(c.autres).toBe(2)
    expect(c.total).toBe(7)
  })
  it('seulement des validations → contenu non vide', () => {
    const c = contenuRecap([], [{ id: 'v1', type: 'VALIDATION_4_YEUX', libelle: 'Incident X', createdAt: NOW, lien: '/validations' }], 20, 14, NOW)!
    expect(c.validations.map(v => v.libelle)).toEqual(['Incident X'])
  })
})

describe('recapEmail', () => {
  const contenu = contenuRecap([action('<script>alert(1)</script>', jours(-2)), action('Patch', jours(3))],
    [{ id: 'v', type: 'REVUE_DONNEE', libelle: 'Revue & co', createdAt: NOW, lien: '/validations' }], 20, 14, NOW)!
  const url = 'https://acra.example/actions?mine=1'
  it('français par défaut ; sujet, sections par organisation, lien vers /actions?mine=1, sans jeton', () => {
    const m = recapEmail(null, { sections: [{ organisation: 'Org <A>', contenu }], url })
    expect(LIEN_RECAP_MES_ACTIONS).toBe('/actions?mine=1')
    expect(m.subject).toMatch(/Mes actions/)
    expect(m.text).toContain('Org <A>')
    expect(m.text).toContain(url)
    expect(m.html).toContain('Org &lt;A&gt;')
    expect(m.html).not.toContain('<script>')
    expect(m.html).toContain('&lt;script&gt;')
    expect(m.html).toContain('Revue &amp; co')
    expect(m.html).toContain(url)
  })
  it('« et N autres » quand le plafond tronque', () => {
    const many = contenuRecap(Array.from({ length: 8 }, (_, i) => action(`a${i}`, jours(-1 - i))), [], 5, 14, NOW)!
    expect(recapEmail('fr', { sections: [{ organisation: 'O', contenu: many }], url }).text).toMatch(/3 autres/)
  })
  it('5 langues : sujets distincts, repli fr pour une langue inconnue', () => {
    const sujets = ['fr', 'en', 'de', 'es', 'it'].map(l => recapEmail(l, { sections: [{ organisation: 'O', contenu }], url }).subject)
    expect(new Set(sujets).size).toBe(5)
    expect(recapEmail('xx', { sections: [{ organisation: 'O', contenu }], url }).subject).toBe(sujets[0])
  })
  it('sans URL d’application : pas de bouton ni de lien', () => {
    const m = recapEmail('en', { sections: [{ organisation: 'O', contenu }], url: null })
    expect(m.html).not.toContain('href=')
  })
})

describe('nouveaux ajustements (plan-action-unique.md, R4)', () => {
  const avec = (titre: string, echeance: Date | null, nouveaux: number, proposes = 0, statut = 'A_FAIRE') => ({ ...action(titre, echeance, statut), ajustements: { total: 3, nouveaux, proposes } })
  it('un ajustement nouveau suffit à déclencher l’envoi, même sans échéance', () => {
    const c = contenuRecap([avec('MFA', null, 2, 1)], [], 20, 14, NOW)!
    expect(c.ajustements).toEqual([{ titre: 'MFA', nouveaux: 2, proposes: 1 }])
    expect(c).toMatchObject({ actions: [], total: 1, autres: 0 })
    expect(contenuRecap([avec('MFA', null, 0)], [], 20, 14, NOW)).toBeNull()
  })
  it('action terminée avec un ajustement proposé : signalée ; le plafond et « autres » en tiennent compte', () => {
    expect(contenuRecap([avec('Fini', null, 1, 1, 'FAIT')], [], 20, 14, NOW)?.ajustements).toHaveLength(1)
    const c = contenuRecap(Array.from({ length: 8 }, (_, i) => avec(`a${i}`, null, 1)), [], 5, 14, NOW)!
    expect(c.ajustements).toHaveLength(5)
    expect(c.autres).toBe(3)
  })
  it('section traduite dans les 5 langues, titre échappé', () => {
    const contenu = contenuRecap([avec('<b>MFA</b>', null, 2, 1)], [], 20, 14, NOW)!
    const textes = ['fr', 'en', 'de', 'es', 'it'].map(l => recapEmail(l, { sections: [{ organisation: 'Org', contenu }], url: null }))
    expect(new Set(textes.map(m => m.text)).size).toBe(5)
    expect(textes[0].text).toContain('2 nouveaux ajustements, dont 1 à accepter')
    for (const m of textes) { expect(m.html).not.toContain('<b>MFA'); expect(m.text).toContain('MFA') }
  })
  it('une action en retard ET complétée compte une fois', () => {
    const c = contenuRecap([avec('MFA', new Date('2026-01-01'), 1)], [], 10, 7, NOW)!
    expect(c).toMatchObject({ total: 1, autres: 0 })
    expect([c.actions.length, c.ajustements.length]).toEqual([1, 1])
  })
  it('constat traité par l’action d’une autre personne : le renvoi est écrit', () => {
    const c = contenuRecap([{ ...action('Constat', new Date('2026-01-01')), couvertePar: { planActionId: 'p', titre: 'Action commune' } }], [], 10, 7, NOW)!
    for (const l of ['fr', 'en', 'de', 'es', 'it']) expect(recapEmail(l, { sections: [{ organisation: 'Org', contenu: c }], url: null }).text).toContain('Action commune')
  })
})
