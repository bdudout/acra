// ─── GET /api/actions/export — feuille de route en Excel (R6) ────────────────
// Mêmes paramètres, mêmes droits et même tri que GET /api/actions (sans pagination). Deux feuilles : actions et
// ajustements ; une origine illisible n'est pas nommée, un ajustement qui en vient perd son motif (vueAjustement).
// Export limité en débit et journalisé (compteurs, jamais de contenu).
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { refusDebitExport } from '@/lib/export-debit.server'
import { chargerActions, entitesDuFiltre } from '@/lib/actions-liste.server'
import { filtrerEtTrierActions, lireFiltresActions, TRIS_ACTIONS } from '@/lib/action-items-liste'
import { lirePagination } from '@/lib/pagination'
import { chargerLecturePlans, lireOrigines, type LienPlan } from '@/lib/plan-action-origines.server'
import { vueAjustement } from '@/lib/plan-action-fiche.server'
import { lireIdentifiantsExternes } from '@/lib/strategie'
import { buildActionsXlsx, type LigneAjustementExport, type ReferenceExport } from '@/lib/actions-xlsx'
import { getServerLocale, getT } from '@/lib/i18n'
import { auditLog, getClientIp } from '@/lib/logger'

export const dynamic = 'force-dynamic'

export const GET = withAccess({ org: 'none' }, async (req: NextRequest, { user }) => {
  const refus = await refusDebitExport('actions', user.id)
  if (refus) return refus
  const sp = new URLSearchParams(req.nextUrl.searchParams)
  const d = await chargerActions(user, sp)
  if (!d) return NextResponse.json({ error: 'organization_required' }, { status: 400 })

  sp.set('page', '1') // tri et recherche lus comme la liste ; toutes les lignes sont exportées
  const pg = lirePagination(sp, { tris: TRIS_ACTIONS, triDefaut: 'defaut' })!
  const f = lireFiltresActions(sp)
  f.filtre.q = pg.q || undefined
  const now = new Date()
  const { tries } = filtrerEtTrierActions(d.items, f, pg, await entitesDuFiltre(f, d.orgIds), now)

  const noms = new Map((await prisma.organization.findMany({ where: { id: { in: d.orgIds } }, select: { id: true, nom: true } })).map(o => [o.id, o.nom]))
  const orgDe = new Map(d.orgs.flatMap(o => o.items.map(i => [i, o.orgId] as const)))
  const references = new Map<string, ReferenceExport>()
  const ajustementsDe = new Map<string, Omit<LigneAjustementExport, 'action' | 'organisation'>[]>()
  await Promise.all(d.orgs.map(async ({ orgId, mod, access }) => {
    const ids = tries.flatMap(i => (i.planActionId && orgDe.get(i) === orgId ? [i.planActionId] : []))
    if (!ids.length) return
    const plans = await prisma.planAction.findMany({
      where: { organizationId: orgId, id: { in: ids } },
      select: { id: true, porteurId: true, referenceInterne: true, identifiantsExternes: true, lienExterne: true, ajustements: { orderBy: { createdAt: 'desc' } } },
    })
    const lecture = await chargerLecturePlans(orgId, mod, access)
    const origines = await lireOrigines(lecture, plans.flatMap(p => p.ajustements.flatMap((a): LienPlan[] => (a.lienType && a.lienTargetId ? [{ type: a.lienType, targetId: a.lienTargetId, ref: a.lienRef, label: a.lienLabel }] : []))))
    for (const p of plans) {
      references.set(p.id, { referenceInterne: p.referenceInterne, identifiantsExternes: lireIdentifiantsExternes(p.identifiantsExternes), lienExterne: p.lienExterne })
      ajustementsDe.set(p.id, p.ajustements.map(a => { const v = vueAjustement(a, origines, access.role, p.porteurId === access.userId); return { ...v, origine: v.lienLabel } }))
    }
  }))

  const nomDe = (i: (typeof tries)[number]) => noms.get(orgDe.get(i) ?? '') ?? ''
  const ajustements = tries.flatMap(i => (i.planActionId ? ajustementsDe.get(i.planActionId) ?? [] : []).map(a => ({ ...a, action: i.titre, organisation: nomDe(i) })))
  const locale = await getServerLocale()
  const buf = await buildActionsXlsx({
    t: getT(locale), locale, now, consolide: d.orgIds.length > 1, organisation: d.orgIds.length === 1 ? noms.get(d.orgIds[0]) ?? '' : '',
    lignes: tries.map(item => ({ item, organisation: nomDe(item), reference: item.planActionId ? references.get(item.planActionId) ?? null : null })),
    ajustements,
  })
  await auditLog('EXPORT', {
    userId: user.id, userRole: d.scope.role, organizationId: d.orgIds.length === 1 ? d.orgIds[0] : undefined, ip: getClientIp(req), targetType: 'plans_actions',
    details: { format: 'xlsx', actions: tries.length, ajustements: ajustements.length, organisations: d.orgIds.length, mine: d.mine },
  })
  return new NextResponse(new Uint8Array(buf), { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="plan-actions-${now.toISOString().slice(0, 10)}.xlsx"`,
    'Cache-Control': 'no-store',
  } })
})
