import { cadrageInitial } from '@/lib/cadrage-initial'
import { populateProjet360 } from '@/lib/projet360.server'
import { resolveProjetSource } from '@/lib/projet360'
import { getServerLocale, getServerT } from '@/lib/i18n'
import { NextResponse } from 'next/server'
import { withAccess } from '@/lib/with-access.server'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { cleanTags, tagsUniques } from '@/lib/analyse-tags'
import { Prisma } from '@prisma/client'
import { lirePagination, paginer } from '@/lib/pagination'
import { TRIS_ANALYSES, compterTermineesSansApprobation, filtrerAnalyses, statutDepuisParam, trierAnalyses } from '@/lib/analyses-liste'
import { analyseWhereClause } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { MAX_SOUS_SECTEURS, resolveSousSecteursUpdate } from '@/lib/sous-secteurs'
import { normalizePatterns, PATTERNS_MAX_MAX, validateInitialAnalysisContext } from '@/lib/patterns-archi'
import { MENTIONS_PROTECTION, normalizeMentionProtection } from '@/lib/mention-protection'
import { resolveMethodes, isRiskMethod } from '@/lib/methodes'
import { getActiveMethodes } from '@/lib/interfaces-config.server'
import { checkAnalyseCreation } from '@/lib/analyse-create-guard.server'
import { withRiskSummary } from '@/lib/analyses-summary.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { sanitizeQualification } from '@/lib/qualification'

const createSchema = z.object({
  nom:          z.string().min(1).max(200),
  description:  z.string().max(1000).optional(),
  organisation: z.string().max(200).optional(),
  secteur:      z.string().max(100).optional(),
  sousSecteur:  z.string().max(60).optional(), // id stable de sous-secteur (issue #25) — ancien champ unique
  sousSecteurs: z.array(z.string().max(60)).max(MAX_SOUS_SECTEURS * 2).optional(), // plusieurs sous-secteurs (premier = principal)
  patternsArchi: z.array(z.string().max(60)).max(PATTERNS_MAX_MAX).optional(), // patterns d'architecture de SI (vision technique)
  tags:         z.array(z.string()).optional(), // tags / programme (regroupement)
  dateEcheance: z.string().optional(),
  socleId:      z.string().cuid().optional(), // analyse socle dont hériter
  isSocle:      z.boolean().optional(),       // marquer cette analyse comme socle
  projetSourceId: z.string().cuid().optional(), // projet 360 dont est issue l'analyse
  mentionProtection: z.enum(MENTIONS_PROTECTION).optional(), // mention de protection (label §3.2)
  methode:      z.string().max(20).optional(), // méthode d'analyse (validée contre l'ensemble effectif)
  qualification: z.record(z.string(), z.union([z.boolean(), z.string()])).optional(),
  demarcheFlash: z.boolean().optional(), // démarche Flash (Club EBIOS) mémorisée sur l'analyse (recette n° 16)
  objectifsEtude: z.string().max(2000).optional(), // objectifs de l'étude saisis dès la création (projet 360)
})

// GET /api/analyses — liste des analyses de l'utilisateur
// Fonctionne sans organisation active (périmètre multi-organisation) : `org: 'none'`.
// Sans `page` : réponse complète historique (exports, e2e, autres consommateurs).
// `?vue=options` : menus de sélection d'analyse (identifiant, nom, statut, organisation).
// `?page=N&taille=&tri=&ordre=&q=&filter=&tag=` : liste paginée de l'écran « Analyses » (lot V1).
const SELECT_LISTE = {
  id: true, nom: true, description: true, organisation: true,
  secteur: true, statut: true, approuveLe: true, atelierCourant: true, tags: true,
  isSocle: true, socleId: true,
  socle: { select: { id: true, nom: true } },
  createdAt: true, updatedAt: true,
  _count: { select: { sourcesRisque: true, scenariosStrategiques: true, risques: true, mesures: true } },
} satisfies Prisma.AnalyseSelect

