// Rejeu 16 (fuite API) — décision du pilote : les DONNÉES de conformité d'une organisation (taux, évaluations,
// suivis, traitements, carte du tableau de bord) sont fermées aux seuls rôles en lecture seule (Lecteur, Métier).
// `peutLireConformite` reste la règle de l'écran /conformite complet ; la 3ᵉ ligne garde l'historique du tableau de bord.
import { describe, expect, it } from 'vitest'
import { peutLireConformite, peutLireDonneesConformite, type UserRole } from '@/lib/permissions'
import { roleEffectifDansOrg, type Membership, type OrgNode } from '@/lib/org-context'

describe('peutLireDonneesConformite', () => {
  it('Lecteur et Métier : refusés', () => {
    expect(peutLireDonneesConformite('LECTEUR')).toBe(false)
    expect(peutLireDonneesConformite('METIER')).toBe(false)
  })
  it('tous les autres rôles : autorisés, 3ᵉ ligne et direction comprises', () => {
    const autres: UserRole[] = ['ANALYSTE', 'RISK_MANAGER', 'RSSI', 'ADMIN', 'SUPER_ADMIN', 'DIRECTION_METIER', 'AUDITEUR', 'CONTROLEUR', 'CONFORMITE', 'DPO']
    for (const r of autres) expect(peutLireDonneesConformite(r), r).toBe(true)
  })
  it('distincte de l’écran complet : AUDITEUR lit les données sans avoir l’écran /conformite', () => {
    expect(peutLireConformite('AUDITEUR')).toBe(false)
    expect(peutLireDonneesConformite('AUDITEUR')).toBe(true)
  })
})

describe('roleEffectifDansOrg (même règle que getEffectiveRoleForOrg)', () => {
  const orgs: OrgNode[] = [
    { id: 'g', path: '/g/' }, { id: 'f1', path: '/g/f1/' }, { id: 'f2', path: '/g/f2/' }, { id: 'x', path: '/x/' },
  ]
  const m = (organizationId: string, role: UserRole, scope: Membership['scope']): Membership => ({ organizationId, role, scope })

  it('appartenance directe prioritaire sur la couverture SUBTREE', () => {
    const ms = [m('g', 'RSSI', 'SUBTREE'), m('f1', 'LECTEUR', 'NODE')]
    expect(roleEffectifDansOrg('f1', ms, orgs)).toBe('LECTEUR')
    expect(roleEffectifDansOrg('f2', ms, orgs)).toBe('RSSI')
    expect(roleEffectifDansOrg('g', ms, orgs)).toBe('RSSI')
  })
  it('NODE ne couvre pas les filiales ; organisation inconnue ou hors arbre → null', () => {
    const ms = [m('g', 'RSSI', 'NODE')]
    expect(roleEffectifDansOrg('f1', ms, orgs)).toBeNull()
    expect(roleEffectifDansOrg('x', ms, orgs)).toBeNull()
    expect(roleEffectifDansOrg('inconnue', ms, orgs)).toBeNull()
  })
})

describe('tableau de bord : lignes de conformité d’organisation filtrées côté serveur', () => {
  it('dashboard/page.tsx charge les conformités sur orgIdsDonneesConformiteLisibles, pas sur tout le périmètre', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/app/dashboard/page.tsx', 'utf8')
    expect(src).toMatch(/orgIdsDonneesConformiteLisibles\(userId, userRole, /)
    const requete = src.slice(src.indexOf('prisma.conformite.findMany'), src.indexOf('prisma.conformite.findMany') + 120)
    expect(requete).toMatch(/organizationId: \{ in: orgIdsConformite \}/)
  })
})
