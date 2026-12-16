import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { withAccess } from '@/lib/with-access.server'
import { type SessionUser } from '@/lib/route-guard.server'
import { validateRiskItemInput, cleanRiskItem, champFamillePatch } from '@/lib/risk-item'
import { auditLog, getClientIp } from '@/lib/logger'
import { entiteIdPourTexte } from '@/lib/entites.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { cleanAppetitConfig } from '@/lib/appetit'
import { clesFournies, decisionAcceptationRegistre, estConflitConcurrent, etatFinalRegistre, patchQualiteSurEdition } from '@/lib/double-validation'
import { annulerDemandesRegistreObsoletes, demanderAcceptationRegistre } from '@/lib/double-validation.server'
import { quatreYeuxCouvre } from '@/lib/quatre-yeux-config'
import { peutEcrireRegistreRisques } from '@/lib/permissions'

// `org: 'none'` : le risque est cherché dans tout le périmètre visible (SUPER_ADMIN non focalisé inclus).
const access = { org: 'none', rateLimit: { bucket: 'risk-items' } } as const

// Charge le risque dans le périmètre de l'utilisateur ; écriture réservée à peutEcrireRegistreRisques (ni LECTEUR,
// ni AUDITEUR — 3ᵉ ligne —, ni DIRECTION_METIER — recette 2026-12-16 B-K5).
async function loadInScope(user: SessionUser, id: string) {
  const userId = user.id
  const scope = await getAnalyseScope(userId, user.role)
  const orgIds = scope.scope.isSuperAdmin ? null : scope.scope.visibleOrgIds
  const r = await prisma.riskItem.findFirst({
    where: { id, ...(orgIds ? { organizationId: { in: orgIds } } : {}) },
    select: { id: true, organizationId: true },
  })
  if (!r) return { error: NextResponse.json({ error: 'Introuvable' }, { status: 404 }) }
  // Rôle EFFECTIF dans l'organisation DE LA RESSOURCE, jamais celui de l'org active (CWE-863).
  const userRole = await roleSurRessource(userId, user.role, r.organizationId)
  if (!peutEcrireRegistreRisques(userRole)) return { error: NextResponse.json({ error: 'forbidden' }, { status: 403 }) }
  return { error: null, userId, userRole, orgId: r.organizationId }
}