export const GET = withAccess({ org: 'none' }, async (req, { user }) => {
  const userId = user.id
  const userRole = user.role
  const __org = await getAnalyseScope(userId, userRole)
  // Isolation et visibilité par rôle : MÊME clause pour toutes les vues (complète, options, paginée).
  const where = analyseWhereClause(userId, __org.role, __org.scope)
  const sp = req.nextUrl.searchParams

  if (sp.get('vue') === 'options') {
    const analyses = await prisma.analyse.findMany({ where, orderBy: { updatedAt: 'desc' }, select: { id: true, nom: true, statut: true, organisation: true } })
    return NextResponse.json({ analyses })
  }

  const pg = lirePagination(sp, { tris: TRIS_ANALYSES, triDefaut: 'defaut', ordreDefaut: 'asc' })
  if (pg) {
    // Requête LÉGÈRE sur tout le périmètre (filtres, tri, compteurs), risque max agrégé en base.
    const [legers, maxParAnalyse] = await Promise.all([
      prisma.analyse.findMany({
        where, orderBy: { updatedAt: 'desc' },
        select: { id: true, nom: true, organisation: true, statut: true, approuveLe: true, tags: true, atelierCourant: true, updatedAt: true, _count: { select: { risques: true } } },
      }),
      prisma.risque.groupBy({ by: ['analyseId'], where: { analyse: where }, _max: { niveauRisque: true } }),
    ])
    const maxRisk = new Map(maxParAnalyse.map(r => [r.analyseId, r._max.niveauRisque ?? 0]))
    const tous = legers.map(a => ({ ...a, tags: Array.isArray(a.tags) ? (a.tags as string[]) : [], riskSummary: { maxRisk: maxRisk.get(a.id) ?? 0 } }))
    const synthese = { total: tous.length, tags: tagsUniques(tous), termineesSansApprobation: compterTermineesSansApprobation(tous) }
    const filtres = filtrerAnalyses(tous, { q: pg.q, statut: statutDepuisParam(sp.get('filter')), tag: sp.get('tag') ?? '' })
    const page = paginer(trierAnalyses(filtres, pg.tri, pg.ordre), pg)
    // Détail (compteurs, socle, indicateurs de risque) des seules lignes de la page, ordre préservé.
    const ordre = new Map(page.items.map((a, i) => [a.id, i]))
    const detail = page.items.length
      ? await prisma.analyse.findMany({ where: { AND: [where, { id: { in: page.items.map(a => a.id) } }] }, select: SELECT_LISTE })
      : []
    detail.sort((a, b) => (ordre.get(a.id) ?? 0) - (ordre.get(b.id) ?? 0))
    return NextResponse.json({ analyses: await withRiskSummary(detail), pagination: page.pagination, synthese })
  }

  const analyses = await prisma.analyse.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
    select: SELECT_LISTE,
  })

  // Indicateurs de risque calculés en base (T13) au lieu de renvoyer tous les risques et mesures.
  return NextResponse.json({ analyses: await withRiskSummary(analyses) })
})

