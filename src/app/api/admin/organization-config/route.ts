import { sanitizeSocleConfig } from '@/lib/projet360-socle'
import { normalizeSecteursMasques } from '@/lib/secteurs-masques'
import { NextResponse } from 'next/server'
import { sanitizeTaxonomie } from '@/lib/taxonomie'
import { cleanActionDelais } from '@/lib/risk-action'
import { sanitizeQualificationConfig } from '@/lib/qualification'
import { ecritureRefuseeParPolitique, sanitizeModulesPolicy } from '@/lib/module-policy'
import { prisma } from '@/lib/prisma'
import { LIMIT_SEARCH } from '@/lib/rate-limit'
import { withAccess } from '@/lib/with-access.server'
import { auditLog } from '@/lib/logger'
import {
  DEFAULT_TYPES_IMPACTS, DEFAULT_REFERENTIELS, DEFAULT_STRATEGIES,
  type TypeImpact, type ReferentielActif, type StrategieTraitement,
} from '@/lib/org-config-defaults'
import { resolveReferentielCode } from '@/lib/referentiel-catalogue'
import { sanitizeExemples, getCategoryDef, type ExempleCategoryKey } from '@/lib/exemples-ateliers'
import { sanitizeConformiteNiveau, sanitizeSnapshotMode, sanitizeSnapshotPeriode } from '@/lib/conformite-config'
import { sanitizeEchelles } from '@/lib/ecosystem-echelles'
import { isAdminRole } from '@/lib/permissions'
import { sanitizeMaturityScale } from '@/lib/maturity'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig, upsertOrgConfig, upsertOrgConfigSiInchange } from '@/lib/org-config.server'
import { normalizePatterns, PATTERNS_MAX_MAX } from '@/lib/patterns-archi'
import { sanitizePlanificationConfig } from '@/lib/planification'
import { champsQuatreYeuxDepuisCorps, avantApresQuatreYeux, CHAMPS_QUATRE_YEUX } from '@/lib/quatre-yeux-config'
import { optionsGoldenDepuisCorps, avantApresOptionsGolden, ecrireOptionsGolden, ligneOptionsGolden, OPTIONS_GOLDEN_DEFAUT, type OptionsGolden } from '@/lib/options-golden'

const DEFAULT_ENTITES = ['DSI', 'Métier', 'Risques', 'RH', 'Juridique']

// Organisation active (multi-organisation) : la config éditée/lue lui est rattachée.
// Sans organisation active : lecture des valeurs par défaut, écriture refusée (jamais la config de l'organisation
// « global », audit 2026-12-23, constat 3) — d'où `org: 'none'` + getAnalyseScope.

function slugify(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'impact'
}

