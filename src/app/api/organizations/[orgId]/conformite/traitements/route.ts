/**
 * Traitements RÉELS des écarts de conformité (plan d'action / dérogation /
 * acceptation de risque), au niveau du socle d'organisation.
 *  GET  ?referentiel=X&entite=Y — liste les traitements du suivi.
 *  POST { referentiel, entite, type, intitule, refs[], … } — crée un traitement.
 * Écriture réservée aux rôles de gouvernance (ADMIN / RSSI / Risk Manager).
 * Recette 2026-12-16, C-5 : une DÉROGATION crée une vraie demande de dérogation (workflow configuré, registre,
 * échéance obligatoire sous le plafond) ; une ACCEPTATION couverte par le quatre yeux crée une demande de double
 * validation. Ni l'une ni l'autre n'est active avant approbation.
 */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { canReadOrgResource, peutGererConformite, peutLireDonneesConformite } from '@/lib/permissions'
import { requireSession } from '@/lib/route-guard.server'
import { withAccess } from '@/lib/with-access.server'
import { controlerEcheanceDerogation, isTraitementType, traitementsConformiteIndisponibles, sanitizeRefs, statutCreationTraitement, statutEffectifTraitement } from '@/lib/conformite-traitement'
import { auditLog, getClientIp } from '@/lib/logger'
import { getOrgConfig } from '@/lib/org-config.server'
import { quatreYeuxCouvre } from '@/lib/quatre-yeux-config'
import { statutInitial, validateDerogationInput, type DerogationWorkflow } from '@/lib/derogation'
import { creerDemande, journaliserDemande } from '@/lib/double-validation.server'

export const dynamic = 'force-dynamic'
type Params = { params: Promise<{ orgId: string }> }

const cleanEntite = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 80) : '')

// GET /api/organizations/[orgId]/conformite/traitements — liste les traitements d'écarts de conformité de l'org.
export async function GET(req: NextRequest, { params }: Params) {
  const { orgId } = await params
  const g = await requireSession()
  if (g.error) return g.error
  const scope = await getAnalyseScope(g.user.id, g.user.role)
  if (!canReadOrgResource(orgId, scope.scope)) {
    return NextResponse.json({ error: 'Organisation hors périmètre' }, { status: 403 })
  }
  // Rejeu 16 : ni Lecteur ni Métier (rôle EFFECTIF dans l'organisation visée).
  if (!peutLireDonneesConformite(await roleSurRessource(g.user.id, g.user.role, orgId))) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }
  const sp = new URL(req.url).searchParams
  const referentiel = (sp.get('referentiel') ?? '').trim()
  const entite = cleanEntite(sp.get('entite'))
  const rows = await prisma.conformiteTraitement.findMany({
    where: { organizationId: orgId, ...(referentiel ? { referentiel } : {}), entite },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, type: true, intitule: true, description: true, refs: true, statut: true,
      responsable: true, echeance: true, niveauRisqueMaintenu: true, niveauRisque: true,
      referentiel: true, derogationId: true, createdAt: true,
      derogation: { select: { statut: true, dateFin: true } },
    },
  })
  // Statut affiché d'une dérogation liée = état de la dérogation (en attente, active, expirée, rejetée, close) ;
  // traitement antérieur sans lien : statut stocké (compatibilité).
  const now = new Date()
  const traitements = rows.map(({ derogation, ...r }) => ({
    ...r, statut: statutEffectifTraitement({ ...r, derogation }, now), derogationStatut: derogation?.statut ?? null,
  }))
  return NextResponse.json({ traitements })
}

