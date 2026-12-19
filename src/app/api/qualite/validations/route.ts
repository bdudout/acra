import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withAccess } from '@/lib/with-access.server'
import { getClientIp } from '@/lib/logger'
import { chargerCibleQualite, creerDemande } from '@/lib/double-validation.server'
import { resoudreCibleQualite } from '@/lib/qualite-cible.server'
import { controlerAnalyseDemandable, validerDemandeValidation } from '@/lib/qualite-demande'
import { peutDemanderValidationQualite } from '@/lib/permissions'
import { getOrgConfig } from '@/lib/org-config.server'
import { qualiteListe } from '@/lib/qualite-liste.server'

export const dynamic = 'force-dynamic'

const corps = z.object({ cibleType: z.string().max(40), cibleId: z.string().max(100) })

/**
 * POST /api/qualite/validations — demander la validation qualité (VALIDATION_4_YEUX, étape 1) d'une donnée golden.
 * Organisation = celle de la cible, chargée dans le périmètre de l'utilisateur (404 sinon) ; LECTEUR refusé (403) ;
 * risque d'analyse isolé refusé (400, validation au global) ; analyse non soumise (400 ANALYSE_NON_SOUMISE) ou sans
 * risque (400 analyse_sans_risque). Recette 2026-12-16 B-K7 : le serveur applique la même règle que l'écran — quatre
 * yeux ne couvrant pas l'objet (409 quatre_yeux_inactif), aucune personne habilitée hors demandeur et auteur (409
 * aucun_valideur), un seul valideur quand le quatre yeux en exige deux (409 second_valideur_absent).
 * Réponse { demandeId, existante }.
 */
export const POST = withAccess({ org: 'none', rateLimit: { bucket: 'double-validation' }, body: corps }, async (req, { user, body }) => {
  const v = validerDemandeValidation(body)
  if (!v.ok) return NextResponse.json({ error: v.erreur }, { status: 400 })
  const c = await resoudreCibleQualite(user.id, user.role, v.cibleType, v.cibleId)
  if (!c) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  if (!peutDemanderValidationQualite(c.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const cible = await chargerCibleQualite(v.cibleType, v.cibleId, c.orgId)
  if (!cible) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  // Analyse : soumise, approuvée ou terminée, et au moins un risque (sinon la validation au global n'aurait rien à valider).
  const refusAnalyse = cible.analyse ? controlerAnalyseDemandable(cible.analyse.statut, cible.analyse.nbRisques) : null
  if (refusAnalyse) return NextResponse.json({ error: refusAnalyse }, { status: 400 })
  const etat = (await qualiteListe({ orgId: c.orgId, cfg: await getOrgConfig(c.orgId), cibleType: v.cibleType, userId: user.id, items: [{ id: cible.id, auteurId: cible.auteurId }] })).get(cible.id)
  if (etat?.blocageDemande) return NextResponse.json({ error: etat.blocageDemande }, { status: 409 })
  const { demande, existante } = await creerDemande({
    organizationId: c.orgId, type: 'VALIDATION_4_YEUX', cibleId: cible.id, libelle: cible.libelle,
    payload: { cibleType: v.cibleType, etape: 1 }, demandeurId: user.id, demandeurRole: c.role, ip: getClientIp(req),
  })
  return NextResponse.json({ demandeId: demande.id, existante })
})
