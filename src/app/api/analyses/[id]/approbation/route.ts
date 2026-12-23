import { prisma } from '@/lib/prisma'
import { lockAnalyse } from '@/lib/row-lock.server'
import { getOrgConfig, optionsStructure } from '@/lib/org-config.server'
import { NextResponse } from 'next/server'
import { canSubmitAnalyse, canApproveAnalyse } from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { applyApprobation, sanitizeApprobations } from '@/lib/projet360'
import type { Prisma } from '@prisma/client'
import { analyseExigeValidationGlobale, objetQualitePour } from '@/lib/double-validation'
import { creerDemande, journaliserDemande } from '@/lib/double-validation.server'
import { quatreYeuxCouvre } from '@/lib/quatre-yeux-config'
import { exigeQuatreYeux } from '@/lib/qualite-donnee'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { approbationBloqueeParValidationGlobale } from '@/lib/options-golden'
import { chargerDroitsApprobation } from '@/lib/droits-approbation.server'
import { peutApprouverAnalyse, peutSoumettreDepuis, transitionStatutPatch } from '@/lib/analyse-statut-transition'

// POST /api/analyses/[id]/approbation
// body: { action: 'SOUMETTRE' | 'APPROUVER' | 'REJETER' | 'VALIDER' | 'ANNULER', commentaire?: string }
// Accès à l'analyse (404) et rôle EFFECTIF dans son organisation (#130) : `withAccess` (sans `write` :
// la soumission/approbation relève de ses propres permissions, évaluées ci-dessous, et n'est pas soumise au gel).
export const POST = withAccess({ org: { analyse: 'id' }, rateLimit: { bucket: 'approbation' } }, async (req, { user, role: effRole, analyse }) => {
  const id = analyse.id
  const userId = user.id
  const userRole = user.role
  // Nom de l'analyse pour le journal et date de soumission (D14f), non portés par le contexte d'accès.
  const lue = await prisma.analyse.findFirst({ where: { id }, select: { nom: true, soumisLe: true, approuveLe: true, approbateurId: true } })
  const nom = lue?.nom

  const { action, commentaire } = await req.json() as {
    action: 'SOUMETTRE' | 'APPROUVER' | 'REJETER' | 'VALIDER' | 'ANNULER'
    commentaire?: string
  }

  const ownership = { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs }
  // RBAC sur le rôle EFFECTIF d'org (pas l'instance) — #130 (résolu par withAccess).
  const sessionUser = { id: userId, role: effRole }
  // Petite structure : cumul RSSI + gestionnaire des risques + analyste (quatre-yeux relâché, journalisé).
  const structure = await optionsStructure(analyse.organizationId)

  // Auto-validation (organisation MONO-UTILISATEUR) : le propriétaire valide
  // directement son analyse (EN_COURS/REJETE → APPROUVE) car il n'existe aucun
  // second compte pour approuver. Journalisée `autoValidation`. La séparation des
  // tâches (#120) reprend dès qu'un 2e membre, ou un valideur hérité d'une organisation parente (B2), existe.
  if (action === 'VALIDER') {
    const droits = await chargerDroitsApprobation(sessionUser, { ...ownership, organizationId: analyse.organizationId }, structure)
    if (!droits.autoValider) {
      return NextResponse.json({ error: 'Auto-validation réservée aux organisations mono-utilisateur' }, { status: 403 })
    }
    if (!peutSoumettreDepuis(analyse.statut, lue?.approuveLe)) {
      return NextResponse.json({ error: `Impossible de valider depuis le statut "${analyse.statut}"` }, { status: 400 })
    }
    const updated = await prisma.analyse.update({
      where: { id },
      data: { statut: 'APPROUVE', approbateurId: userId, approuveLe: new Date(), commentaireApprobation: commentaire ?? null },
    })
    await auditLog('ANALYSE_APPROVED', { userId, userRole, targetId: id, targetType: 'analyse', ip: getClientIp(req), details: { nom, commentaire, autoValidation: true, petiteStructure: structure.petiteStructure } })
    return NextResponse.json(updated)
  }

  if (action === 'SOUMETTRE') {
    if (!canSubmitAnalyse(sessionUser, ownership, structure)) {
      return NextResponse.json({ error: 'Seul le propriétaire analyste peut soumettre l\'analyse' }, { status: 403 })
    }
    // EN_COURS, REJETE, ou TERMINE jamais approuvée (ancienne fin d'atelier « Sauvegarder & Terminer », KO-2).
    if (!peutSoumettreDepuis(analyse.statut, lue?.approuveLe)) {
      return NextResponse.json({ error: `Impossible de soumettre depuis le statut "${analyse.statut}"` }, { status: 400 })
    }

    // Donnée golden (D11) : besoin d'une validation globale des risques par le RM / RSSI, calculé AVANT l'écriture ; en
    // plus du circuit d'approbation (qu'elle ne bloque pas). Option systématique = contre la sous-déclaration.
    const cfg = await getOrgConfig(analyse.organizationId)
    const couvreAnalyse = quatreYeuxCouvre(cfg, 'ANALYSE')
    const risques = await prisma.risque.findMany({ where: { analyseId: id }, select: { gravite: true, vraisemblance: true, reporteRegulateur: true } })
    const scale = risques.length && couvreAnalyse ? await getEffectiveScaleConfig(analyse.organizationId) : null
    const risquesRequis = couvreAnalyse ? risques.map(r => exigeQuatreYeux(objetQualitePour('RISQUE', r), { doubleValidationActive: true, scale })) : []
    const demanderValidation = analyseExigeValidationGlobale({
      systematique: cfg.validationAnalyseSystematique, couvreAnalyse, risquesRequis, nbRisques: risques.length, petiteStructure: structure.petiteStructure,
    })
    const entree = { organizationId: analyse.organizationId, type: 'VALIDATION_4_YEUX' as const, cibleId: id, libelle: nom ?? id, payload: { cibleType: 'ANALYSE', etape: 1 }, demandeurId: userId, demandeurRole: effRole, ip: getClientIp(req) }

    // Soumission et demande écrites ensemble ; journal après la transaction.
    const { updated, demande } = await prisma.$transaction(async tx => {
      const updated = await tx.analyse.update({
        where: { id },
        data: { statut: 'SOUMIS', soumisLe: new Date(), commentaireApprobation: null, approbateurId: null, approuveLe: null, approbations: [] },
      })
      const demande = demanderValidation ? await creerDemande(entree, tx) : null
      return { updated, demande }
    })
    await auditLog('ANALYSE_SUBMITTED', { userId, userRole, targetId: id, targetType: 'analyse', ip: getClientIp(req), details: { nom } })
    if (demande && !demande.existante) await journaliserDemande(entree, demande.demande)
    return NextResponse.json(updated)
  }

  if (action === 'APPROUVER') {
    // A7 : règle unique `peutApprouverAnalyse` (aussi lue par le PATCH {statut} et l'interface) — `canApproveAnalyse`,
    // puis four-eyes de l'org (activé par défaut) : l'auteur ne peut pas approuver sa propre analyse, même ADMIN.
    if (!peutApprouverAnalyse(sessionUser, ownership, structure)) {
      return NextResponse.json({
        error: canApproveAnalyse(sessionUser, ownership, structure)
          ? 'Séparation des tâches : vous ne pouvez pas approuver votre propre analyse. Un second valideur est requis.'
          : 'Seul un Risk Manager ou un RSSI disposant de ce droit peut approuver l\'analyse',
      }, { status: 403 })
    }
    if (analyse.statut !== 'SOUMIS') {
      return NextResponse.json({ error: 'L\'analyse doit être soumise pour être approuvée' }, { status: 400 })
    }

    // D14f (option de l'ADMIN, désactivée par défaut) : approbation bloquée tant que la validation globale RM / RSSI n'est
    // pas faite. Une demande EN_ATTENTE bloque quelle que soit sa date (une resoumission reprend la demande existante) ;
    // sinon, la dernière demande créée ou tranchée depuis la soumission doit être APPROUVEE (aucune = rien à attendre).
    const optionsGolden = (await getOrgConfig(analyse.organizationId))?.optionsGolden
    if (optionsGolden?.approbationApresValidationGlobale) {
      const cible = { organizationId: analyse.organizationId, type: 'VALIDATION_4_YEUX', cibleId: id }
      const enAttente = await prisma.demandeValidation.findFirst({ where: { ...cible, statut: 'EN_ATTENTE' }, select: { statut: true } })
      const depuis = lue?.soumisLe ?? null
      const derniere = enAttente ?? (depuis
        ? await prisma.demandeValidation.findFirst({
          where: { ...cible, OR: [{ createdAt: { gte: depuis } }, { decideLe: { gte: depuis } }] },
          orderBy: { createdAt: 'desc' }, select: { statut: true },
        })
        : null)
      if (approbationBloqueeParValidationGlobale(optionsGolden, derniere?.statut ?? null)) {
        return NextResponse.json({ error: 'validation_globale_requise' }, { status: 409 })
      }
    }

    // Analyse projet 360 : double approbation RSSI ET Risk Manager (personnes
    // distinctes). Le premier avis est enregistré, l'analyse reste soumise.
    if (analyse.methode === 'PROJET_360') {
      // Avis lus et écrits SOUS VERROU (audit 2026-10-01, T9) : deux approbateurs
      // simultanés (RSSI + Risk Manager) lisaient la même liste vide et le second
      // effaçait l'avis du premier, alors que le journal enregistrait les deux.
      const outcome = await prisma.$transaction(async tx => {
        await lockAnalyse(tx, id)
        const fresh = await tx.analyse.findUniqueOrThrow({ where: { id }, select: { statut: true, approbations: true } })
        if (fresh.statut !== 'SOUMIS') return { ok: false as const, error: 'L\'analyse doit être soumise pour être approuvée', status: 400 }
        const r = applyApprobation(sanitizeApprobations(fresh.approbations), { userId, role: effRole, commentaire }, new Date(), structure)
        if (!r.ok) return { ok: false as const, error: r.error, status: 409 }
        const approbations = r.approbations as unknown as Prisma.InputJsonValue
        const updated = await tx.analyse.update({
          where: { id },
          data: r.complete
            ? { statut: 'APPROUVE', approbateurId: userId, approuveLe: new Date(), commentaireApprobation: commentaire ?? null, approbations }
            : { approbations },
        })
        return { ok: true as const, r, updated }
      })
      if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status })
      const { r, updated } = outcome
      await auditLog('ANALYSE_APPROVED', { userId, userRole, targetId: id, targetType: 'analyse', ip: getClientIp(req), details: { nom, commentaire, role: effRole, complete: r.complete, approbations: r.approbations.map(a => a.role), cumul: r.approbations.some(a => a.cumul), selfApproval: analyse.userId === userId } })
      return NextResponse.json(updated)
    }

    const updated = await prisma.analyse.update({
      where: { id },
      data: {
        statut: 'APPROUVE',
        approbateurId: userId,
        approuveLe: new Date(),
        commentaireApprobation: commentaire ?? null,
      },
    })
    // Séparation des tâches (#120) : les RISK_MANAGER/RSSI propriétaires sont bloqués
    // par canApproveAnalyse ; seul un ADMIN-propriétaire peut atteindre ce point en
    // auto-approuvant → on le rend visible en audit (`selfApproval`).
    await auditLog('ANALYSE_APPROVED', { userId, userRole, targetId: id, targetType: 'analyse', ip: getClientIp(req), details: { nom, commentaire, selfApproval: analyse.userId === userId, petiteStructure: structure.petiteStructure } })
    return NextResponse.json(updated)
  }

  if (action === 'REJETER') {
    if (!canApproveAnalyse(sessionUser, ownership, structure)) {
      return NextResponse.json({ error: 'Seul un Risk Manager ou un RSSI disposant de ce droit peut rejeter l\'analyse' }, { status: 403 })
    }
    if (analyse.statut !== 'SOUMIS') {
      return NextResponse.json({ error: 'L\'analyse doit être soumise pour être rejetée' }, { status: 400 })
    }
    if (!commentaire?.trim()) {
      return NextResponse.json({ error: 'Un commentaire est requis pour le rejet' }, { status: 400 })
    }

    const updated = await prisma.analyse.update({
      where: { id },
      data: {
        statut: 'REJETE',
        approbateurId: userId,
        approuveLe: new Date(),
        commentaireApprobation: commentaire,
        approbations: [],
      },
    })
    await auditLog('ANALYSE_REJECTED', { userId, userRole, targetId: id, targetType: 'analyse', ip: getClientIp(req), details: { nom, commentaire } })
    return NextResponse.json(updated)
  }

  // Annulation d'une approbation (recette 2026-12-16, KO-4) : réservée à qui peut approuver (rôle effectif),
  // depuis APPROUVE (ou TERMINE / ARCHIVE approuvée) ; l'analyse repart EN_COURS ; journalisée comme l'approbation.
  // B2 (recette 2026-12-23) : ouverte aussi à l'auteur quand aucun autre valideur n'existe (journalisé `sansAutreValideur`).
  if (action === 'ANNULER') {
    const droits = await chargerDroitsApprobation(sessionUser, { ...ownership, organizationId: analyse.organizationId }, structure)
    if (!droits.revenir) {
      return NextResponse.json({ error: 'annulation_approbation_reservee' }, { status: 403 })
    }
    const decision = transitionStatutPatch(analyse.statut, 'EN_COURS', { peutApprouver: true, approuvee: lue?.approuveLe != null })
    if (!decision.ok || decision.audit !== 'ANALYSE_APPROVAL_REVOKED') {
      return NextResponse.json({ error: 'aucune_approbation_a_annuler' }, { status: 400 })
    }
    const updated = await prisma.analyse.update({
      where: { id },
      data: { statut: 'EN_COURS', approbateurId: null, approuveLe: null, commentaireApprobation: null, approbations: [] },
    })
    await auditLog('ANALYSE_APPROVAL_REVOKED', { userId, userRole, organizationId: analyse.organizationId, targetId: id, targetType: 'analyse', ip: getClientIp(req), details: { nom, de: analyse.statut, vers: 'EN_COURS', role: effRole, approbateurPrecedent: lue?.approbateurId ?? null, commentaire: commentaire ?? null, ...(droits.revenirSansAutreValideur ? { sansAutreValideur: true } : {}) } })
    return NextResponse.json(updated)
  }

  return NextResponse.json({ error: 'Action inconnue' }, { status: 400 })
})