// POST /api/organizations/[orgId]/conformite/traitements — crée un traitement d'écart (plan d'action / dérogation / acceptation) sur un contrôle.
// Gestion de la conformité : gouvernance, dont CONFORMITE et DPO (lib/permissions).
export const POST = withAccess({ org: { param: 'orgId' }, allow: peutGererConformite, rateLimit: { bucket: 'conf-traitements' } }, async (req, { user, role, orgId }) => {
  const cfg = await getOrgConfig(orgId)
  // Rejeu C-5 : niveau ANALYSE (ou conformité désactivée) → pas de suivi d'organisation, donc pas de traitement d'écart.
  const indispo = traitementsConformiteIndisponibles(cfg)
  if (indispo) return NextResponse.json({ error: indispo }, { status: 409 })
  const body = await req.json().catch(() => ({}))
  const referentiel = typeof body?.referentiel === 'string' ? body.referentiel.trim() : ''
  const entite = cleanEntite(body?.entite)
  const type = body?.type
  const intitule = typeof body?.intitule === 'string' ? body.intitule.trim().slice(0, 200) : ''
  if (!referentiel || referentiel === 'CUSTOM' || !isTraitementType(type) || !intitule) {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 })
  }
  const refs = sanitizeRefs(body?.refs)
  const echeanceBrute = typeof body?.echeance === 'string' && body.echeance ? new Date(body.echeance) : null
  const echeance = echeanceBrute && !isNaN(echeanceBrute.getTime()) ? echeanceBrute : null
  const description = typeof body?.description === 'string' ? body.description.trim().slice(0, 4000) || null : null
  const now = new Date()

  // ── Dérogation : vraie demande de dérogation (workflow configuré), jamais active d'office ──
  let derogationData: Record<string, unknown> | null = null
  if (type === 'DEROGATION') {
    if (!cfg.derogationsActive) return NextResponse.json({ error: 'derogations_inactives' }, { status: 403 })
    // Une dérogation porte sur UNE exigence (marquage « dérogé » du socle, registre).
    if (refs.length !== 1) return NextResponse.json({ error: 'derogation_une_exigence' }, { status: 400 })
    const mesures = typeof body?.mesuresCompensatoires === 'string' ? body.mesuresCompensatoires.trim().slice(0, 5000) : ''
    const invalide = validateDerogationInput({ portee: 'CONTROLE', referentiel, ref: refs[0], intitule, motif: description, mesuresCompensatoires: mesures })
    if (invalide) return NextResponse.json({ error: invalide }, { status: 400 })
    const errEcheance = controlerEcheanceDerogation(echeance, now, cfg.derogationDureeMaxJours)
    if (errEcheance) return NextResponse.json({ error: errEcheance }, { status: 400 })
    const statut = statutInitial(cfg.derogationWorkflow as DerogationWorkflow)
    derogationData = {
      organizationId: orgId, analyseId: null, portee: 'CONTROLE', referentiel, ref: refs[0],
      intitule, motif: description, mesuresCompensatoires: mesures, demandeurId: user.id, statut,
      // Échéance proposée au valideur ; retenue à l'activation (dateFinActivation). AUTONOME : active d'emblée.
      dateFin: echeance, ...(statut === 'ACTIVE' ? { dateDebut: now, valideePar: user.id, valideeLe: now } : {}),
    }
  }
  // ── Acceptation : quatre yeux de l'organisation (ACTIF, ou LIMITE avec l'action cochée) ──
  const quatreYeuxAcceptation = type === 'ACCEPTATION_RISQUE' && quatreYeuxCouvre(cfg, 'ACCEPTATION_ECART_CONFORMITE')

  // Transaction seulement quand plusieurs écritures doivent réussir ensemble (dérogation ou demande de validation).
  const atomique = derogationData != null || quatreYeuxAcceptation
  const executer = <T,>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> => (atomique ? prisma.$transaction(fn) : fn(prisma))
  const res = await executer(async tx => {
    const derogation = derogationData ? await tx.derogation.create({ data: derogationData as Prisma.DerogationUncheckedCreateInput }) : null
    const statut = statutCreationTraitement(type, { quatreYeuxAcceptation, statutDerogation: derogation?.statut ?? null })
    const traitement = await tx.conformiteTraitement.create({
      data: {
        organizationId: orgId, referentiel, entite, type, intitule, description,
        responsable: typeof body?.responsable === 'string' ? body.responsable.trim().slice(0, 120) || null : null,
        echeance, statut,
        niveauRisqueMaintenu: type === 'ACCEPTATION_RISQUE' ? Boolean(body?.niveauRisqueMaintenu) : false,
        niveauRisque: type === 'ACCEPTATION_RISQUE' && typeof body?.niveauRisque === 'string' ? body.niveauRisque.trim().slice(0, 60) || null : null,
        refs: refs as unknown as Prisma.InputJsonValue,
        derogationId: derogation?.id ?? null,
        createdById: user.id,
      },
      select: { id: true, type: true, intitule: true, refs: true, statut: true, derogationId: true },
    })
    const demande = quatreYeuxAcceptation
      ? (await creerDemande({ organizationId: orgId, type: 'ACCEPTATION_ECART_CONFORMITE', cibleId: traitement.id, libelle: intitule, payload: { referentiel, refs }, demandeurId: user.id, demandeurRole: role }, tx)).demande
      : null
    return { traitement, derogation, demande }
  })
  const ip = getClientIp(req)
  await auditLog('CONFORMITE_UPDATED', { userId: user.id, userRole: role, organizationId: orgId, ip, targetType: 'conformite_traitement', targetId: res.traitement.id, details: { action: 'traitement-create', type, referentiel, entite, refs: refs.length, statut: res.traitement.statut } })
  if (res.derogation) {
    await auditLog(res.derogation.statut === 'ACTIVE' ? 'DEROGATION_VALIDATED' : 'DEROGATION_REQUESTED', { userId: user.id, userRole: role, organizationId: orgId, ip, targetId: res.derogation.id, targetType: 'derogation', details: { portee: 'CONTROLE', intitule, standalone: true, workflow: cfg.derogationWorkflow, traitementId: res.traitement.id } })
  }
  if (res.demande) await journaliserDemande({ organizationId: orgId, type: 'ACCEPTATION_ECART_CONFORMITE', cibleId: res.traitement.id, libelle: intitule, demandeurId: user.id, demandeurRole: role, ip }, res.demande)
  return NextResponse.json({ traitement: res.traitement, derogationId: res.derogation?.id ?? null, demandeValidationId: res.demande?.id ?? null }, { status: 201 })
})
