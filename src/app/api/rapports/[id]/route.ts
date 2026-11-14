import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getOrgConfig } from '@/lib/org-config.server'
import { withAccess } from '@/lib/with-access.server'
import { peutLireRapports, peutEcrireRapports } from '@/lib/rapport-acces'
import { accesEditionRapport, accesModuleRapports, transitionRapport, peutRegenerer, RAPPORT_STATUTS, type RapportCode, type RapportStatut } from '@/lib/rapport-model'
import { genererContenuRapport } from '@/lib/rapports.server'
import { comparerKpis, EditionBloqueeQualite } from '@/lib/rapport-arretes'
import type { RapportContenu } from '@/lib/rapport-model'
import { diffuserRapport } from '@/lib/rapport-diffusion.server'
import { auditLog, getClientIp } from '@/lib/logger'

export const dynamic = 'force-dynamic'

// Organisation active obligatoire ; lecture réservée aux rôles `peutLireRapports` (rôle effectif).
const LECTURE = { org: 'active', allow: peutLireRapports } as const
const ECRITURE = { ...LECTURE, rateLimit: { bucket: 'rapports-edition' } } as const

async function charger(orgId: string, id: string) {
  // Module « Rapports GRC » coupé (ou interdit par l'instance) : seuls les arrêtés réglementaires de leur module restent
  // accessibles (D14d).
  const cfg = await getOrgConfig(orgId)
  const inactif = { error: NextResponse.json({ error: 'module_inactif' }, { status: 404 }), edition: null }
  if (!accesModuleRapports(cfg)) return inactif
  // 404 hors organisation active : aucune divulgation d'une édition d'une autre organisation.
  const edition = await prisma.rapportEdition.findFirst({ where: { id, organizationId: orgId } })
  if (!edition) return { error: NextResponse.json({ error: 'Introuvable' }, { status: 404 }), edition: null }
  if (!accesEditionRapport(cfg, edition.code)) return inactif
  return { error: null, edition }
}

// GET /api/rapports/[id] — édition complète (contenu figé), édition précédente du même rapport (même organisation,
// période antérieure, validée ou diffusée) et écarts des indicateurs N vs N-1.
export const GET = withAccess(LECTURE, async (_req, { role, orgId, params: { id } }) => {
  const { error, edition } = await charger(orgId, id)
  if (error) return error
  const prec = await prisma.rapportEdition.findFirst({
    where: { organizationId: orgId, code: edition.code, statut: { in: ['VALIDE', 'DIFFUSE'] }, periodeFin: { lt: edition.periodeDebut }, id: { not: edition.id } },
    orderBy: { periodeFin: 'desc' },
    select: { id: true, statut: true, periodeDebut: true, periodeFin: true, contenu: true },
  })
  const deltas = prec ? comparerKpis(edition.contenu as unknown as RapportContenu, prec.contenu as unknown as RapportContenu) : {}
  const precedente = prec ? { id: prec.id, statut: prec.statut, periodeDebut: prec.periodeDebut, periodeFin: prec.periodeFin } : null
  return NextResponse.json({ ...edition, canWrite: peutEcrireRapports(role), precedente, deltas })
})

