import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { getOrgConfig } from '@/lib/org-config.server'
import { cleanArrangementInput, validateArrangementInput } from '@/lib/registre-tic'
import { peutGererRegistreTic } from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import { abaissementCriticiteTic, contratTicCritique } from '@/lib/double-validation'
import { creerDemande } from '@/lib/double-validation.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { resolveTierIdInput } from '@/lib/tier-registry.server'

export const dynamic = 'force-dynamic'

const access = { org: 'active', allow: peutGererRegistreTic, rateLimit: { bucket: 'registre-tic' } } as const

/** Module réglementaire actif et arrangement de l'organisation active (404 sinon). */
async function checkArrangement(orgId: string, id: string): Promise<NextResponse | null> {
  const cfg = await getOrgConfig(orgId)
  if (!cfg.reglementaireActive) return NextResponse.json({ error: 'module_inactif' }, { status: 403 })
  const row = await prisma.arrangementTic.findFirst({ where: { id, organizationId: orgId }, select: { id: true } })
  if (!row) return NextResponse.json({ error: 'introuvable' }, { status: 404 })
  return null
}

// PATCH /api/reglementaire/registre-tic/[id] — met à jour un arrangement (remplacement).
export const PATCH = withAccess(access, async (req, { user, role, orgId, params: { id } }) => {
  const refus = await checkArrangement(orgId, id)
  if (refus) return refus

  const body = await req.json().catch(() => ({}))
  const erreur = validateArrangementInput(body)
  if (erreur) return NextResponse.json({ error: erreur }, { status: 400 })
  const data = cleanArrangementInput(body)
  const tierInput = await resolveTierIdInput(body, orgId)
  if (!tierInput.ok) return NextResponse.json({ error: 'tier_invalide' }, { status: 400 })

  // Remplacement des champs de l'accord, SAUF ceux que la demande ne fournit pas : le questionnaire de qualification
  // et la stratégie de sortie ne sont jamais effacés par un formulaire qui ne les envoie pas (le formulaire principal
  // n'envoie pas le questionnaire ; l'enregistrement du questionnaire n'envoyait pas la stratégie de sortie).
  const { questionnaire, strategieSortie, prestataireAlternatif, strategieSortieTesteeLe, ...champs } = data
  const fourni = (k: string) => typeof body === 'object' && body !== null && k in body
  // Double validation (option d'organisation) : rendre NON_CRITIQUE un contrat critique ou important rendrait sa
  // suppression directe ensuite (contournement). L'abaissement devient donc lui-même une demande (type
  // ABAISSEMENT_CRITICITE_TIC, approuvée par un second gestionnaire du registre TIC) ; les autres champs s'appliquent,
  // la criticité reste inchangée jusqu'à l'approbation (même parcours que l'acceptation d'un risque du registre).
  let demandeValidation: { id: string; existante: boolean } | null = null
  const actuel = await prisma.arrangementTic.findFirst({ where: { id, organizationId: orgId }, select: { criticite: true, reference: true, prestataireNom: true } })
  // Criticité absente du corps : conservée (le nettoyage la mettrait à NON_CRITIQUE par défaut — abaissement implicite).
  if (actuel && !fourni('criticite')) champs.criticite = actuel.criticite as typeof champs.criticite
  if (actuel && abaissementCriticiteTic(actuel.criticite, champs.criticite) && (await getOrgConfig(orgId)).doubleValidationActive) {
    const { demande, existante } = await creerDemande({ organizationId: orgId, type: 'ABAISSEMENT_CRITICITE_TIC', cibleId: id, libelle: `${champs.reference || actuel.reference} — ${champs.prestataireNom || actuel.prestataireNom}`, payload: { criticiteAvant: actuel.criticite, criticite: champs.criticite }, demandeurId: user.id, demandeurRole: role, ip: getClientIp(req) })
    demandeValidation = { id: demande.id, existante }
    champs.criticite = actuel.criticite as typeof champs.criticite
  }
  const updated = await prisma.arrangementTic.update({
    where: { id },
    data: {
      ...champs, ...(tierInput.provided ? { tierId: tierInput.tierId } : {}),
      ...(fourni('questionnaire') ? { questionnaire: (questionnaire ?? []) as unknown as Prisma.InputJsonValue } : {}),
      ...(fourni('strategieSortie') ? { strategieSortie } : {}),
      ...(fourni('prestataireAlternatif') ? { prestataireAlternatif } : {}),
      ...(fourni('strategieSortieTesteeLe') ? { strategieSortieTesteeLe: strategieSortieTesteeLe ? new Date(strategieSortieTesteeLe) : null } : {}),
    },
  })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req),
    details: { scope: 'registre-tic', action: 'update', id },
  })
  return demandeValidation
    ? NextResponse.json({ ...updated, doubleValidation: true, demandeId: demandeValidation.id, existante: demandeValidation.existante }, { status: 202 })
    : NextResponse.json(updated)
})

// DELETE /api/reglementaire/registre-tic/[id] — supprime un arrangement.
export const DELETE = withAccess(access, async (req, { user, role, orgId, params: { id } }) => {
  const refus = await checkArrangement(orgId, id)
  if (refus) return refus

  // Double validation (option d'organisation) : supprimer un contrat critique ou important (fonction critique ou
  // importante, DORA) devient une demande qu'un second gestionnaire du registre TIC approuve (lib/double-validation).
  const contrat = await prisma.arrangementTic.findUnique({ where: { id }, select: { criticite: true, reference: true, prestataireNom: true } })
  if (contrat && contratTicCritique(contrat.criticite) && (await getOrgConfig(orgId)).doubleValidationActive) {
    const { demande, existante } = await creerDemande({ organizationId: orgId, type: 'SUPPRESSION_CONTRAT_TIC', cibleId: id, libelle: `${contrat.reference} — ${contrat.prestataireNom}`, payload: { criticite: contrat.criticite }, demandeurId: user.id, demandeurRole: role, ip: getClientIp(req) })
    return NextResponse.json({ doubleValidation: true, demandeId: demande.id, existante }, { status: 202 })
  }

  await prisma.arrangementTic.delete({ where: { id } })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req),
    details: { scope: 'registre-tic', action: 'delete', id },
  })
  return NextResponse.json({ ok: true })
})
