// ─── GET /api/actions — vue unifiée des plans d'action (page /actions), paginée côté serveur (lot V1) ──
// Même périmètre que la page : organisation active, ou bilan consolidé en lecture pour le SUPER_ADMIN sans
// organisation focalisée (resolvePageOrganizationIds) ; modules actifs par organisation ; accès fin aux analyses
// et liens selon le rôle (gatherActionItems).
//  • sans `page` : toutes les actions `{ items }` ;
//  • `?page=&taille=&tri=&ordre=&q=` + `origine`, `priorite` (code ou 1/2/3), `statut`, `echeance` (ou `filtre=retard`),
//    `porteur`, `entite`/`sousEntites`, `col` (filtres de colonne JSON), `categorie`, `axe` (lot S2)
//    → `{ items, pagination, synthese, valeurs, axes, rattachement }`. `rattachement` : menu « Rattacher à un axe »
//    (rôle `peutRattacherStrategie`, module Stratégie actif, organisation active explicite ; sinon `possible: false`).
//  • `mine=1` (lot G5a, « Mes actions ») : actions dont le porteur désigne l'utilisateur de la session (lib/mes-actions,
//    option golden `mesActions.correspondance` de chaque organisation), filtrées AVANT filtres, synthèse et pagination ;
//    plus `validations` : demandes EN_ATTENTE des organisations lues qui lui reviennent (lib/validations-a-faire.server).
// Chargement partagé avec l'export Excel (./export) : lib/actions-liste.server.
// Les actions sont des projections légères (aucune relation chargée) : la page est découpée après filtre et tri.
import { NextRequest, NextResponse } from 'next/server'
import { withAccess } from '@/lib/with-access.server'
import { chargerActions, entitesDuFiltre } from '@/lib/actions-liste.server'
import { axesStrategiquesActifs, type AxeDisponible } from '@/lib/action-items.server'
import { peutRattacherStrategie, peutVoirStrategie } from '@/lib/permissions'
import { lirePagination } from '@/lib/pagination'
import { lireFiltresActions, listerActionsPage, TRIS_ACTIONS } from '@/lib/action-items-liste'
import { validationsAFaire } from '@/lib/validations-a-faire.server'

export const dynamic = 'force-dynamic'

export const GET = withAccess({ org: 'none' }, async (req: NextRequest, { user }) => {
  const sp = req.nextUrl.searchParams
  const d = await chargerActions(user, sp)
  if (!d) return NextResponse.json({ error: 'organization_required' }, { status: 400 })
  const { scope, orgIds, mine, items } = d
  const validations = mine ? { validations: await validationsAFaire(user.id, user.role, orgIds) } : {}

  const pg = lirePagination(sp, { tris: TRIS_ACTIONS, triDefaut: 'defaut' })
  if (!pg) return NextResponse.json({ items, ...validations })

  const f = lireFiltresActions(sp)
  f.filtre.q = pg.q || undefined
  const entites = await entitesDuFiltre(f, orgIds)
  // Rattachement à un axe : seulement sur l'organisation active explicite (la route POST exige org active).
  const orgActive = orgIds.length === 1 && scope.activeOrgId === orgIds[0] ? orgIds[0] : null
  const possible = !!orgActive && !!scope.role && peutRattacherStrategie(scope.role) && peutVoirStrategie(scope.role) && !!d.orgs[0].mod.strategieActive
  const axes: AxeDisponible[] = possible && orgActive && scope.role ? await axesStrategiquesActifs(orgActive, scope.role) : []
  return NextResponse.json({ ...listerActionsPage(items, f, pg, entites, new Date()), rattachement: { possible, axes }, ...validations })
})
