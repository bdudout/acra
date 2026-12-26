// Lot G5a : « Mes actions » — correspondance porteur (texte libre) ↔ utilisateur, et demandes de validation à traiter.
import { describe, it, expect } from 'vitest'
import { estMonAction, filtrerMesActions, doitTraiterDemande, LIEN_VALIDATIONS, joursDeRetard, CORRESPONDANCES_MES_ACTIONS } from '@/lib/mes-actions'

const jean = { name: 'Jean Dupont', email: 'jean.dupont@exemple.fr' }

describe('estMonAction — « Nom <adresse> »', () => {
  it('l’adresse entre chevrons désigne la personne, le nom qui la précède jamais seul', () => {
    const paul = { name: 'Paul', email: 'paul@acme.fr' }
    for (const mode of ['NOM_OU_EMAIL', 'EMAIL_SEUL'] as const) {
      expect(estMonAction('Équipe ; P. Durand <PAUL@acme.fr>', paul, mode)).toBe(true)
      expect(estMonAction('Paul <autre@acme.fr>', paul, mode)).toBe(false)
    }
  })
})

describe('estMonAction', () => {
  it('nom complet : insensible à la casse, aux accents et aux espaces', () => {
    expect(estMonAction('Jean Dupont', jean)).toBe(true)
    expect(estMonAction('  JEAN   dupont ', jean)).toBe(true)
    expect(estMonAction('Héloïse Durand', { name: 'Heloise DURAND', email: null })).toBe(true)
  })
  it('jamais de correspondance partielle d’un mot ou d’une partie du nom', () => {
    expect(estMonAction('Jean', jean)).toBe(false)
    expect(estMonAction('Jean Dupontel', jean)).toBe(false)
    expect(estMonAction('Jean Dupont et Marie', jean)).toBe(false)
    expect(estMonAction('Dupont', jean)).toBe(false)
  })
  it('e-mail complet ou partie locale de l’e-mail', () => {
    expect(estMonAction('JEAN.DUPONT@exemple.fr', jean)).toBe(true)
    expect(estMonAction('jean.dupont', jean)).toBe(true)
    expect(estMonAction('jean.dupont@autre.fr', jean)).toBe(false)
  })
  it('partie locale seulement si elle contient un séparateur (. _ -) : « rssi@org.fr » ≠ « RSSI »', () => {
    const rssi = { name: 'Paul Martin', email: 'rssi@org.fr' }
    expect(estMonAction('RSSI', rssi)).toBe(false)
    expect(estMonAction('rssi@org.fr', rssi)).toBe(true)
    expect(estMonAction('p_martin', { name: null, email: 'p_martin@org.fr' })).toBe(true)
    expect(estMonAction('p-martin', { name: null, email: 'p-martin@org.fr' })).toBe(true)
  })
  it('plusieurs porteurs séparés (virgule, point-virgule, barre oblique)', () => {
    expect(estMonAction('Marie Martin, Jean Dupont', jean)).toBe(true)
    expect(estMonAction('DSI / jean.dupont@exemple.fr', jean)).toBe(true)
    expect(estMonAction('Marie Martin; Paul', jean)).toBe(false)
  })
  it('porteur vide, utilisateur sans nom ni e-mail : jamais', () => {
    expect(estMonAction(null, jean)).toBe(false)
    expect(estMonAction('', jean)).toBe(false)
    expect(estMonAction('Jean Dupont', { name: null, email: null })).toBe(false)
    expect(estMonAction('', { name: '', email: '' })).toBe(false)
  })
  it('EMAIL_SEUL : seule l’adresse complète compte', () => {
    expect(estMonAction('Jean Dupont', jean, 'EMAIL_SEUL')).toBe(false)
    expect(estMonAction('jean.dupont', jean, 'EMAIL_SEUL')).toBe(false)
    expect(estMonAction('Jean.Dupont@Exemple.fr', jean, 'EMAIL_SEUL')).toBe(true)
  })
  it('modes connus', () => {
    expect(CORRESPONDANCES_MES_ACTIONS).toEqual(['NOM_OU_EMAIL', 'EMAIL_SEUL'])
  })
})

describe('filtrerMesActions', () => {
  it('garde les actions dont le porteur correspond', () => {
    const items = [{ id: 'a', porteur: 'Jean Dupont' }, { id: 'b', porteur: 'Jean' }, { id: 'c', porteur: null }, { id: 'd', porteur: 'jean.dupont@exemple.fr' }]
    expect(filtrerMesActions(items, jean).map(i => i.id)).toEqual(['a', 'd'])
    expect(filtrerMesActions(items, jean, 'EMAIL_SEUL').map(i => i.id)).toEqual(['d'])
  })
})

describe('doitTraiterDemande', () => {
  const d = { statut: 'EN_ATTENTE', demandeurId: 'u2', valideurId: null as string | null }
  it('non désignée : seulement si l’utilisateur peut la trancher', () => {
    expect(doitTraiterDemande(d, 'u1', true)).toBe(true)
    expect(doitTraiterDemande(d, 'u1', false)).toBe(false)
  })
  it('valideur désigné : lui seul, et seulement s’il a le droit de trancher', () => {
    expect(doitTraiterDemande({ ...d, valideurId: 'u1' }, 'u1', true)).toBe(true)
    expect(doitTraiterDemande({ ...d, valideurId: 'u1' }, 'u1', false)).toBe(false)
    expect(doitTraiterDemande({ ...d, valideurId: 'u3' }, 'u1', true)).toBe(false)
  })
  it('jamais le demandeur, jamais une demande tranchée', () => {
    expect(doitTraiterDemande({ ...d, demandeurId: 'u1' }, 'u1', true)).toBe(false)
    expect(doitTraiterDemande({ ...d, demandeurId: 'u1', valideurId: 'u1' }, 'u1', true)).toBe(false)
    expect(doitTraiterDemande({ ...d, statut: 'APPROUVEE' }, 'u1', true)).toBe(false)
  })
})

describe('LIEN_VALIDATIONS', () => {
  it('page Validations (où la demande se tranche)', () => {
    expect(LIEN_VALIDATIONS).toBe('/validations')
  })
})

describe('joursDeRetard', () => {
  const now = new Date('2026-11-14T12:00:00Z')
  it('jours écoulés depuis l’échéance d’une action non faite (au moins 1)', () => {
    expect(joursDeRetard({ echeance: new Date('2026-11-04T12:00:00Z'), statut: 'A_FAIRE' }, now)).toBe(10)
    expect(joursDeRetard({ echeance: new Date('2026-11-14T08:00:00Z'), statut: 'EN_COURS' }, now)).toBe(1)
  })
  it('0 : action faite, sans échéance ou échéance future', () => {
    expect(joursDeRetard({ echeance: new Date('2026-11-04T12:00:00Z'), statut: 'FAIT' }, now)).toBe(0)
    expect(joursDeRetard({ echeance: null, statut: 'A_FAIRE' }, now)).toBe(0)
    expect(joursDeRetard({ echeance: new Date('2026-12-01'), statut: 'A_FAIRE' }, now)).toBe(0)
  })
})
