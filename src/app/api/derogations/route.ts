import { prisma } from '@/lib/prisma'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { withAccess } from '@/lib/with-access.server'
import {
  validateDerogationInput, statutInitial, calcDateFin,
  type DerogationWorkflow,
} from '@/lib/derogation'
import { auditLog, getClientIp } from '@/lib/logger'
import { peutDemanderDerogation } from '@/lib/permissions'
import { NextResponse } from 'next/server'
import { lirePagination, paginer } from '@/lib/pagination'
import { TRIS_REGISTRE, compterParFiltre, filtrerRegistre, lireFiltreRegistre, trierRegistre } from '@/lib/derogations-registre'
import { chargerFileDerogations, chargerRegistreDerogations, perimetreDeScope } from '@/lib/derogations-registre.server'

// GET /api/derogations — nombre de dérogations en attente de l'ACTION de
// l'utilisateur courant (file d'attente du valideur) : avis RSSI, double regard,
// validation métier — dans son périmètre d'organisations. Alimente le badge de
// la navbar. Même sélection que le registre et « À traiter » (chargerFileDerogations).
// org: 'none' : périmètre multi-organisation (scope.scope), sans organisation active requise.
// `?page=N&taille=&tri=&ordre=&q=&filtre=` : registre paginé de l'écran /derogations (lot V1) —
// lignes visibles (analyses accessibles + dérogations autonomes des organisations visibles), compteurs
// des filtres sur tout le registre. Sans `page` : réponse historique `{ pending }` (badge de la navbar).
export const GET = withAccess({ org: 'none' }, async (req, { user }) => {
  const userId = user.id
  const scope = await getAnalyseScope(userId, user.role)
  // Rôle EFFECTIF dans l'organisation active (pas le rôle d'instance) → A01/CWE-863.
  const userRole = scope.role

  const sp = req.nextUrl.searchParams
  const pg = lirePagination(sp, { tris: TRIS_REGISTRE, triDefaut: 'defaut' })
  if (pg) {
    const now = new Date()
    const tous = await chargerRegistreDerogations(userId, userRole, scope.scope)
    const filtres = filtrerRegistre(tous, { filtre: lireFiltreRegistre(sp.get('filtre')), q: pg.q }, now)
    const page = paginer(trierRegistre(filtres, pg.tri, pg.ordre, now), pg)
    return NextResponse.json({ rows: page.items, pagination: page.pagination, synthese: { total: tous.length, compteurs: compterParFiltre(tous, now) } })
  }

  // File de décision UNIQUE (badge = registre = « À traiter ») : mêmes gardes que les transitions, rôle effectif dans
  // l'organisation de chaque dérogation, analyses EN_COURS comprises (recette 2026-12-16, C-1).
  const pending = (await chargerFileDerogations(userId, userRole, perimetreDeScope(scope.scope))).length

  return NextResponse.json({ pending })
})

// POST /api/derogations — créer une dérogation AUTONOME (niveau organisation, sans
// analyse). Toujours rattachée à une mesure de référentiel (portée CONTROLE) : un
// risque appartient forcément à une analyse (donc pas de dérogation-risque autonome).
export const POST = withAccess({ org: 'active', rateLimit: { bucket: 'derogations' } }, async (req, { user, role, orgId }) => {
  const userId = user.id
  // Rôle EFFECTIF dans l'organisation active (pas le rôle d'instance) → A01/CWE-863.
  const userRole = role

  // Rôles pouvant porter une dérogation : pas les lecteurs, ni la Direction métier
  // (qui valide), ni l'auditeur (3ᵉ ligne) — c'est un « porteur » qui la demande.
  if (!peutDemanderDerogation(userRole)) {
    return NextResponse.json({ error: 'Rôle non autorisé à demander une dérogation' }, { status: 403 })
  }

  const orgConfig = await getOrgConfig(orgId)
  if (!orgConfig.derogationsActive) {
    return NextResponse.json({ error: 'Les dérogations ne sont pas activées pour cette organisation' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const input = {
    portee: String(body.portee ?? 'CONTROLE'),
    referentiel: body.referentiel != null ? String(body.referentiel) : null,
    ref: body.ref != null ? String(body.ref) : null,
    risqueId: null, // une dérogation autonome ne porte jamais sur un risque
    intitule: body.intitule != null ? String(body.intitule).slice(0, 255) : null,
    motif: body.motif != null ? String(body.motif).slice(0, 5000) : null,
    mesuresCompensatoires: body.mesuresCompensatoires != null ? String(body.mesuresCompensatoires).slice(0, 5000) : null,
  }
  // Autonome ⇒ portée CONTROLE obligatoire (référentiel + contrôle).
  if (input.portee !== 'CONTROLE') return NextResponse.json({ error: 'portee_invalide' }, { status: 400 })
  const erreur = validateDerogationInput(input)
  if (erreur) return NextResponse.json({ error: erreur }, { status: 400 })

  // Niveau de workflow : AUTONOME (startup) → active immédiatement.
  const statut = statutInitial(orgConfig.derogationWorkflow as DerogationWorkflow)
  const now = new Date()
  // Durée demandée (date butoir) — bornée à [1, délai max configuré] ; défaut = durée par défaut.
  const dureeDemandee = Number(body.dureeJours)
  const dureeExplicite = Number.isFinite(dureeDemandee) && dureeDemandee > 0
  const duree = dureeExplicite
    ? Math.min(Math.round(dureeDemandee), orgConfig.derogationDureeMaxJours)
    : orgConfig.derogationDureeDefautJours
  const derogation = await prisma.derogation.create({
    data: {
      organizationId: orgId,
      analyseId: null,
      portee: 'CONTROLE',
      referentiel: input.referentiel,
      ref: input.ref,
      intitule: input.intitule!,
      motif: input.motif!,
      mesuresCompensatoires: input.mesuresCompensatoires!,
      demandeurId: userId,
      statut,
      // En revue : l'échéance DEMANDÉE est proposée au valideur et retenue à l'activation (dateFinActivation, C-5).
      ...(statut === 'ACTIVE' ? { dateDebut: now, dateFin: calcDateFin(now, duree) } : dureeExplicite ? { dateFin: calcDateFin(now, duree) } : {}),
    },
  })
  await auditLog(statut === 'ACTIVE' ? 'DEROGATION_VALIDATED' : 'DEROGATION_REQUESTED', {
    userId, userRole, targetId: derogation.id, targetType: 'derogation', ip: getClientIp(req),
    details: { organizationId: orgId, portee: 'CONTROLE', intitule: input.intitule, standalone: true, workflow: orgConfig.derogationWorkflow },
  })
  return NextResponse.json(derogation, { status: 201 })
})