// GET /api/admin/organization-config — accessible à tous les utilisateurs authentifiés
// Rate limiting : 60 req/min par utilisateur (partagé avec LIMIT_SEARCH)
export const GET = withAccess({ org: 'none', rateLimit: { bucket: 'org-config', limit: LIMIT_SEARCH.limit, windowMs: LIMIT_SEARCH.windowMs } }, async (_req, { user }) => {
  // Config EFFECTIVE de l'organisation active (héritage des ancêtres + défauts).
  const { activeOrgId } = await getAnalyseScope(user.id, user.role)
  const cfg = await getOrgConfig(activeOrgId)
  // Politique d'instance (lecture seule ici) : permet à l'UI de verrouiller les
  // toggles de module imposés/interdits au niveau instance. Best-effort.
  let modulesPolicy: Record<string, string> = {}
  try {
    const inst = await prisma.configuration.findUnique({ where: { id: 'global' }, select: { modulesPolicy: true } })
    modulesPolicy = sanitizeModulesPolicy(inst?.modulesPolicy) as Record<string, string>
  } catch { /* défaut vide */ }
  return NextResponse.json({
    modulesPolicy,
    entitesMesures: cfg.entitesMesures,
    typesImpacts: cfg.typesImpacts,
    referentielsActifs: cfg.referentielsActifs,
    strategiesTraitement: cfg.strategiesTraitement,
    exemplesAteliers: cfg.exemplesAteliers,
    qualificationActive: cfg.qualificationActive,
    qualificationObligatoire: cfg.qualificationObligatoire,
    qualificationQuestionnaire: cfg.qualificationQuestionnaire,
    conformiteActive: cfg.conformiteActive,
    conformiteNiveau: cfg.conformiteNiveau,
    conformiteSnapshotMode: cfg.conformiteSnapshotMode,
    conformiteSnapshotPeriode: cfg.conformiteSnapshotPeriode,
    conseilsAteliersActive: cfg.conseilsAteliersActive,
    acceptationRisquesActive: cfg.acceptationRisquesActive,
    gelApresAcceptationActive: cfg.gelApresAcceptationActive,
    interdireAutoApprobation: cfg.interdireAutoApprobation,
    doubleValidationActive: cfg.doubleValidationActive,
    // Contrôle quatre yeux (D10/D11) : valeurs effectives (politique d'instance `quatreYeux` appliquée, cf. modulesPolicy).
    quatreYeuxNiveau: cfg.quatreYeuxNiveau,
    quatreYeuxActions: cfg.quatreYeuxActions,
    validationAnalyseSystematique: cfg.validationAnalyseSystematique,
    // Options de la donnée golden (D14a–D14f), valeurs effectives (héritage appliqué).
    optionsGolden: cfg.optionsGolden,
    petiteStructure: cfg.petiteStructure,
    derogationsActive: cfg.derogationsActive,
    derogationDureeDefautJours: cfg.derogationDureeDefautJours,
    derogationAlerteJours: cfg.derogationAlerteJours,
    derogationDureeMaxJours: cfg.derogationDureeMaxJours,
    archivageMissionsAnnees: cfg.archivageMissionsAnnees,
    patternsArchiMax: cfg.patternsArchiMax,
    patternsArchiMasques: cfg.patternsArchiMasques,
    secteursMasques: cfg.secteursMasques,
    risquesProjetDefaut: cfg.risquesProjetDefaut,
    derogationWorkflow: cfg.derogationWorkflow,
    derogationDoubleRegard: cfg.derogationDoubleRegard,
    derogationSortCatalogue: cfg.derogationSortCatalogue,
    actionDelaisMois: cfg.actionDelaisMois,
    taxonomieRisques: cfg.taxonomieRisques,
    registreRisquesActive: cfg.registreRisquesActive,
    incidentsActive: cfg.incidentsActive,
    controlePermanentActive: cfg.controlePermanentActive,
    auditInterneActive: cfg.auditInterneActive,
    kriActive: cfg.kriActive,
    reglementaireActive: cfg.reglementaireActive,
    secondeLigneActive: cfg.secondeLigneActive,
    auditeurHorsDefinition: cfg.auditeurHorsDefinition,
    profilsOperationnelsActive: cfg.profilsOperationnelsActive,
    projets360Active: cfg.projets360Active,
    homologationsActive: cfg.homologationsActive,
    projetSuppressionValidation: cfg.projetSuppressionValidation,
    recertificationActive: cfg.recertificationActive,
    registreIaActive: cfg.registreIaActive,
    campagnesRcsaActive: cfg.campagnesRcsaActive,
    appetenceActive: cfg.appetenceActive,
    rapportsGrcActive: cfg.rapportsGrcActive,
    ropaSousTraitantActive: cfg.ropaSousTraitantActive,
    strategieActive: cfg.strategieActive,
    strategieCadreFige: cfg.strategieCadreFige,
    adminValideurRisquesActive: cfg.adminValideurRisquesActive,
    soaLectureSeuleActive: cfg.soaLectureSeuleActive,
    plansPrivesSecondeLigneActive: cfg.plansPrivesSecondeLigneActive,
    ajustementsAccordPorteurActive: cfg.ajustementsAccordPorteurActive,
    nis2Active: cfg.nis2Active,
    memeValideurDeuxNiveauxActive: cfg.memeValideurDeuxNiveauxActive,
    planificationConfig: sanitizePlanificationConfig(cfg.planificationConfig),
    mcpActive: cfg.mcpActive,
    echellesEcosysteme: echellesOut(cfg.echellesEcosysteme),
    // Personnalisation (éventuellement héritée) de l'échelle de maturité CMMI.
    echelleMaturite: sanitizeMaturityScale(cfg.echelleMaturite),
  })
})

/** Override d'échelles stocké, ou {} (le client résout avec les défauts lib). */
function echellesOut(v: unknown): Record<string, unknown> {
  return (v && typeof v === 'object' && !Array.isArray(v)) ? v as Record<string, unknown> : {}
}

