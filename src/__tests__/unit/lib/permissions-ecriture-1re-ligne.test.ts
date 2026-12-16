/**
 * Recette 2026-12-16 (B-K5, C-KO-2) — l'AUDITEUR (3ᵉ ligne : écriture réservée au module Audit interne) et la
 * DIRECTION_METIER (lecture + acceptation des risques résiduels) n'écrivent pas dans les dispositifs de 1ʳᵉ ligne :
 * registre des risques, mesures KRI, demande de dérogation, exécution d'un contrôle. Ce qui leur est propre reste ouvert.
 */
import { describe, expect, it } from 'vitest'
import {
  canAcceptResidualRisks, peutDemanderDerogation, peutEcrireAudit, peutEcrireRegistreRisques, peutExecuterControle,
  peutMesurerKri, ROLES_ATTRIBUABLES, type UserRole,
} from '@/lib/permissions'

const SANS_ECRITURE: UserRole[] = ['LECTEUR', 'AUDITEUR', 'DIRECTION_METIER']
const AVEC_ECRITURE: UserRole[] = (['SUPER_ADMIN', ...ROLES_ATTRIBUABLES] as UserRole[]).filter(r => !SANS_ECRITURE.includes(r))

describe.each([
  ['peutEcrireRegistreRisques', peutEcrireRegistreRisques],
  ['peutMesurerKri', peutMesurerKri],
  ['peutDemanderDerogation', peutDemanderDerogation],
  ['peutExecuterControle', peutExecuterControle],
] as const)('%s', (_nom, fn) => {
  it.each(SANS_ECRITURE)('refuse %s', role => expect(fn(role)).toBe(false))
  it.each(AVEC_ECRITURE)('autorise %s', role => expect(fn(role)).toBe(true))
})

describe('ce que leur rôle autorise reste ouvert', () => {
  it('l’AUDITEUR écrit dans le module Audit interne', () => expect(peutEcrireAudit('AUDITEUR')).toBe(true))
  it('la DIRECTION_METIER accepte les risques résiduels', () => {
    expect(canAcceptResidualRisks({ id: 'u', role: 'DIRECTION_METIER' }, true)).toBe(true)
  })
})

// KO-B3 (recette v2 2026-12-16) : prédicat partagé par GET /api/resilience/dependances et la page /reglementaire
// (l'encart n'appelle pas la route quand le rôle n'y a pas droit).
import { peutLireDependancesCritiques } from '@/lib/permissions'

describe('peutLireDependancesCritiques', () => {
  it('gestion du registre TIC ou lecture globale du dispositif : oui ; ANALYSTE, METIER, LECTEUR : non', () => {
    for (const r of ['ADMIN', 'RSSI', 'RISK_MANAGER', 'CONFORMITE', 'DPO', 'DIRECTION_METIER', 'CONTROLEUR', 'AUDITEUR'] as const) expect(peutLireDependancesCritiques(r)).toBe(true)
    for (const r of ['ANALYSTE', 'METIER', 'LECTEUR'] as const) expect(peutLireDependancesCritiques(r)).toBe(false)
  })
})
