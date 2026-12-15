import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { authenticateApiRequest } from '@/lib/api-auth.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { prepareImport, type ImportItemError } from '@/lib/api-import'
import { validateRiskItemInput, cleanRiskItem } from '@/lib/risk-item'
import { validateControleInput, cleanControleInput } from '@/lib/controle'
import { auditLog, getClientIp } from '@/lib/logger'
import { cleanAppetitConfig } from '@/lib/appetit'
import { erreurImportRegistre, statutCreationRegistre } from '@/lib/double-validation'
import { demanderAcceptationRegistre } from '@/lib/double-validation.server'
import { quatreYeuxCouvre } from '@/lib/quatre-yeux-config'
import { emitWebhookEvents } from '@/lib/webhook.server'

export const dynamic = 'force-dynamic'

// POST /api/v1/import — import EN MASSE de risques et/ou contrôles (scope write).
// Body : { risks?: [...], controls?: [...] }. Chaque item est validé par la lib
// métier ; les invalides sont remontés par index (l'import continue). Porté à
// l'organisation de la clé.
export async function POST(req: NextRequest) {
  const auth = await authenticateApiRequest(req, 'write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const cfg = await getOrgConfig(auth.organizationId)
  const body = await req.json().catch(() => ({}))

  const created: Record<string, number> = {}
  const skipped: Record<string, number> = {}
  const errors: (ImportItemError & { resource: string })[] = []

  // ── Risques ────────────────────────────────────────────────────────────────
  if (Array.isArray(body.risks)) {
    if (!cfg.registreRisquesActive) {
      errors.push({ resource: 'risks', index: -1, error: 'module_inactif' })
    } else {
      // Double validation : un risque importé ACCEPTE sans cotation résiduelle est refusé (erreur par index) ; hors appétit,
      // il est enregistré EVALUE et l'acceptation devient une demande — refusée (`demandeur_requis`) si la clé n'a pas de
      // créateur : un demandeur anonyme n'exclut personne de l'approbation (auto-validation possible).
      const appetit = cleanAppetitConfig(cfg.appetitRisque)
      const dvRegistre = quatreYeuxCouvre(cfg, 'ACCEPTATION_RISQUE_REGISTRE')
      const valider = (i: Parameters<typeof validateRiskItemInput>[0]) =>
        validateRiskItemInput(i) ?? erreurImportRegistre(cleanRiskItem(i), dvRegistre, appetit, !!auth.actorUserId)
      const p = prepareImport(body.risks, valider, cleanRiskItem)
      if (p.valid.length) {
        const items = p.valid.map(v => statutCreationRegistre(v, dvRegistre, appetit))
        const crees = await prisma.riskItem.createManyAndReturn({ data: items.map(x => ({ ...x.item, organizationId: auth.organizationId, provenance: 'API' })), select: { id: true, intitule: true } })
        for (const [i, x] of items.entries()) {
          if (x.demander && auth.actorUserId) await demanderAcceptationRegistre({ organizationId: auth.organizationId, cibleId: crees[i].id, libelle: crees[i].intitule, etat: { graviteResiduelle: x.item.graviteResiduelle ?? null, vraisemblanceResiduelle: x.item.vraisemblanceResiduelle ?? null, taxonomieCode: x.item.taxonomieCode ?? null }, demandeurId: auth.actorUserId, demandeurRole: 'API', ip: getClientIp(req) })
        }
        await emitWebhookEvents(auth.organizationId, 'risk.created', p.valid.map(v => ({ intitule: (v as { intitule?: string }).intitule, source: 'import' })))
      }
      created.risks = p.valid.length
      skipped.risks = p.skipped
      p.errors.forEach(e => errors.push({ resource: 'risks', ...e }))
    }
  }

  // ── Contrôles ────────────────────────────────────────────────────────────────
  if (Array.isArray(body.controls)) {
    if (!cfg.controlePermanentActive) {
      errors.push({ resource: 'controls', index: -1, error: 'module_inactif' })
    } else {
      const p = prepareImport(body.controls, validateControleInput, cleanControleInput)
      if (p.valid.length) {
        await prisma.controle.createMany({ data: p.valid.map(v => ({ ...v, organizationId: auth.organizationId })) as never })
      }
      created.controls = p.valid.length
      skipped.controls = p.skipped
      p.errors.forEach(e => errors.push({ resource: 'controls', ...e }))
    }
  }

  const totalCreated = Object.values(created).reduce((s, n) => s + n, 0)
  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId: `apikey:${auth.keyId}`, userRole: 'API', organizationId: auth.organizationId, ip: getClientIp(req),
    details: { scope: 'api-import', created, skipped, errors: errors.length },
  })
  return NextResponse.json({ created, skipped, errors }, { status: totalCreated > 0 || errors.length === 0 ? 201 : 400 })
}
