/**
 * Validation d'une proposition MCP sans double application (MCP-3) et file filtrée
 * selon les droits du relecteur (MCP-4) — logique décidable de la route, testée sans base.
 */
import { describe, it, expect, vi } from 'vitest'
import {
  DELAI_RESERVATION_MS, libererReservationsEchues, peutValiderPropositionOrg, reservationEchue,
} from '@/lib/mcp-proposal-review.server'

const db = (count: number) => {
  const updateMany = vi.fn(async (..._a: unknown[]) => ({ count }))
  return { updateMany, client: { mcpProposal: { updateMany } } as never }
}
const arg = (fn: { mock: { calls: unknown[][] } }, i = 0) => fn.mock.calls[i][0] as { where: Record<string, unknown>; data: Record<string, unknown> }

// Limites connues 1.0.6 : code mort retiré (référencé seulement par ses tests) — la route d'acceptation tient sa
// propre réservation et réutilise `enregistrerObjetApplique`, `libererReservationsEchues` et `ERREUR_DEJA_TRAITEE`.
describe('code mort retiré', () => {
  it('marquerAccepteeDansTx, marquerRejetee, avecReservation et PropositionDejaTraitee ne sont plus exportés', async () => {
    const mod = await import('@/lib/mcp-proposal-review.server') as Record<string, unknown>
    for (const nom of ['marquerAccepteeDansTx', 'marquerRejetee', 'avecReservation', 'PropositionDejaTraitee']) expect(mod[nom]).toBeUndefined()
    expect(mod.ERREUR_DEJA_TRAITEE).toBe('Proposition déjà traitée')
  })
})

describe('réservation échue (processus interrompu entre réservation et finalisation)', () => {
  const now = new Date('2026-11-28T12:00:00Z')
  it('EN_COURS depuis plus que le délai → échue ; récente, ou autre statut → non', () => {
    expect(DELAI_RESERVATION_MS).toBe(15 * 60_000)
    expect(reservationEchue({ statut: 'EN_COURS', updatedAt: new Date(now.getTime() - 16 * 60_000) }, now)).toBe(true)
    expect(reservationEchue({ statut: 'EN_COURS', updatedAt: new Date(now.getTime() - 60_000) }, now)).toBe(false)
    expect(reservationEchue({ statut: 'EN_ATTENTE', updatedAt: new Date(0) }, now)).toBe(false)
  })
  it('libère (EN_COURS → EN_ATTENTE) seulement les réservations plus vieilles que le délai, dans le périmètre donné', async () => {
    const { updateMany, client } = db(2)
    expect(await libererReservationsEchues(client, { organizationId: 'orgA' }, now)).toBe(2)
    expect(arg(updateMany)).toEqual({
      where: { organizationId: 'orgA', statut: 'EN_COURS', updatedAt: { lt: new Date(now.getTime() - DELAI_RESERVATION_MS) } },
      data: { statut: 'EN_ATTENTE' },
    })
  })
})

describe('peutValiderPropositionOrg (même règle que l\'acceptation)', () => {
  const opts = { petiteStructure: false }
  it('plan d\'action : gouvernance ; un ANALYSTE ne le voit pas', () => {
    expect(peutValiderPropositionOrg('plan_action', 'RISK_MANAGER', 'u', opts)).toBe(true)
    expect(peutValiderPropositionOrg('plan_action', 'ANALYSTE', 'u', opts)).toBe(false)
  })
  it('projet 360 / nouvelle analyse : droit de créer une analyse ; PSSI : administrateur', () => {
    expect(peutValiderPropositionOrg('projet360', 'ANALYSTE', 'u', opts)).toBe(true)
    expect(peutValiderPropositionOrg('analysis_create', 'LECTEUR', 'u', opts)).toBe(false)
    expect(peutValiderPropositionOrg('pssi', 'RSSI', 'u', opts)).toBe(false)
    expect(peutValiderPropositionOrg('pssi', 'ADMIN', 'u', opts)).toBe(true)
  })
  it('conformité : gestion de la conformité ; type inconnu : jamais', () => {
    expect(peutValiderPropositionOrg('conformite', 'LECTEUR', 'u', opts)).toBe(false)
    expect(peutValiderPropositionOrg('inconnu', 'ADMIN', 'u', opts)).toBe(false)
  })
})

// O6 (rejeu v2-2, 2026-12-16) : proposition ancrée à une analyse (risque, mesure, import). L'ACCEPTATION écrit dans
// l'analyse : droit d'édition de l'ancre. Le REJET n'écrit rien dans l'analyse : ouvert aussi à un rôle valideur
// (RISK_MANAGER, RSSI, ADMIN) qui peut LIRE l'ancre.
import { decisionPropositionAnalysePermise } from '@/lib/mcp-proposal-review.server'
describe('decisionPropositionAnalysePermise (O6)', () => {
  const lecteurSeul = { editable: false, lisible: true }
  it('accept : seulement avec le droit d\'édition', () => {
    expect(decisionPropositionAnalysePermise('accept', 'RISK_MANAGER', { editable: true, lisible: true })).toBe(true)
    for (const r of ['RISK_MANAGER', 'RSSI', 'ADMIN', 'LECTEUR'] as const) expect(decisionPropositionAnalysePermise('accept', r, lecteurSeul)).toBe(false)
  })
  it('reject : RM, RSSI, ADMIN, SUPER_ADMIN qui lisent l\'ancre', () => {
    for (const r of ['RISK_MANAGER', 'RSSI', 'ADMIN', 'SUPER_ADMIN'] as const) expect(decisionPropositionAnalysePermise('reject', r, lecteurSeul)).toBe(true)
  })
  it('reject : autres rôles non éditeurs refusés (ANALYSTE, LECTEUR, AUDITEUR, DIRECTION_METIER)', () => {
    for (const r of ['ANALYSTE', 'LECTEUR', 'AUDITEUR', 'DIRECTION_METIER'] as const) expect(decisionPropositionAnalysePermise('reject', r, lecteurSeul)).toBe(false)
  })
  it('reject : un éditeur, quel que soit son rôle', () => {
    expect(decisionPropositionAnalysePermise('reject', 'ANALYSTE', { editable: true, lisible: true })).toBe(true)
  })
  it('reject : valideur qui ne lit pas l\'ancre (statut non publié, sans partage) refusé', () => {
    expect(decisionPropositionAnalysePermise('reject', 'RSSI', { editable: false, lisible: false })).toBe(false)
  })
})