// PATCH /api/rapports/[id] — { action: RELU | BROUILLON | VALIDE | DIFFUSE | REGENERER, destinataires? }.
export const PATCH = withAccess(ECRITURE, async (req, { user, role, orgId, params: { id } }) => {
  const { error, edition } = await charger(orgId, id)
  if (error) return error
  const c = { userId: user.id, role, orgId, edition }
  if (!peutEcrireRapports(c.role)) return NextResponse.json({ error: 'Rôle non autorisé' }, { status: 403 })
  const body = await req.json().catch(() => ({}))
  const action = String(body.action ?? '')
  const cfg = await getOrgConfig(c.orgId)
  const now = new Date()
  const statut = c.edition.statut as RapportStatut

  let data: Prisma.RapportEditionUpdateManyMutationInput
  let destinataires: string[] = []
  let envoyes = 0
  if (action === 'REGENERER') {
    if (!peutRegenerer(statut)) return NextResponse.json({ error: 'non_regenerable' }, { status: 400 })
    const periode = { debut: c.edition.periodeDebut.toISOString().slice(0, 10), fin: c.edition.periodeFin.toISOString().slice(0, 10) }
    let contenu
    try {
      contenu = await genererContenuRapport(c.edition.code as RapportCode, c.orgId, cfg, periode, c.edition.langue, now)
    } catch (e) {
      if (e instanceof EditionBloqueeQualite) return NextResponse.json({ error: e.code, bloquants: e.bloquants }, { status: 409 })
      throw e
    }
    data = { contenu: contenu as unknown as Prisma.InputJsonValue }
  } else if ((RAPPORT_STATUTS as readonly string[]).includes(action) && action !== c.edition.statut) {
    const vers = action as RapportStatut
    const t = transitionRapport(statut, vers, { acteur: c.userId, createur: c.edition.createdById, secondeLigneActive: cfg.secondeLigneActive })
    if (!t.ok) return NextResponse.json({ error: t.error }, { status: 400 })
    data = { statut: vers }
    if (vers === 'RELU') { data.releuPar = c.userId; data.releuLe = now }
    if (vers === 'VALIDE') { data.validePar = c.userId; data.valideLe = now; if (!c.edition.releuPar) { data.releuPar = c.userId; data.releuLe = now } }
    if (vers === 'DIFFUSE') {
      data.diffuseLe = now
      destinataires = Array.isArray(body.destinataires) ? body.destinataires.filter((x: unknown): x is string => typeof x === 'string') : []
    }
  } else return NextResponse.json({ error: 'action_invalide' }, { status: 400 })

  // La lecture de `charger` peut devenir obsolète entre deux requêtes. La
  // transition est atomique : un seul acteur gagne, avant tout envoi d'e-mail.
  const changed = await prisma.rapportEdition.updateMany({
    where: { id, organizationId: c.orgId, statut }, data,
  })
  if (changed.count !== 1) return NextResponse.json({ error: 'edition_modifiee' }, { status: 409 })
  if (action === 'DIFFUSE') {
    const d = await diffuserRapport(c.orgId, destinataires, { id, code: c.edition.code, langue: c.edition.langue, periode: `${c.edition.periodeDebut.toISOString().slice(0, 10)} → ${c.edition.periodeFin.toISOString().slice(0, 10)}` })
    await prisma.rapportEdition.update({ where: { id }, data: { destinataires: d.destinataires as unknown as Prisma.InputJsonValue } })
    envoyes = d.envoyes
  }
  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId: c.userId, userRole: c.role, organizationId: c.orgId, ip: getClientIp(req),
    details: { scope: 'rapport', action: `edition:${action}`, id, code: c.edition.code, ...(action === 'DIFFUSE' ? { emailsEnvoyes: envoyes } : {}), ...(cfg.secondeLigneActive === false && action === 'VALIDE' && c.userId === c.edition.createdById ? { autoValidation: true } : {}) },
  })
  return NextResponse.json({ id, statut: action === 'REGENERER' ? statut : action, ...(action === 'DIFFUSE' ? { envoyes } : {}) })
})

// DELETE /api/rapports/[id] — supprime un brouillon uniquement.
export const DELETE = withAccess(ECRITURE, async (req, { user, role, orgId, params: { id } }) => {
  const { error, edition } = await charger(orgId, id)
  if (error) return error
  const c = { userId: user.id, role, orgId, edition }
  if (!peutEcrireRapports(c.role)) return NextResponse.json({ error: 'Rôle non autorisé' }, { status: 403 })
  if (!peutRegenerer(c.edition.statut as RapportStatut)) return NextResponse.json({ error: 'non_supprimable' }, { status: 400 })
  const deleted = await prisma.rapportEdition.deleteMany({ where: { id, organizationId: c.orgId, statut: 'BROUILLON' } })
  if (deleted.count !== 1) return NextResponse.json({ error: 'edition_modifiee' }, { status: 409 })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId: c.userId, userRole: c.role, organizationId: c.orgId, ip: getClientIp(req),
    details: { scope: 'rapport', action: 'delete', id, code: c.edition.code },
  })
  return NextResponse.json({ ok: true })
})