// POST /api/analyses — créer une analyse
// Rôle effectif et organisation active contrôlés par checkAnalyseCreation (messages 403 propres) : `org: 'none'`.
export const POST = withAccess({ org: 'none', rateLimit: { bucket: 'analyses' } }, async (req, { user }) => {
  const userId = user.id
  const userRole = user.role
  // Rôle EFFECTIF dans l'organisation active, organisation active, plafond démo :
  // contrôle partagé avec l'import (lib/analyse-create-guard.server.ts).
  const check = await checkAnalyseCreation(userId, userRole)
  if (!check.ok) {
    const messages = { ROLE: 'Votre rôle ne permet pas de créer des analyses', NO_ORG: 'Aucune organisation active', DEMO_CAP: 'DEMO_ANALYSIS_CAP' } as const
    return NextResponse.json({ error: messages[check.reason] }, { status: 403 })
  }
  const __org = check.scope
  const orgId = check.organizationId

  try {
    const body = await req.json()
    const data = createSchema.parse(body)

    // Méthode d'analyse : validée contre l'ensemble EFFECTIF (phase 1 : EBIOS RM
    // seul câblé). Une méthode non proposable retombe sur le défaut — jamais de
    // méthode arbitraire persistée.
    const { available, default: defMethode } = resolveMethodes({ instanceEnabled: await getActiveMethodes() })
    // La qualification peut être saisie dès le choix de méthode. Elle est toujours
    // filtrée avec la configuration effective de l'organisation active.
    const orgConfig = await getOrgConfig(orgId)
    // Projet 360 : piloté par le module d'organisation (onglet Projets), pas par
    // l'activation d'instance des méthodes.
    const methode = data.methode === 'PROJET_360' && orgConfig.projets360Active && orgId
      ? 'PROJET_360'
      : isRiskMethod(data.methode) && available.includes(data.methode) ? data.methode : defMethode
    const qualification = sanitizeQualification(data.qualification, orgConfig.qualificationQuestionnaire)

    // Analyse issue d'un projet 360 : lien ignoré si le module est inactif, 404 si le
    // projet n'est pas accessible (même garde d'accès que la lecture d'une analyse).
    let projetSourceId: string | null = null
    if (data.projetSourceId && methode !== 'PROJET_360') {
      const projet = orgConfig.projets360Active
        ? await prisma.analyse.findFirst({
            where: { AND: [analyseWhereClause(userId, __org.role, __org.scope)], id: data.projetSourceId },
            select: { id: true, methode: true, organizationId: true },
          })
        : null
      const r = resolveProjetSource({ projet, orgId: orgId, projets360Active: orgConfig.projets360Active })
      if (r.status === 'INTROUVABLE') return NextResponse.json({ error: 'Projet introuvable ou accès refusé' }, { status: 404 })
      if (r.status === 'OK') projetSourceId = r.projetId
    }

    // Si un socleId est fourni, vérifier qu'il existe et que l'utilisateur y a accès
    let socleData: { cadrage?: any; sourcesRisque?: any[] } = {}
    if (data.socleId) {
      const socle = await prisma.analyse.findFirst({
        where: {
          id: data.socleId,
          isSocle: true,
          OR: [
            { userId },
            { accesUtilisateurs: { some: { userId } } },
          ],
        },
        include: {
          cadrage: true,
          sourcesRisque: true,
        },
      })
      if (!socle) {
        return NextResponse.json({ error: 'Analyse socle introuvable ou accès refusé' }, { status: 404 })
      }
      socleData = socle
    }

    // Patterns d'architecture : codes connus, sans doublon, plafond de l'organisation (400 au-delà).
    let patternsArchi: string[]
    try { patternsArchi = normalizePatterns(data.patternsArchi, { max: orgConfig.patternsArchiMax, strict: true }) }
    catch { return NextResponse.json({ error: 'patterns_too_many' }, { status: 400 }) }
    // Démarche Flash (analyse express) : secteur et patterns se renseignent ensuite ; sinon ils sont exigés.
    // Jamais pour un socle ni un projet 360 : les analyses dérivées héritent de leur contexte.
    const flashSansContexte = data.demarcheFlash === true && !data.isSocle && methode !== 'PROJET_360'
    const initialContextError = flashSansContexte ? null : validateInitialAnalysisContext({ secteur: data.secteur, patterns: patternsArchi })
    if (initialContextError) return NextResponse.json({ error: initialContextError }, { status: 400 })

    const analyse = await prisma.analyse.create({
      data: {
        userId,
        organizationId: orgId,
        nom: data.nom,
        description: data.description,
        organisation: data.organisation,
        secteur: data.secteur,
        // Sous-secteurs conservés seulement s'ils sont cohérents avec le secteur (famille + interconnexions).
        ...resolveSousSecteursUpdate({ secteur: data.secteur, input: { sousSecteurs: data.sousSecteurs, sousSecteur: data.sousSecteur } }),
        patternsArchi,
        tags: cleanTags(data.tags),
        dateEcheance: data.dateEcheance ? new Date(data.dateEcheance) : undefined,
        isSocle: data.isSocle ?? false,
        demarcheFlash: data.demarcheFlash === true,
        socleId: data.socleId ?? null,
        projetSourceId,
        mentionProtection: normalizeMentionProtection(data.mentionProtection),
        methode,
        qualification,
        // Cadrage : copier du socle ou créer vide
        // Cadrage : hérité du socle, ou initialisé (projet 360 : périmètre + objectifs saisis à la création).
        // NB : événements redoutés et socle de sécurité ne sont jamais hérités (propres à chaque analyse).
        cadrage: { create: cadrageInitial({ methode, description: data.description, objectifsEtude: data.objectifsEtude, patterns: patternsArchi, petiteStructure: orgConfig.petiteStructure }, socleData.cadrage) as never },
      },
    })

    // Copier les sources de risque du socle si présentes
    if (socleData.sourcesRisque?.length) {
      await prisma.sourceRisque.createMany({
        data: socleData.sourcesRisque.map((sr: any) => {
          const { id: _id, analyseId: _aid, createdAt: _ca, updatedAt: _ua, ...rest } = sr
          return { ...rest, analyseId: analyse.id }
        }),
      })
    }

    // Projet 360 : questionnaire pré-rempli d'après les données existantes et risques
    // proposés créés sans doublon (lib/projet360.server).
    let population: { answers: number; risks: number } | null = null
    if (methode === 'PROJET_360' && orgId) {
      population = await populateProjet360(analyse.id, orgId, await getServerT(), await getServerLocale())
    }

    await auditLog('ANALYSE_CREATED', {
      userId, userRole,
      targetId: analyse.id, targetType: 'analyse',
      ip: getClientIp(req),
      details: { nom: analyse.nom, socleId: data.socleId ?? null, ...(projetSourceId ? { projetSourceId } : {}), ...(population ? { methode, population } : {}) },
    })
    return NextResponse.json({ analyse }, { status: 201 })
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Données invalides', details: err.issues }, { status: 400 })
    }
    console.error(err)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
})
