import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import Navbar from '@/components/Navbar'
import EnTetePage from '@/components/ui/EnTetePage'
import { getServerT, getServerLocale } from '@/lib/i18n'
import { getAnalyseScope, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { peutGererConformite, type UserRole } from '@/lib/permissions'
import { sanitizeConformite, conformiteStats, type ConformiteEntry } from '@/lib/conformite'
import type { Exigence } from '@/lib/referentiel'
import { getExigencesFor, listReferentiels } from '@/lib/referentiel.server'
import { avecAnciennesExigences } from '@/lib/anciennes-exigences'
import { rollupConformiteTree, type RollupConfInput } from '@/lib/conformite-rollup'
import ConformiteHeatmap, { type HeatmapRow, type HeatmapRef } from '@/components/ConformiteHeatmap'
import ConformiteGauges from '@/components/ConformiteGauges'
import ConformiteTrendTabs from '@/components/ConformiteTrendTabs'
import { globalConformiteTrend } from '@/lib/conformite-trend'
import { getOrgConfig } from '@/lib/org-config.server'
import { motifRefusSoa, accesEcranSoa } from '@/lib/soa-acces'
import { lienNis2 } from '@/lib/nis2-preparation.server'
import ConformiteSoaSeule from '@/components/ConformiteSoaSeule'

export const dynamic = 'force-dynamic'
export const revalidate = 0

/** Dashboard GLOBAL de conformité (Palier 3) : heatmap orgs × référentiels avec
 *  roll-up sur l'arbre d'organisations. Gestion : gouvernance (dont CONFORMITE et DPO) ; l'analyste consulte. */
export default async function ConformiteGlobalPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const userRole: UserRole = ((session.user as { role?: UserRole }).role) ?? 'ANALYSTE'
  const scope = await getAnalyseScope(userId, userRole)
  // Aucune organisation dans le périmètre : rien à consulter. Seul le SUPER_ADMIN a la vue de toutes les organisations.
  const toutes = scope.scope.isSuperAdmin === true
  const visibleOrgIds = scope.scope.visibleOrgIds
  if (!toutes && !scope.activeOrgId) redirect('/dashboard')
  // Rôle EFFECTIF dans l'organisation active (même règle que l'API de conformité).
  const role = scope.role
  // Règle unique (lib/soa-acces) : écran complet, écran restreint à la SoA (Lecteur, Métier, si l'organisation active
  // le permet), sinon redirection (comportement historique).
  const cfgActive = await getOrgConfig(scope.activeOrgId)
  const acces = accesEcranSoa(role, cfgActive)
  if (!acces) redirect('/dashboard')
  if (acces === 'soa') {
    // Organisations du périmètre (jamais « toutes » : périmètre vide → l'organisation active) où la SoA est ouverte au
    // rôle EFFECTIF dans CETTE organisation, selon SA configuration — même règle que l'API de téléchargement.
    const candidates = (scope.scope.visibleOrgIds?.length ? scope.scope.visibleOrgIds : [scope.activeOrgId]).filter((id): id is string => !!id)
    const ouvertes: string[] = []
    for (const orgId of candidates) {
      const roleOrg = (await getEffectiveRoleForOrg(userId, userRole, orgId)) ?? role
      if (!motifRefusSoa(roleOrg, await getOrgConfig(orgId))) ouvertes.push(orgId)
    }
    // Appel direct (composant serveur asynchrone) : le rendu attend la lecture des SoA.
    return ConformiteSoaSeule({ orgIds: ouvertes })
  }
  // L'analyste consulte : pas de lien vers l'éditeur du socle (réservé à la gestion).
  const peutGerer = peutGererConformite(role)
  // Préparation NIS 2 : lien si l'organisation active peut être concernée (R7) ; « Non concernée » : lien discret pour revoir le statut.
  const nis2 = await lienNis2(scope.activeOrgId, role, cfgActive)

  const t = await getServerT()
  const locale = await getServerLocale()

  // Entités de conformité des organisations visibles (toutes pour le SUPER_ADMIN non focalisé).
  const confs = await prisma.conformite.findMany({
    // (Les profils opérationnels US/UK ont leur propre table : OperationalProfile.)
    where: toutes ? {} : { organizationId: { in: visibleOrgIds } },
    select: {
      organizationId: true, referentiel: true, entries: true, updatedAt: true,
      organization: { select: { nom: true, path: true } },
      snapshots: { select: { entries: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
    },
  })

  // Nœuds d'organisation (id, path, nom) — dédupliqués.
  const orgMap = new Map<string, { id: string; path: string; nom: string }>()
  for (const c of confs) {
    if (!orgMap.has(c.organizationId)) {
      orgMap.set(c.organizationId, { id: c.organizationId, path: c.organization?.path ?? '/', nom: c.organization?.nom ?? c.organizationId })
    }
  }
  const orgs = [...orgMap.values()]

  // Cellules (stats par org × référentiel) pour le roll-up. Le total est résolu
  // par le résolveur unifié (livré cyber + GRC + custom), comme l'éditeur de socle.
  // Custom = dépend de l'org → cache par (orgId, référentiel). Plusieurs suivis
  // (org-wide + entités) d'un même org×référentiel sont mis en commun par le roll-up.
  const exigencesByOrgRef = new Map<string, Exigence[]>()
  const totalFor = async (orgId: string, ref: string, entries: ConformiteEntry[]) => {
    const key = `${orgId}|${ref}`
    if (!exigencesByOrgRef.has(key)) exigencesByOrgRef.set(key, await getExigencesFor(ref, orgId, locale))
    return avecAnciennesExigences(ref, exigencesByOrgRef.get(key)!, entries.map(e => e.ref), locale).length
  }
  type Cell = RollupConfInput & { deroge: number; couvDerog: number; couvAccept: number; couvPlan: number; partielNet: number }
  const cells: Cell[] = await Promise.all(confs.map(async c => {
    const entries = sanitizeConformite(c.entries)
    const s = conformiteStats(entries, await totalFor(c.organizationId, c.referentiel, entries))
    return {
      organizationId: c.organizationId, referentiel: c.referentiel,
      conforme: s.conforme, partiel: s.partiel, nonConforme: s.nonConforme, na: s.na, deroge: s.deroge,
      couvDerog: s.couvertureDerogation, couvAccept: s.couvertureAcceptation, couvPlan: s.couverturePlanAction,
      partielNet: s.partielNonTraite, total: s.total,
    }
  }))

  const rollup = rollupConformiteTree(orgs.map(o => ({ id: o.id, path: o.path })), cells)

  // Cadrans globaux : conforme + couvertures d'écarts (dérogation / acceptation /
  // plan d'action) agrégées sur tous les suivis. pertinents = conforme + partiel +
  // non conforme + dérogé.
  const g = cells.reduce((a, c) => ({
    conforme: a.conforme + c.conforme, partiel: a.partiel + c.partiel,
    nonConforme: a.nonConforme + c.nonConforme, na: a.na + c.na, deroge: a.deroge + c.deroge,
    couvDerog: a.couvDerog + c.couvDerog, couvAccept: a.couvAccept + c.couvAccept, couvPlan: a.couvPlan + c.couvPlan,
    partielNet: a.partielNet + c.partielNet,
  }), { conforme: 0, partiel: 0, nonConforme: 0, na: 0, deroge: 0, couvDerog: 0, couvAccept: 0, couvPlan: 0, partielNet: 0 })
  const gPert = g.conforme + g.partiel + g.nonConforme + g.deroge

  // Tendance globale (as-of) : timeline de chaque suivi = ses snapshots + son état
  // courant, agrégés par date. pertinents = conforme + partiel + non conforme + dérogé.
  const pointOf = (entries: unknown, date: Date) => {
    const s = conformiteStats(sanitizeConformite(entries), 0)
    return { date, conforme: s.conforme, pertinents: s.conforme + s.partiel + s.nonConforme + s.deroge }
  }
  const trend = globalConformiteTrend(confs.map(cf => ({
    points: [...cf.snapshots.map(sn => pointOf(sn.entries, sn.createdAt)), pointOf(cf.entries, cf.updatedAt)],
  })))

  // Référentiels présents (colonnes), triés par nom — noms résolus via le
  // catalogue unifié (union des orgs visibles), avec repli sur le code.
  const refIds = new Set(confs.map(c => c.referentiel))
  const nomByCode = new Map<string, string>()
  for (const o of orgs) {
    for (const r of await listReferentiels(o.id, locale)) {
      if (refIds.has(r.code)) nomByCode.set(r.code, r.nom)
    }
  }
  const refs: HeatmapRef[] = [...refIds]
    .map(id => ({ id, nom: nomByCode.get(id) ?? id }))
    .sort((a, b) => a.nom.localeCompare(b.nom))

  // Séries de tendance : « Global » (tous référentiels) + un onglet par référentiel.
  const trendGlobalLabel = t.conformiteGlobal.trendGlobalTab
  const trendSeries = [
    { key: '__global', label: trendGlobalLabel, points: trend },
    ...refs.map(r => ({
      key: r.id, label: r.nom,
      points: globalConformiteTrend(
        confs.filter(cf => cf.referentiel === r.id).map(cf => ({
          points: [...cf.snapshots.map(sn => pointOf(sn.entries, sn.createdAt)), pointOf(cf.entries, cf.updatedAt)],
        })),
      ),
    })),
  ]

  // Lignes = organisations ayant des données dans leur sous-arbre, ordre arbre (path).
  const depthOf = (p: string) => p.split('/').filter(Boolean).length
  const minDepth = orgs.length ? Math.min(...orgs.map(o => depthOf(o.path))) : 0
  const rows: HeatmapRow[] = orgs
    .filter(o => Object.keys(rollup[o.id] ?? {}).length > 0)
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(o => ({
      orgId: o.id,
      nom: o.nom,
      depth: depthOf(o.path) - minDepth,
      cells: Object.fromEntries(Object.entries(rollup[o.id] ?? {}).map(([ref, c]) => [ref, { taux: c.taux, orgCount: c.orgCount, evalues: c.evalues, total: c.total }])),
    }))

  // Arbitrage 1.0.6 : téléchargement de la SoA par organisation, même règle que l'API (`motifRefusSoa`).
  const soaRefus = new Map(await Promise.all(rows.map(async r => [r.orgId, motifRefusSoa(role, await getOrgConfig(r.orgId))] as const)))

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EnTetePage titre={t.conformiteGlobal.title} sousTitre={<p className="max-w-3xl">{t.conformiteGlobal.subtitle}</p>}
          actions={(peutGerer || nis2) && <>
            {nis2 && <a href="/conformite/nis2" className={nis2 === 'preparer' ? 'btn-secondary text-sm' : 'inline-flex min-h-11 items-center text-sm text-gray-600 hover:underline dark:text-gray-300'}>{nis2 === 'preparer' ? t.nis2Prep.ui.lien : t.nis2Prep.ui.revoirStatut}</a>}
            {peutGerer && <a href="/conformite/socle" className="btn-primary text-sm">{t.conformiteGlobal.editSocle}</a>}
          </>} />

        {rows.length > 0 && (
          <div className="card mb-6 p-4 sm:p-6">
            <h2 className="mb-5 text-xl font-semibold text-gray-900">{t.conformiteGlobal.donutTitle}</h2>
            <ConformiteGauges
              conforme={g.conforme} pertinents={gPert}
              couvDerog={g.couvDerog} couvAccept={g.couvAccept} couvPlan={g.couvPlan} partiel={g.partielNet}
              labels={{
                actuelle: t.conformiteGlobal.gaugeActuelle, actuelleHint: t.conformiteGlobal.gaugeActuelleHint,
                avecDerog: t.conformiteGlobal.gaugeDerog, avecDerogHint: t.conformiteGlobal.gaugeDerogHint,
                cible: t.conformiteGlobal.gaugeCible, cibleHint: t.conformiteGlobal.gaugeCibleHint,
                legendConforme: t.conformiteGlobal.legendConforme, legendDeroge: t.conformiteGlobal.legendDeroge,
                legendAccept: t.conformiteGlobal.legendAccept, legendPlan: t.conformiteGlobal.legendPlan,
                legendPartiel: t.conformiteGlobal.legendPartiel2, legendReste: t.conformiteGlobal.legendReste,
              }}
            />
            <ConformiteTrendTabs series={trendSeries} locale={locale} title={t.conformiteGlobal.trendTitle}
              granLabels={{ month: t.dashboard.conformiteGranMonth, quarter: t.dashboard.conformiteGranQuarter, semester: t.dashboard.conformiteGranSemester, hint: t.dashboard.conformiteGranHint }} />

          </div>
        )}

        <div className="card p-4 sm:p-6">
          <ConformiteHeatmap
            rows={rows}
            refs={refs}
            orgCol={t.conformiteGlobal.orgCol}
            emptyLabel={t.conformiteGlobal.emptyNew}
            emptyHref={peutGerer ? '/conformite/socle' : undefined}
            emptyCta={t.conformiteGlobal.editSocle}
            viewHrefFor={peutGerer ? (_orgId, refId) => `/conformite/socle?ref=${encodeURIComponent(refId)}` : undefined}
            cellTitleFor={(c) => t.conformiteGlobal.cellTip.replace('{evalues}', String(c.evalues)).replace('{total}', String(c.total))}
            hrefFor={(orgId, refId) => `/api/organizations/${orgId}/conformite/soa?referentiel=${encodeURIComponent(refId)}`}
            pdfHrefFor={(orgId, refId) => `/api/organizations/${orgId}/conformite/soa?referentiel=${encodeURIComponent(refId)}&format=pdf`}
            pptxHrefFor={(orgId, refId) => `/api/organizations/${orgId}/conformite/soa?referentiel=${encodeURIComponent(refId)}&format=pptx`}
            soaRefusFor={(orgId) => soaRefus.get(orgId) ? t.apiErrors.SOA_LECTURE_SEULE : null}
            soaRefusLabel="SoA"
            exportAria={t.conformiteGlobal.soaSeuleLienAria}
          />
          {rows.length > 0 && (
            <p className="mt-4 text-sm text-gray-600">{t.conformiteGlobal.legend}</p>
          )}
        </div>
      </main>
    </div>
  )
}
