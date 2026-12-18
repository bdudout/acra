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
// Les actions sont des projections légères (aucune relation chargée) : la page est découpée après filtre et tri.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { getAnalyseScope } from '@/lib/org-context.server'
import { resolvePageOrganizationIds } from '@/lib/org-context'
import { getOrgConfig } from '@/lib/org-config.server'
import { gatherActionItems, axesStrategiquesActifs, type AxeDisponible } from '@/lib/action-items.server'
import { peutRattacherStrategie, peutVoirStrategie } from '@/lib/permissions'
import { lirePagination } from '@/lib/pagination'
import { lireFiltresActions, listerActionsPage, TRIS_ACTIONS } from '@/lib/action-items-liste'
import type { EntiteRef } from '@/lib/entites'
import { filtrerMesActions, type IdentiteUtilisateur } from '@/lib/mes-actions'
import { validationsAFaire } from '@/lib/validations-a-faire.server'

export const dynamic = 'force-dynamic'

export const GET = withAccess({ org: 'none' }, async (req: NextRequest, { user }) => {
  const scope = await getAnalyseScope(user.id, user.role)
  const orgIds = resolvePageOrganizationIds(scope.activeOrgId, scope.scope)
  if (!orgIds.length) return NextResponse.json({ error: 'organization_required' }, { status: 400 })

  const sp = req.nextUrl.searchParams
  const mine = sp.get('mine') === '1'
  // Identité de référence lue en base (la session peut ne porter ni nom ni e-mail).
  const moi: IdentiteUtilisateur | null = mine
    ? (await prisma.user.findUnique({ where: { id: user.id }, select: { name: true, email: true } })) ?? { name: user.name, email: user.email }
    : null

  const strategieActiveParOrg = new Map<string, boolean>()
  const items = (await Promise.all(orgIds.map(async (orgId) => {
    const c = await getOrgConfig(orgId)
    strategieActiveParOrg.set(orgId, !!c.strategieActive)
    const tous = await gatherActionItems(orgId, {
      incidentsActive: c.incidentsActive,
      controlePermanentActive: c.controlePermanentActive,
      auditInterneActive: c.auditInterneActive,
      registreRisquesActive: c.registreRisquesActive,
      conformiteActive: c.conformiteActive,
      strategieActive: !!c.strategieActive,
      plansPrivesSecondeLigneActive: c.plansPrivesSecondeLigneActive,
    }, { userId: user.id, role: scope.role, scope: scope.scope, correspondance: c.optionsGolden?.mesActions?.correspondance })
    return moi ? filtrerMesActions(tous, moi, c.optionsGolden?.mesActions?.correspondance) : tous
  }))).flat()
  const validations = mine ? { validations: await validationsAFaire(user.id, user.role, orgIds) } : {}

  const pg = lirePagination(sp, { tris: TRIS_ACTIONS, triDefaut: 'defaut' })
  if (!pg) return NextResponse.json({ items, ...validations })

  const f = lireFiltresActions(sp)
  f.filtre.q = pg.q || undefined
  // Référentiel des entités : seulement si le filtre par entité est demandé (périmètre des organisations lues).
  const entites: EntiteRef[] = f.entite.id
    ? (await prisma.entite.findMany({
        where: { organizationId: { in: orgIds } },
        select: { id: true, nom: true, type: true, alias: true, codeExterne: true, parentId: true, source: true, valideAu: true },
      })).map(e => ({ ...e, alias: Array.isArray(e.alias) ? (e.alias as string[]) : [] }))
    : []
  // Rattachement à un axe : seulement sur l'organisation active explicite (la route POST exige org active).
  const orgActive = orgIds.length === 1 && scope.activeOrgId === orgIds[0] ? orgIds[0] : null
  const possible = !!orgActive && !!scope.role && peutRattacherStrategie(scope.role) && peutVoirStrategie(scope.role) && !!strategieActiveParOrg.get(orgActive)
  const axes: AxeDisponible[] = possible && orgActive && scope.role ? await axesStrategiquesActifs(orgActive, scope.role) : []
  return NextResponse.json({ ...listerActionsPage(items, f, pg, entites, new Date()), rattachement: { possible, axes }, ...validations })
})
