/**
 * Rejeu 16 — carte « conformité » du tableau de bord, sur base réelle : les organisations dont les lignes de conformité
 * (taux, non-conformités) sont chargées excluent celles où l'utilisateur n'est que Lecteur ou Métier (rôle EFFECTIF par
 * organisation, appartenance directe prioritaire sur la couverture du groupe). Les autres rôles sont inchangés.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser } from './helpers'
import { orgIdsDonneesConformiteLisibles } from '@/lib/conformite-lecture.server'

afterAll(async () => { await prisma.$disconnect() })

let groupe: { id: string }, filiale: { id: string }
beforeAll(async () => {
  groupe = await makeOrg('Groupe dashboard')
  filiale = await prisma.organization.create({ data: { id: `${groupe.id}-f`, nom: `Filiale ${groupe.id}`, slug: `${groupe.id}-f`, path: `/${groupe.id}/${groupe.id}-f/`, parentId: groupe.id } })
})

describe('orgIdsDonneesConformiteLisibles (base réelle)', () => {
  it('Lecteur et Métier : aucune organisation', async () => {
    for (const r of ['LECTEUR', 'METIER'] as const) {
      const u = await makeUser(r, [{ id: groupe.id, role: r }])
      expect(await orgIdsDonneesConformiteLisibles(u.id, r, [groupe.id])).toEqual([])
    }
  })
  it('AUDITEUR, CONTROLEUR, DIRECTION_METIER, RSSI : inchangé', async () => {
    for (const r of ['AUDITEUR', 'CONTROLEUR', 'DIRECTION_METIER', 'RSSI'] as const) {
      const u = await makeUser(r, [{ id: groupe.id, role: r }])
      expect(await orgIdsDonneesConformiteLisibles(u.id, r, [groupe.id])).toEqual([groupe.id])
    }
  })
  it('RSSI du groupe (SUBTREE) mais Lecteur direct de la filiale : seule la filiale est retirée', async () => {
    const u = await prisma.user.create({
      data: {
        email: `rssi-mixte-${groupe.id}@test.acra`, name: 'Test', role: 'RSSI',
        memberships: { create: [{ organizationId: groupe.id, role: 'RSSI', scope: 'SUBTREE' }, { organizationId: filiale.id, role: 'LECTEUR', scope: 'NODE' }] },
      },
    })
    expect(await orgIdsDonneesConformiteLisibles(u.id, 'RSSI', [groupe.id, filiale.id])).toEqual([groupe.id])
  })
  it('rôle d’instance RSSI sans appartenance : rien (aucun rôle effectif)', async () => {
    const u = await makeUser('RSSI', [])
    expect(await orgIdsDonneesConformiteLisibles(u.id, 'RSSI', [groupe.id])).toEqual([])
  })
})