// PATCH /api/risk-items/[id] — mettre à jour un risque.
export const PATCH = withAccess(access, async (req, { user, params: { id } }) => {
  const ctx = await loadInScope(user, id)
  if (ctx.error) return ctx.error

  const body = await req.json().catch(() => ({}))
  const erreur = validateRiskItemInput(body)
  if (erreur) return NextResponse.json({ error: erreur }, { status: 400 })
  const data = cleanRiskItem(body)
  if (data.processusId) {
    const p = await prisma.processus.findFirst({ where: { id: data.processusId, organizationId: ctx.orgId }, select: { id: true } })
    if (!p) return NextResponse.json({ error: 'processus_invalide' }, { status: 400 })
  }
  // La provenance (traçabilité) ne se modifie pas via l'édition manuelle.
  const { familleRisqueTic: _famille, ...rest } = data
  // Famille de risque TIC : modifiée seulement si le corps la transmet (un client antérieur ne l'efface pas).
  const champFamille = champFamillePatch(body)
  if ('error' in champFamille) return NextResponse.json({ error: champFamille.error }, { status: 400 })
  const famille = champFamille.data
  // Double validation (option d'organisation), évaluée sur l'ÉTAT FINAL (base + corps) : rendre ACCEPTE un risque hors
  // appétit — par passage au statut ACCEPTE ou par re-cotation d'un risque déjà accepté — devient une demande ; les autres
  // modifications s'appliquent, le statut reste celui d'origine (EVALUE si déjà accepté) jusqu'à l'approbation.
  // Accepter sans cotation résiduelle est refusé (le risque ne serait jamais « hors appétit ») (lib/double-validation).
  // PATCH partiel : seuls les champs fournis par le corps comptent (cleanRiskItem remplit statut IDENTIFIE, description
  // null, provenance MANUEL… quand le formulaire ne les envoie pas : ils écrasaient l'existant).
  const fournis = clesFournies(rest, body)
  let demandeValidation: { id: string; existante: boolean } | null = null
  const cfg = await getOrgConfig(ctx.orgId)
  if (quatreYeuxCouvre(cfg, 'ACCEPTATION_RISQUE_REGISTRE')) {
    const actuel = await prisma.riskItem.findFirst({ where: { id, organizationId: ctx.orgId }, select: { statut: true, intitule: true, graviteResiduelle: true, vraisemblanceResiduelle: true, taxonomieCode: true } })
    if (actuel) {
      const final = etatFinalRegistre(actuel, { statut: fournis.statut, graviteResiduelle: fournis.graviteResiduelle, vraisemblanceResiduelle: fournis.vraisemblanceResiduelle, taxonomieCode: fournis.taxonomieCode })
      const decision = decisionAcceptationRegistre(actuel, final, true, cleanAppetitConfig(cfg.appetitRisque))
      if (decision.action === 'refuser') return NextResponse.json({ error: decision.error }, { status: 400 })
      // La demande porte l'instantané de la cotation demandée ; une demande en attente sur une autre cotation est annulée
      // (l'approbation vérifie aussi l'instantané : `cible_modifiee`).
      if (decision.action === 'demander') {
        const r = await demanderAcceptationRegistre({ organizationId: ctx.orgId, cibleId: id, libelle: fournis.intitule || actuel.intitule, etat: final, demandeurId: ctx.userId, demandeurRole: ctx.userRole, ip: getClientIp(req) })
          .catch((e: unknown) => { if (estConflitConcurrent(e)) return null; throw e })
        if (!r) return NextResponse.json({ error: 'conflit_concurrent' }, { status: 409 })
        demandeValidation = { id: r.demande.id, existante: r.existante }
        // Statut écrit même si le corps ne le fournit pas (re-cotation d'un risque déjà ACCEPTE → EVALUE).
        fournis.statut = decision.statut as typeof rest.statut
      } else {
        await annulerDemandesRegistreObsoletes(id, final, { userId: ctx.userId, userRole: ctx.userRole, ip: getClientIp(req) })
      }
    }
  }
  // Lien au référentiel recalculé à partir du texte « entité » (identique) ou retiré (consolidation des entités).
  const donnees = { ...fournis, ...famille, ...('entite' in fournis ? { entiteId: await entiteIdPourTexte(ctx.orgId, rest.entite) } : {}) }
  // Donnée golden (G2d) : un champ non neutre réellement modifié fait redescendre un risque validé en BROUILLON. Écriture
  // conditionnée au statut qualité lu (une validation concurrente → 409).
  const avant = await prisma.riskItem.findFirst({ where: { id, organizationId: ctx.orgId } })
  if (!avant) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
  const qualite = patchQualiteSurEdition(avant.statutQualite, avant, donnees)
  const n = await prisma.riskItem.updateMany({ where: { id, organizationId: ctx.orgId, statutQualite: avant.statutQualite }, data: { ...donnees, ...qualite } })
  if (n.count === 0) return NextResponse.json({ error: 'conflit_concurrent' }, { status: 409 })
  const updated = await prisma.riskItem.findUnique({ where: { id } })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', { userId: ctx.userId, userRole: ctx.userRole, ip: getClientIp(req), details: { scope: 'risk-item', action: 'update', id } })
  return demandeValidation
    ? NextResponse.json({ ...updated, doubleValidation: true, demandeId: demandeValidation.id, existante: demandeValidation.existante }, { status: 202 })
    : NextResponse.json(updated)
})

// DELETE /api/risk-items/[id] — supprimer un risque.
export const DELETE = withAccess(access, async (req, { user, params: { id } }) => {
  const ctx = await loadInScope(user, id)
  if (ctx.error) return ctx.error
  await prisma.riskItem.delete({ where: { id } })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', { userId: ctx.userId, userRole: ctx.userRole, ip: getClientIp(req), details: { scope: 'risk-item', action: 'delete', id } })
  return NextResponse.json({ ok: true })
})
