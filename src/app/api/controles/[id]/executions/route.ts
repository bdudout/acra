import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { withAccess } from '@/lib/with-access.server'
import { validateExecutionInput, cleanExecutionInput, libelleActionAnomalie, cleanChecklistResultats, deduireResultatChecklist, controleVisible } from '@/lib/controle'
import { accesResultats } from '@/lib/acces-resultats.server'
import { sanitizePreuves } from '@/lib/preuves'
import { createRiskLinkedPlanAction } from '@/lib/plan-action.server'
import { champsPorteur } from '@/lib/plan-action-porteur.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { peutExecuterControle } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

/**
 * POST /api/controles/[id]/executions — ENREGISTRER une exécution de contrôle.
 *
 * L'exécution relève de la 1ʳᵉ ligne : peutExecuterControle (ni LECTEUR, qui consulte, ni AUDITEUR — 3ᵉ ligne —,
 * ni DIRECTION_METIER ; recette 2026-12-16), et seulement sur un contrôle visible dans sa liste (`controleVisible`). En cas d'ANOMALIE et si le
 * contrôle est rattaché à un risque du registre, une action de traitement est
 * créée automatiquement — la boucle « anomalie → plan d'action » de la spec.
 * org: 'none' : le contrôle est cherché dans tout le périmètre visible (sans org active requise).
 */
export const POST = withAccess({ org: 'none', rateLimit: { bucket: 'controle-executions' } }, async (req, { user, params: { id } }) => {
  const userId = user.id
  const scope = await getAnalyseScope(userId, user.role)
  const orgIds = scope.scope.isSuperAdmin ? null : scope.scope.visibleOrgIds
  const controle = await prisma.controle.findFirst({
    where: { id, ...(orgIds ? { organizationId: { in: orgIds } } : {}) },
    select: { id: true, organizationId: true, intitule: true, actif: true, riskItemId: true, responsable: true },
  })
  if (!controle) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
  // Rôle EFFECTIF dans l'organisation DE LA RESSOURCE, jamais celui de l'org active (CWE-863).
  const userRole = await roleSurRessource(userId, user.role, controle.organizationId)
  if (!peutExecuterControle(userRole)) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  // Même règle de visibilité que la liste (GET /api/controles) : la 1re ligne n'exécute que les contrôles dont elle est
  // responsable ; hors de son périmètre, le contrôle n'existe pas pour elle (404). Recette 2026-12-16, rejeu droits obs. 1.
  if (!controleVisible(controle, await accesResultats(userId, userRole))) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })

  const cfg = await getOrgConfig(controle.organizationId)
  if (!cfg.controlePermanentActive) return NextResponse.json({ error: 'Module non activé' }, { status: 403 })
  // Un contrôle retiré du plan ne s'exécute plus.
  if (!controle.actif) return NextResponse.json({ error: 'controle_inactif' }, { status: 400 })

  const body = await req.json().catch(() => ({}))
  // Si le contrôle est coté via une checklist, le résultat global est DÉDUIT des
  // points (anomalie si un KO) et prime sur toute valeur envoyée par le client.
  const checklistResultats = cleanChecklistResultats(body.checklistResultats)
  const deduction = deduireResultatChecklist(checklistResultats)
  if (deduction) {
    body.resultat = deduction.resultat
    body.tailleTestee = deduction.tailleTestee
    body.anomaliesTrouvees = deduction.anomaliesTrouvees
    // Constat auto à partir des points KO si aucun constat global n'est fourni
    // (préserve la piste d'audit exigée pour une anomalie).
    if (deduction.resultat === 'ANOMALIE' && !(typeof body.constat === 'string' && body.constat.trim())) {
      body.constat = checklistResultats
        .filter(r => r.statut === 'KO')
        .map(r => (r.commentaire ? `${r.label} : ${r.commentaire}` : r.label))
        .join(' ; ')
    }
  }
  const erreur = validateExecutionInput(body)
  if (erreur) return NextResponse.json({ error: erreur }, { status: 400 })
  const data = cleanExecutionInput(body)
  const preuves = sanitizePreuves(body.preuves)

  // L'exécution et l'action générée doivent apparaître ensemble : une anomalie
  // sans son action de traitement laisserait un trou dans la piste d'audit.
  const responsable = data.resultat === 'ANOMALIE' ? await champsPorteur(controle.organizationId, controle.responsable) : {}
  const { execution, actionCreee } = await prisma.$transaction(async tx => {
    const execution = await tx.controleExecution.create({
      data: {
        ...data, controleId: id, organizationId: controle.organizationId,
        executantId: userId, preuves: preuves as unknown as object,
        checklistResultats: checklistResultats as unknown as object,
      },
    })
    // Nouvelle exécution ⇒ nouvelle période : l'alerte d'échéance peut repartir.
    await tx.controle.update({ where: { id }, data: { alerteeLe: null } })
    let actionCreee: string | null = null
    if (data.resultat === 'ANOMALIE' && controle.riskItemId && cfg.registreRisquesActive) {
      const action = await createRiskLinkedPlanAction(tx, {
        organizationId: controle.organizationId,
        riskItemId: controle.riskItemId,
        titre: libelleActionAnomalie(controle.intitule),
        description: data.constat,
        ...responsable,
        statut: 'A_FAIRE',
      })
      actionCreee = action.id
    }
    return { execution, actionCreee }
  })

  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId, userRole, organizationId: controle.organizationId, ip: getClientIp(req),
    details: { scope: 'controle', action: 'execute', controleId: id, resultat: data.resultat, actionCreee, preuves: preuves.length },
  })
  return NextResponse.json({ execution, actionCreee }, { status: 201 })
})