// PUT /api/admin/organization-config — ADMIN uniquement
export const PUT = withAccess({ org: 'none', rateLimit: { bucket: 'org-config-write' } }, async (req, { user }) => {
  const userId = user.id
  // En démo, un inscrit a le rôle d'instance ANALYSTE mais ADMIN dans sa propre
  // organisation. Le droit d'écrire cette configuration est donc celui du
  // périmètre actif, jamais le seul rôle d'instance.
  const scope = await getAnalyseScope(userId, user.role)
  const userRole = scope.role
  if (!userRole || !isAdminRole(userRole)) {
    return NextResponse.json({ error: 'Réservé aux administrateurs' }, { status: 403 })
  }
  const orgId = scope.activeOrgId
  if (!orgId) return NextResponse.json({ error: 'organization_required' }, { status: 400 })

  const body = await req.json()

  // Politique d'instance (recette 2026-12-16) : un toggle imposé ou interdit par le SUPER_ADMIN (FORCE_ON / FORCE_OFF)
  // n'est pas modifiable par l'organisation — l'écran le verrouille, l'API refuse l'écriture contradictoire.
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    let politique: ReturnType<typeof sanitizeModulesPolicy> = {}
    try {
      const inst = await prisma.configuration.findUnique({ where: { id: 'global' }, select: { modulesPolicy: true } })
      politique = sanitizeModulesPolicy(inst?.modulesPolicy)
    } catch { /* politique illisible : aucune contrainte (comme la lecture GET) */ }
    const moduleImpose = ecritureRefuseeParPolitique(politique, body as Record<string, unknown>)
    if (moduleImpose) return NextResponse.json({ error: 'module_impose_instance', module: moduleImpose }, { status: 409 })
  }

  // Construit dynamiquement les champs fournis (mise à jour partielle)
  const data: Record<string, unknown> = {}

  if (Array.isArray(body.entitesMesures)) {
    data.entitesMesures = body.entitesMesures
      .map((e: unknown) => String(e).trim().slice(0, 50))
      .filter(Boolean)
      .slice(0, 30)
  }

  if (Array.isArray(body.typesImpacts)) {
    // [{id?, label, icon}] — label requis ; id auto-généré si absent ; max 30
    const seen = new Set<string>()
    data.typesImpacts = body.typesImpacts
      .map((t: any) => {
        const label = String(t?.label ?? '').trim().slice(0, 60)
        if (!label) return null
        let id = String(t?.id ?? '').trim() || slugify(label)
        while (seen.has(id)) id = `${id}-2`
        seen.add(id)
        return { id, label, icon: String(t?.icon ?? '🎯').slice(0, 4) }
      })
      .filter(Boolean)
      .slice(0, 30)
  }

  if (Array.isArray(body.referentielsActifs)) {
    data.referentielsActifs = body.referentielsActifs
      .map((r: any) => {
        const nom = String(r?.nom ?? '').trim().slice(0, 100)
        if (!nom) return null
        // `code` (unification référentiels) : conservé s'il est fourni, sinon résolu
        // depuis le nom (rétro-compat des sélections historiques keyées par nom).
        const codeRaw = typeof r?.code === 'string' ? r.code.trim().slice(0, 60) : ''
        const code = codeRaw || resolveReferentielCode({ nom }) || null
        return { nom, description: String(r?.description ?? '').trim().slice(0, 200), actif: r?.actif !== false, code }
      })
      .filter(Boolean)
      .slice(0, 50)
  }

  if (Array.isArray(body.strategiesTraitement)) {
    // value/color FIXES (depuis les défauts) ; seuls label/description/conseil sont éditables.
    const edits = new Map<string, any>(body.strategiesTraitement.map((s: any) => [String(s?.value), s]))
    data.strategiesTraitement = DEFAULT_STRATEGIES.map((def) => {
      const e = edits.get(def.value)
      return {
        value: def.value,
        color: def.color,
        label:       (String(e?.label ?? def.label).trim().slice(0, 60))        || def.label,
        description: (String(e?.description ?? def.description).trim().slice(0, 300)) || def.description,
        conseil:     (String(e?.conseil ?? def.conseil).trim().slice(0, 300))    || def.conseil,
      }
    })
  }

  if (body.exemplesAteliers && typeof body.exemplesAteliers === 'object' && !Array.isArray(body.exemplesAteliers)) {
    // Merge par catégorie : une catégorie vidée revient aux défauts (clé supprimée).
    const current = await prisma.organizationConfig.findUnique({ where: { id: orgId } })
    const stored = (current as any)?.exemplesAteliers
    const merged: Record<string, unknown> = (stored && typeof stored === 'object' && !Array.isArray(stored)) ? { ...stored } : {}
    for (const [cat, value] of Object.entries(body.exemplesAteliers)) {
      if (!getCategoryDef(cat as ExempleCategoryKey)) continue // ignore les catégories inconnues
      const clean = sanitizeExemples(cat as ExempleCategoryKey, Array.isArray(value) ? value : [])
      if (clean.length === 0) delete merged[cat]
      else merged[cat] = clean
    }
    data.exemplesAteliers = merged
  }

  if (typeof body.qualificationActive === 'boolean') data.qualificationActive = body.qualificationActive
  if (typeof body.qualificationObligatoire === 'boolean') data.qualificationObligatoire = body.qualificationObligatoire
  if ('qualificationQuestionnaire' in body) data.qualificationQuestionnaire = sanitizeQualificationConfig(body.qualificationQuestionnaire) as unknown as object
  if (typeof body.conformiteActive === 'boolean') data.conformiteActive = body.conformiteActive
  if (typeof body.conformiteNiveau === 'string') data.conformiteNiveau = sanitizeConformiteNiveau(body.conformiteNiveau)
  if (typeof body.conformiteSnapshotMode === 'string') data.conformiteSnapshotMode = sanitizeSnapshotMode(body.conformiteSnapshotMode)
  if (typeof body.conformiteSnapshotPeriode === 'string') data.conformiteSnapshotPeriode = sanitizeSnapshotPeriode(body.conformiteSnapshotPeriode)
  if (typeof body.conseilsAteliersActive === 'boolean') data.conseilsAteliersActive = body.conseilsAteliersActive
  if (typeof body.acceptationRisquesActive === 'boolean') data.acceptationRisquesActive = body.acceptationRisquesActive
  if (typeof body.gelApresAcceptationActive === 'boolean') data.gelApresAcceptationActive = body.gelApresAcceptationActive
  if (typeof body.interdireAutoApprobation === 'boolean') data.interdireAutoApprobation = body.interdireAutoApprobation
  // Contrôle quatre yeux : niveau, actions (mode LIMITE), validation systématique ; doubleValidationActive mappé (compat).
  Object.assign(data, champsQuatreYeuxDepuisCorps(body))

  // Options golden (D14a–D14f) : fusion partielle sur les valeurs EFFECTIVES, écrites dans le rapportsConfig PROPRE de
  // l'organisation active (sans migration ; gabarits et planifications conservés), avant / après au journal.
  let optionsGolden: { avant: OptionsGolden; apres: OptionsGolden } | null = null
  // Version lue de la ligne quand rapportsConfig est réécrit (lecture-modification-écriture → écriture conditionnée).
  let versionLue: Date | null | undefined
  if (body && typeof body === 'object' && 'optionsGolden' in body) {
    // Seules les options PROPRES sont écrites (déjà propres + envoyées) : les autres continuent d'hériter du groupe.
    const avant = (await getOrgConfig(orgId))?.optionsGolden ?? OPTIONS_GOLDEN_DEFAUT
    const propre = await prisma.organizationConfig.findUnique({ where: { id: orgId }, select: { rapportsConfig: true, updatedAt: true } })
    const propres = optionsGoldenDepuisCorps(body, ligneOptionsGolden(propre?.rapportsConfig))
    if (propres) {
      data.rapportsConfig = ecrireOptionsGolden(propre?.rapportsConfig, propres)
      versionLue = propre?.updatedAt ?? null
      optionsGolden = { avant, apres: { ...avant, ...propres } }
    }
  }
  if (typeof body.petiteStructure === 'boolean') data.petiteStructure = body.petiteStructure
  if (typeof body.derogationsActive === 'boolean') data.derogationsActive = body.derogationsActive
  // Durée par défaut (1 jour à 10 ans) et fenêtre d'alerte (1 à 365 jours), bornées.
  if (typeof body.derogationDureeDefautJours === 'number' && Number.isFinite(body.derogationDureeDefautJours)) {
    data.derogationDureeDefautJours = Math.max(1, Math.min(3650, Math.round(body.derogationDureeDefautJours)))
  }
  if (typeof body.derogationAlerteJours === 'number' && Number.isFinite(body.derogationAlerteJours)) {
    data.derogationAlerteJours = Math.max(1, Math.min(365, Math.round(body.derogationAlerteJours)))
  }
  if (typeof body.archivageMissionsAnnees === 'number' && Number.isFinite(body.archivageMissionsAnnees)) {
    data.archivageMissionsAnnees = Math.max(1, Math.min(30, Math.round(body.archivageMissionsAnnees)))
  }
  if (typeof body.patternsArchiMax === 'number' && Number.isFinite(body.patternsArchiMax)) {
    data.patternsArchiMax = Math.max(1, Math.min(PATTERNS_MAX_MAX, Math.floor(body.patternsArchiMax)))
  }
  if (Array.isArray(body.patternsArchiMasques)) data.patternsArchiMasques = normalizePatterns(body.patternsArchiMasques, { max: PATTERNS_MAX_MAX })
  if (Array.isArray(body.secteursMasques)) data.secteursMasques = normalizeSecteursMasques(body.secteursMasques)
  if (body.risquesProjetDefaut && typeof body.risquesProjetDefaut === 'object') data.risquesProjetDefaut = sanitizeSocleConfig(body.risquesProjetDefaut)
  if (typeof body.derogationDureeMaxJours === 'number' && Number.isFinite(body.derogationDureeMaxJours)) {
    data.derogationDureeMaxJours = Math.max(1, Math.min(3650, Math.round(body.derogationDureeMaxJours)))
  }
  if (body.actionDelaisMois && typeof body.actionDelaisMois === 'object' && !Array.isArray(body.actionDelaisMois)) {
    data.actionDelaisMois = cleanActionDelais(body.actionDelaisMois)
  }
  if (typeof body.derogationWorkflow === 'string' && ['AUTONOME', 'RSSI', 'RSSI_METIER'].includes(body.derogationWorkflow)) {
    data.derogationWorkflow = body.derogationWorkflow
  }
  if (typeof body.derogationDoubleRegard === 'boolean') data.derogationDoubleRegard = body.derogationDoubleRegard
  if (typeof body.derogationSortCatalogue === 'boolean') data.derogationSortCatalogue = body.derogationSortCatalogue
  if (typeof body.registreRisquesActive === 'boolean') data.registreRisquesActive = body.registreRisquesActive
  if (typeof body.incidentsActive === 'boolean') data.incidentsActive = body.incidentsActive
  if (typeof body.controlePermanentActive === 'boolean') data.controlePermanentActive = body.controlePermanentActive
  if (typeof body.auditInterneActive === 'boolean') data.auditInterneActive = body.auditInterneActive
  if (typeof body.kriActive === 'boolean') data.kriActive = body.kriActive
  if (typeof body.reglementaireActive === 'boolean') data.reglementaireActive = body.reglementaireActive
  if (typeof body.secondeLigneActive === 'boolean') data.secondeLigneActive = body.secondeLigneActive
  if (typeof body.auditeurHorsDefinition === 'boolean') data.auditeurHorsDefinition = body.auditeurHorsDefinition
  if (typeof body.profilsOperationnelsActive === 'boolean') data.profilsOperationnelsActive = body.profilsOperationnelsActive
  if (typeof body.projets360Active === 'boolean') data.projets360Active = body.projets360Active
  if (typeof body.homologationsActive === 'boolean') data.homologationsActive = body.homologationsActive
  if (typeof body.projetSuppressionValidation === 'boolean') data.projetSuppressionValidation = body.projetSuppressionValidation
  if (typeof body.recertificationActive === 'boolean') data.recertificationActive = body.recertificationActive
  if (typeof body.registreIaActive === 'boolean') data.registreIaActive = body.registreIaActive
  if (typeof body.campagnesRcsaActive === 'boolean') data.campagnesRcsaActive = body.campagnesRcsaActive
  if (typeof body.appetenceActive === 'boolean') data.appetenceActive = body.appetenceActive
  if (typeof body.rapportsGrcActive === 'boolean') data.rapportsGrcActive = body.rapportsGrcActive
  if (typeof body.ropaSousTraitantActive === 'boolean') data.ropaSousTraitantActive = body.ropaSousTraitantActive
  if (typeof body.strategieActive === 'boolean') data.strategieActive = body.strategieActive
  if (typeof body.strategieCadreFige === 'boolean') data.strategieCadreFige = body.strategieCadreFige
  if (typeof body.adminValideurRisquesActive === 'boolean') data.adminValideurRisquesActive = body.adminValideurRisquesActive
  if (typeof body.soaLectureSeuleActive === 'boolean') data.soaLectureSeuleActive = body.soaLectureSeuleActive
  if (typeof body.plansPrivesSecondeLigneActive === 'boolean') data.plansPrivesSecondeLigneActive = body.plansPrivesSecondeLigneActive
  if (typeof body.ajustementsAccordPorteurActive === 'boolean') data.ajustementsAccordPorteurActive = body.ajustementsAccordPorteurActive
  if (typeof body.nis2Active === 'boolean') data.nis2Active = body.nis2Active
  if (typeof body.memeValideurDeuxNiveauxActive === 'boolean') data.memeValideurDeuxNiveauxActive = body.memeValideurDeuxNiveauxActive
  if (typeof body.mcpActive === 'boolean') data.mcpActive = body.mcpActive
  // Taxonomie de risques : nettoyée avant stockage ([] ⇒ retour au défaut Bâle).
  // Programme d'audit et de contrôle : configuration assainie (rôles connus, bornes) avant stockage.
  if (body.planificationConfig && typeof body.planificationConfig === 'object') data.planificationConfig = sanitizePlanificationConfig(body.planificationConfig) as unknown as object
  if (Array.isArray(body.taxonomieRisques)) data.taxonomieRisques = sanitizeTaxonomie(body.taxonomieRisques)

  // Échelle de maturité CMMI : niveaux 0–5 fixes, libellés/définitions bornés ; [] ⇒ défaut.
  if (Array.isArray(body.echelleMaturite)) data.echelleMaturite = sanitizeMaturityScale(body.echelleMaturite)

  if (body.echellesEcosysteme && typeof body.echellesEcosysteme === 'object' && !Array.isArray(body.echellesEcosysteme)) {
    // Validation/normalisation pure (renumérotation, bornage, ≥2 niveaux) ; {} ⇒ repli défauts.
    data.echellesEcosysteme = sanitizeEchelles(body.echellesEcosysteme)
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: 'Aucune donnée à mettre à jour' }, { status: 400 })
  }

  // Quatre yeux : valeur AVANT l'écriture (ligne propre de l'organisation) pour tracer l'avant / après.
  const ecritQuatreYeux = CHAMPS_QUATRE_YEUX.some(k => k in data)
  const avantQuatreYeux = ecritQuatreYeux
    ? await prisma.organizationConfig.findUnique({ where: { id: orgId }, select: { quatreYeuxNiveau: true, quatreYeuxActions: true, validationAnalyseSystematique: true } })
    : null
  const config = versionLue === undefined ? await upsertOrgConfig(orgId, data) : await upsertOrgConfigSiInchange(orgId, data, versionLue)
  if (!config) return NextResponse.json({ error: 'conflit_concurrent' }, { status: 409 })

  const quatreYeux = ecritQuatreYeux ? avantApresQuatreYeux(avantQuatreYeux, data) : null
  const optionsGoldenJournal = optionsGolden ? avantApresOptionsGolden(optionsGolden.avant, optionsGolden.apres) : null
  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId, userRole, ...(scope.activeOrgId ? { organizationId: scope.activeOrgId } : {}),
    details: { fields: Object.keys(data), ...(quatreYeux ? { quatreYeux } : {}), ...(optionsGoldenJournal ? { optionsGolden: optionsGoldenJournal } : {}) },
  })

  return NextResponse.json({
    entitesMesures: (config.entitesMesures as string[]) ?? [],
    typesImpacts: (config.typesImpacts as unknown as TypeImpact[]) ?? [],
    referentielsActifs: (config.referentielsActifs as unknown as ReferentielActif[]) ?? [],
    strategiesTraitement: ((config as any).strategiesTraitement as unknown as StrategieTraitement[]) ?? DEFAULT_STRATEGIES,
    exemplesAteliers: (config as any).exemplesAteliers ?? {},
    qualificationActive: Boolean((config as any).qualificationActive),
    qualificationObligatoire: Boolean((config as any).qualificationObligatoire),
    qualificationQuestionnaire: sanitizeQualificationConfig((config as any).qualificationQuestionnaire),
    conformiteActive: Boolean((config as any).conformiteActive),
    conformiteNiveau: sanitizeConformiteNiveau((config as any).conformiteNiveau),
    conformiteSnapshotMode: sanitizeSnapshotMode((config as any).conformiteSnapshotMode),
    conformiteSnapshotPeriode: sanitizeSnapshotPeriode((config as any).conformiteSnapshotPeriode),
    conseilsAteliersActive: (config as any).conseilsAteliersActive !== false,
    echellesEcosysteme: echellesOut((config as any).echellesEcosysteme),
    echelleMaturite: sanitizeMaturityScale((config as any).echelleMaturite),
  })
})
