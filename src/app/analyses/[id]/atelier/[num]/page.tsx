import { sanitizeAnswers360, sanitizeSources360, domaineFromTaxonomie } from '@/lib/projet360'
import { analysesCyberDuProjet, projetLieAccessible } from '@/lib/projet360-sources.server'
import VueAnalyseProjet from '@/components/VueAnalyseProjet'
import AssocierProjet from '@/components/AssocierProjet'
import { sousSecteursOf } from '@/lib/sous-secteurs'
import { Lightbulb, Lock, ShieldCheck, Zap } from 'lucide-react'
import { verrouStatut } from '@/lib/analyse-statut-transition'
import { ATELIER_ICONS } from '@/lib/atelier-icons'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { analyseAccessWhere, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import AccesAnalyseRefuse from '@/components/AccesAnalyseRefuse'
import QuitterFlashButton from '@/components/QuitterFlashButton'
import WorkshopProgress from '@/components/WorkshopProgress'
import AtelierGuidancePanel from '@/components/AtelierGuidancePanel'
import PageScrollNavigation from '@/components/PageScrollNavigation'
import { ATELIERS_META } from '@/lib/ebios-data'
import { getServerT, getServerLocale } from '@/lib/i18n'
import RetirerSoumission from '@/components/workshops/RetirerSoumission'
import Atelier1 from '@/components/workshops/Atelier1'
import Atelier2 from '@/components/workshops/Atelier2'
import Atelier3 from '@/components/workshops/Atelier3'
import Atelier4 from '@/components/workshops/Atelier4'
import Atelier5 from '@/components/workshops/Atelier5'
import PhasedRiskWorkshop from '@/components/PhasedRiskWorkshop'
import ExportButtons from '@/components/ExportButtons'
import { isRiskMethod, methodSteps } from '@/lib/methodes'
import { suggestRisqueExemples } from '@/lib/risque-exemples'
import { patternsOf } from '@/lib/patterns-archi'
import { canViewAnalyse, canEditAnalyse, peutGouvernerAppetit, resolveAnalyseRole, type UserRole } from '@/lib/permissions'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { getOrgConfig } from '@/lib/org-config.server'
import { ownerSuggestions } from '@/lib/risque-proprietaire'
import { analyseGelee } from '@/lib/gel-analyse'
import { getFrameworkControles } from '@/lib/frameworks-data'
import { sanitizeConformite, deriveNonConformites, marquerDerogations, type ConformiteStatut } from '@/lib/conformite'
import { getConformiteContext } from '@/lib/conformite.server'
import { effectiveConformiteNiveau, usesConformiteEntity } from '@/lib/conformite-config'
import { derogRefsActives } from '@/lib/derogation.server'
import { isQualificationComplete, sanitizeQualification } from '@/lib/qualification'

export default async function AtelierPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; num: string }>
  searchParams: Promise<{ mode?: string; tab?: string; phase?: string }>
}) {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const t = await getServerT()
  const locale = await getServerLocale()

  const { id, num } = await params
  const resolvedSearchParams = await searchParams
  const userId = (session.user as any).id
  const userRole: UserRole = (session.user as any).role ?? 'ANALYSTE'
  const atelierNum = parseInt(num)

  if (isNaN(atelierNum) || atelierNum < 1 || atelierNum > 5) notFound()

  // Charger l'analyse sans restriction d'ownership pour vérifier les accès partagés
  const analyse = await prisma.analyse.findFirst({
    where: await analyseAccessWhere(userId, userRole, id),
    include: {
      cadrage: true,
      sourcesRisque: true,
      partiesPrenantes: true,
      scenariosStrategiques: true,
      scenariosOperationnels: true,
      risques: true,
      mesures: true,
      accesUtilisateurs: true,
      // Socle dont l'analyse hérite (Palier 1) : conformité héritée en lecture.
      socle: { select: { id: true, nom: true, referentielMesures: true, cadrage: { select: { socleSecurite: true, customControles: true } } } },
    },
  })

  // Analyse en corbeille (soft delete) = introuvable (récupérable via /admin/recovery).
  if (!analyse || analyse.deletedAt) notFound()

  // Vérifier les droits (propriétaire OU accès partagé en lecture/édition)
  const ownership = { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs }
  const sessionUser = { id: userId, role: userRole }
  // Visibilité : même règle que la liste et l'API (rôle effectif + statut, n° 63).
  const roleVue = resolveAnalyseRole(userRole, analyse.organizationId, analyse.organizationId ? await getEffectiveRoleForOrg(userId, userRole, analyse.organizationId) : null)
  if (!canViewAnalyse({ id: userId, role: roleVue }, { ...ownership, statut: analyse.statut })) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
        <Navbar />
        <main id="main-content" className="max-w-4xl mx-auto px-4 py-8">
          <AccesAnalyseRefuse analyseId={analyse.id} nom={analyse.nom} />
        </main>
      </div>
    )
  }
  const editable = canEditAnalyse(sessionUser, ownership)
  // Analyse cyber rattachée à un projet 360 accessible : bascule de vue vers le projet.
  const projetLie = await projetLieAccessible(userId, userRole, analyse.projetSourceId)
  // « Associer un projet » proposé sur une analyse cyber sans projet, si le module Projets 360 est actif.
  const projets360Actif = !analyse.projetSourceId && (await getOrgConfig(analyse.organizationId)).projets360Active

  // ── Méthodes à parcours PAR PHASES (ISO 31000 / ISO 27005 / NIST 800-30) : un
  // composant générique piloté par le registre (lib/methodes.ts), distinct des
  // ateliers EBIOS RM. Les libellés/desc de phases sont résolus i18n ici.
  const methode = (analyse as { methode?: string }).methode ?? 'EBIOS_RM'
  if (isRiskMethod(methode) && methode !== 'EBIOS_RM') {
    const perimetre = (analyse.cadrage as { perimetre?: string } | null)?.perimetre ?? null
    const objectifs = (analyse.cadrage as { objectifsEtude?: string } | null)?.objectifsEtude ?? null
    type Guidance = { intro?: string; points?: readonly string[] }
    let cfg: {
      breadcrumb: string; title: string; subtitle: string; phasesLabel: string
      perimetreLabel: string; objectifsLabel: string; noContext: string
      labels: Record<string, string>; descByKey: Record<string, string | undefined>
      guidanceByKey: Record<string, Guidance | undefined>
    }
    if (methode === 'ISO_27005') {
      cfg = {
        breadcrumb: t.methodes.iso27005, title: t.iso27005.pageTitle, subtitle: t.iso27005.pageSubtitle,
        phasesLabel: t.iso27005.phasesLabel, perimetreLabel: t.iso27005.perimetreLabel, objectifsLabel: t.iso27005.objectifsLabel, noContext: t.iso27005.noContext,
        labels: t.iso27005.phases as Record<string, string>, descByKey: { contexte: t.iso27005.contexteDesc, evaluation: t.iso27005.evaluationNote },
        guidanceByKey: t.iso27005.guidance as Record<string, Guidance>,
      }
    } else if (methode === 'NIST_800_30') {
      cfg = {
        breadcrumb: t.methodes.nist80030, title: t.nist80030.pageTitle, subtitle: t.nist80030.pageSubtitle,
        phasesLabel: t.nist80030.phasesLabel, perimetreLabel: t.nist80030.perimetreLabel, objectifsLabel: t.nist80030.objectifsLabel, noContext: t.nist80030.noContext,
        labels: t.nist80030.phases as Record<string, string>, descByKey: { prepare: t.nist80030.prepareDesc, communicate: t.nist80030.communicateNote, maintain: t.nist80030.maintainNote },
        guidanceByKey: t.nist80030.guidance as Record<string, Guidance>,
      }
    } else if (methode === 'PROJET_360') {
      cfg = {
        breadcrumb: t.methodes.projet360, title: t.projet360.pageTitle, subtitle: t.projet360.pageSubtitle,
        phasesLabel: t.projet360.phasesLabel, perimetreLabel: t.projet360.perimetreLabel, objectifsLabel: t.projet360.objectifsLabel, noContext: t.projet360.noContext,
        labels: t.projet360.phases as Record<string, string>, descByKey: { contexte: t.projet360.contexteDesc, evaluation: t.projet360.evaluationNote },
        guidanceByKey: t.projet360.guidance as Record<string, Guidance>,
      }
    } else { // ISO_31000 — phase unique d'appréciation (écran simple, sans onglets)
      cfg = {
        breadcrumb: t.methodes.iso31000, title: t.risquesDirects.pageTitle, subtitle: t.risquesDirects.pageSubtitle,
        phasesLabel: '', perimetreLabel: '', objectifsLabel: '', noContext: '', labels: { appreciation: '' }, descByKey: {},
        guidanceByKey: { appreciation: t.risquesDirects.guidance as Guidance },
      }
    }
    const phases = methodSteps(methode).map(s => ({
      key: s.key, type: s.type ?? 'appreciation', label: cfg.labels[s.key] ?? '', desc: cfg.descByKey[s.key],
      guidance: cfg.guidanceByKey[s.key], apprMode: s.apprMode,
    }))
    // R3 — suggestions de risques sectoriels (pré-remplissent le formulaire).
    const risqueSuggestions = editable
      ? suggestRisqueExemples({ secteur: analyse.secteur, sousSecteur: sousSecteursOf(analyse), patterns: patternsOf(analyse), locale, base: t.risquesDirects.risquesTransverses })
      : []
    // Projet 360 : les risques DÉJÀ au registre de l'organisation sont proposés en tête
    // (domaine déduit de la taxonomie de Bâle) — réutiliser plutôt que ressaisir ; un
    // intitulé déjà présent dans l'analyse n'est plus proposé (dédoublonnage UI).
    if (methode === 'PROJET_360' && editable) {
      const orgId360 = (analyse as { organizationId?: string | null }).organizationId ?? null
      const cfg360 = orgId360 ? await getOrgConfig(orgId360) : null
      if (orgId360 && cfg360?.registreRisquesActive) {
        const registre = await prisma.riskItem.findMany({
          where: { organizationId: orgId360 },
          select: { intitule: true, taxonomieCode: true, graviteInherente: true, vraisemblanceInherente: true },
          take: 200,
        })
        risqueSuggestions.unshift(...registre.map(ri => ({
          intitule: ri.intitule, gravite: ri.graviteInherente ?? 2, vraisemblance: ri.vraisemblanceInherente ?? 2, pertinent: true,
          source: 'REGISTRE' as const, ...(domaineFromTaxonomie(ri.taxonomieCode) ? { domaine: domaineFromTaxonomie(ri.taxonomieCode)! } : {}),
        })))
      }
    }
    // Critères de l'organisation (P1/P2) : même échelle que l'EBIOS RM + appétit au risque.
    const directScale = await getEffectiveScaleConfig((analyse as { organizationId?: string | null }).organizationId ?? null)
    const directOrgId = (analyse as { organizationId?: string | null }).organizationId ?? null
    const directOrgConfig = await getOrgConfig(directOrgId)
    const directAppetit = directOrgConfig.appetitRisque
    // Rôle EFFECTIF dans l'organisation de l'analyse (validation des demandes de suppression d'un projet 360).
    const suppressionRole = directOrgId ? ((await getEffectiveRoleForOrg(userId, userRole, directOrgId)) ?? 'LECTEUR') : userRole
    // Propriétaires suggérés (P3) : NOMS des membres de l'organisation (pas les e-mails) + entités.
    const directMembers = directOrgId
      ? await prisma.orgMembership.findMany({ where: { organizationId: directOrgId }, select: { user: { select: { name: true } } }, take: 500 })
      : []
    const directOwnerSuggestions = ownerSuggestions(directMembers.map(mb => mb.user.name), directOrgConfig.entitesMesures)
    // Projet 360 : bascule vers la vue projet / ses analyses cyber (celles que l'utilisateur peut ouvrir).
    const analysesProjet = methode === 'PROJET_360' ? await analysesCyberDuProjet(userId, userRole, { id: analyse.id, organizationId: directOrgId }) : []
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        {/* Méthodes à saisie directe : largeur étendue (tableau brut / actuel / résiduel). */}
        <main id="main-content" className="max-w-6xl mx-auto px-4 py-8">
          {methode === 'PROJET_360'
            ? <VueAnalyseProjet active="projet" projet={{ id: analyse.id, nom: analyse.nom }} analyses={analysesProjet} />
            : projetLie
              ? <VueAnalyseProjet active="analyse" projet={projetLie} analyses={[{ id: analyse.id, nom: analyse.nom }]} />
              : !analyse.projetSourceId && editable && directOrgConfig.projets360Active && <div className="mb-4"><AssocierProjet analyseId={analyse.id} /></div>}
          <header className="mb-6">
            <nav aria-label={t.a11y.breadcrumb} className="flex items-center gap-2 text-sm text-gray-500 mb-2">
              <Link href={`/analyses/${analyse.id}`} className="hover:text-gray-600">
                <span aria-hidden="true">← </span>{analyse.nom}
              </Link>
              <span aria-hidden="true">›</span>
              <span aria-current="page">{cfg.breadcrumb}</span>
            </nav>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-gray-900">{cfg.title}</h1>
                <p className="text-sm text-gray-500 mt-1">{cfg.subtitle}</p>
              </div>
              {/* P4 — rapport propre à la méthode (PDF + Excel), langue de l'interface. */}
              <ExportButtons analyseId={analyse.id} formats={['pdf', 'xlsx']} />
            </div>
          </header>
          <PhasedRiskWorkshop
            analyseId={analyse.id} editable={editable} phases={phases}
            perimetre={perimetre} objectifs={objectifs}
            perimetreLabel={cfg.perimetreLabel} objectifsLabel={cfg.objectifsLabel}
            noContext={cfg.noContext} phasesLabel={cfg.phasesLabel}
            guidanceTitle={t.phaseGuidance.title} guidanceHide={t.phaseGuidance.hide} guidanceShow={t.phaseGuidance.show}
            risqueSuggestions={risqueSuggestions}
            withVulnerabilites={methode === 'ISO_27005'}
            scale={directScale} appetit={directAppetit} ownerSuggestions={directOwnerSuggestions}
            peutGouvernerCritere={peutGouvernerAppetit(roleVue)}
            contexteSave={t.contexteEditor.save} contexteSaved={t.contexteEditor.saved}
            perimetrePlaceholder={t.contexteEditor.perimetrePlaceholder} objectifsPlaceholder={methode === 'PROJET_360' ? t.projet360.objectifsPlaceholder : t.contexteEditor.objectifsPlaceholder}
            initialPhaseKey={typeof resolvedSearchParams.phase === 'string' ? resolvedSearchParams.phase : undefined}
            projet360={methode === 'PROJET_360' ? {
              answers: sanitizeAnswers360((analyse as { qualification?: unknown }).qualification) as Record<string, boolean>,
              sources: sanitizeSources360((analyse as { qualification?: unknown }).qualification),
              appetitSeuil: directAppetit.seuilGlobal ?? null,
              // Ordre de création : une mise à jour en place ne doit pas déplacer les lignes à l'écran.
              tiers: [...analyse.partiesPrenantes].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map(p => ({ id: p.id, nom: p.nom, type: p.type })),
              tiersRevision: analyse.revisionAtelier3,
              suppression: { role: suppressionRole, validationActive: directOrgConfig.projetSuppressionValidation, petiteStructure: directOrgConfig.petiteStructure },
              miseEnService: analyse.dateEcheance ? analyse.dateEcheance.toISOString().slice(0, 10) : null,
              contexte: {
                nom: analyse.nom, organisation: analyse.organisation ?? null, secteur: analyse.secteur ?? null, sousSecteur: analyse.sousSecteur ?? null,
                sousSecteurs: sousSecteursOf(analyse), patternsArchi: patternsOf(analyse),
              },
            } : undefined}
          />
        </main>
        <PageScrollNavigation {...t.scrollNavigation} />
      </div>
    )
  }

  // Bloquer l'accès aux ateliers non encore débloqués
  if (atelierNum > analyse.atelierCourant) {
    redirect(`/analyses/${id}/atelier/${analyse.atelierCourant}`)
  }

  const meta = ATELIERS_META[atelierNum - 1]
  // Mode « Flash » (démarche Club EBIOS) : parcours rapide guidé A1→A2→A3→A4→A5,
  // appuyé sur la capitalisation, en se limitant aux scénarios les plus pertinents.
  // Mémorisée sur l'analyse (recette n° 16) : le retour sans ?mode=flash reste en Flash.
  const flashMode = resolvedSearchParams.mode === 'flash' || analyse.demarcheFlash === true

  // Préparer les initialData selon l'atelier
  let initialData: any = undefined
  switch (atelierNum) {
    case 1:
      initialData = analyse.cadrage
      break
    case 2:
      initialData = { sourcesRisque: analyse.sourcesRisque }
      break
    case 3:
      initialData = {
        partiesPrenantes: analyse.partiesPrenantes,
        scenariosStrategiques: analyse.scenariosStrategiques,
      }
      break
    case 4:
      initialData = { scenariosOperationnels: analyse.scenariosOperationnels }
      break
    case 5:
      initialData = {
        risques: analyse.risques,
        mesures: analyse.mesures.map((m: any) => ({
          ...m,
          // Sérialiser DateTime Prisma → string YYYY-MM-DD (évite React error #31)
          echeance: m.echeance instanceof Date
            ? m.echeance.toISOString().slice(0, 10)
            : (m.echeance ?? null),
        })),
      }
      break
  }

  // Catalogue de vulnérabilités issu du socle (fiche Club EBIOS) — affiché en
  // ateliers 3/4 (vecteurs/actions candidats) et 5 (garde-fou tunnel de conformité).
  // Config résolue par l'organisation de l'analyse (héritage des ancêtres).
  const orgConfig = await getOrgConfig((analyse as any).organizationId)
  const conformiteActive = orgConfig.conformiteActive
  // Édition des ateliers : droit d'édition (F01) ET analyse non gelée (risques
  // résiduels acceptés). Une analyse gelée/validée est en LECTURE SEULE → pas
  // d'auto-sauvegarde (sinon PUT 403 → erreur d'exécution). cf. gel-analyse.
  // Recette 2026-12-16 (KO-3, KO-8) : analyse SOUMISE ou APPROUVÉE (sauf ADMIN d'instance) = même lecture seule que l'API,
  // annoncée par un bandeau (au lieu de champs saisissables qui échouent en 403 à chaque sauvegarde).
  const gelee = analyseGelee((analyse as any).risquesResiduelsStatut, orgConfig.gelApresAcceptationActive)
  const motifStatut = verrouStatut(analyse.statut, userRole, { approuvee: !!analyse.approuveLe })
  const workshopsEditable = editable && !gelee && !motifStatut
  const motifLectureSeule = editable ? (motifStatut ?? (gelee ? 'ANALYSE_GELEE' as const : null)) : null
  const conseilsActive = orgConfig.conseilsAteliersActive

  // Qualification obligatoire (config org) : bloque l'ENTRÉE en atelier 1 tant que
  // le questionnaire n'est pas complet — l'utilisateur est renvoyé vers la page de
  // l'analyse où le panneau de qualification est mis en avant.
  if (
    atelierNum === 1 &&
    orgConfig.qualificationActive &&
    orgConfig.qualificationObligatoire &&
    editable &&
    !isQualificationComplete(sanitizeQualification((analyse as any).qualification, orgConfig.qualificationQuestionnaire), orgConfig.qualificationQuestionnaire)
  ) {
    redirect(`/analyses/${id}?qualif=required`)
  }
  let nonConfItems: { ref: string; nom: string; statut: ConformiteStatut; commentaire?: string }[] = []
  // Statut de conformité (Atelier 1) par référence de contrôle → réutilisé à l'Atelier 5
  // pour préremplir le statut des mesures importées (conforme=réalisé, partiel=en cours…).
  let conformiteByRef: Record<string, ConformiteStatut> = {}
  // Conformité EFFECTIVE : niveau ORGANISATION (entité), sinon propre à l'analyse
  // ou héritée du socle (Palier 1). Résolution centralisée (org-aware).
  const socleAnalyse = (analyse as any).socle as { id: string; nom: string; referentielMesures?: string; cadrage?: { socleSecurite?: unknown; customControles?: unknown } } | null
  const confCtx = await getConformiteContext({
    organizationId: (analyse as any).organizationId,
    referentielMesures: (analyse as any).referentielMesures,
    ownEntries: analyse.cadrage ? sanitizeConformite((analyse.cadrage as any).socleSecurite) : [],
    socle: socleAnalyse?.cadrage
      ? { id: socleAnalyse.id, nom: socleAnalyse.nom, referentielMesures: socleAnalyse.referentielMesures, entries: sanitizeConformite(socleAnalyse.cadrage.socleSecurite) }
      : null,
    // Portée EFFECTIVE : override de l'analyse (propre vs socle org) sinon config org.
    conformiteNiveau: effectiveConformiteNiveau((analyse as any).conformitePortee, orgConfig.conformiteNiveau),
    suiviConformiteId: (analyse as any).suiviConformiteId,
  })
  if (conformiteActive && confCtx.entries.length > 0) {
    // Contrôles personnalisés seulement en niveau ANALYSE (l'org utilise le référentiel standard).
    const custom = confCtx.level === 'ANALYSE'
      ? (analyse.cadrage as any)?.customControles
      : confCtx.level === 'SOCLE' ? socleAnalyse?.cadrage?.customControles : undefined
    const controles = getFrameworkControles(confCtx.referentiel as any, custom as any[], locale)
    const ctlByRef = new Map(controles.map(c => [c.ref, c]))
    // Si la config le demande, un contrôle dérogé sort du catalogue de vulnérabilités.
    let confEntries = confCtx.entries
    if (orgConfig.derogationsActive && orgConfig.derogationSortCatalogue) {
      const refs = await derogRefsActives({
        referentiel: String(confCtx.referentiel),
        analyseId: confCtx.level === 'ORGANISATION' ? null : id,
        organizationId: confCtx.level === 'ORGANISATION' ? (analyse as any).organizationId : null,
      })
      confEntries = marquerDerogations(confEntries, refs)
    }
    nonConfItems = deriveNonConformites(confEntries).map(nc => ({
      ref: nc.ref,
      nom: ctlByRef.get(nc.ref)?.nom ?? nc.ref,
      statut: nc.statut,
      commentaire: nc.commentaire,
    }))
    conformiteByRef = Object.fromEntries(confEntries.map(e => [e.ref, e.statut]))
  }
  const showCatalogue = conformiteActive && (atelierNum === 3 || atelierNum === 4)

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <WorkshopProgress
        analyseId={analyse.id}
        current={atelierNum}
        completed={analyse.atelierCourant}
      />

      <main id="main-content" className={`${conseilsActive ? 'max-w-6xl' : 'max-w-4xl'} mx-auto px-4 py-8`}>
        <VueAnalyseProjet active="analyse" projet={projetLie} analyses={[{ id: analyse.id, nom: analyse.nom }]} />
        {!projetLie && !analyse.projetSourceId && editable && projets360Actif && <div className="mb-4"><AssocierProjet analyseId={analyse.id} /></div>}
        {/* Header atelier */}
        <header className="mb-8">
          <nav aria-label={t.a11y.breadcrumb} className="flex items-center gap-2 text-sm text-gray-500 mb-2">
            <Link href={`/analyses/${analyse.id}`} className="hover:text-gray-600">
              <span aria-hidden="true">← </span>{analyse.nom}
            </Link>
            <span aria-hidden="true">›</span>
            <span aria-current="page">{t.workshop.breadcrumbAtelier} {atelierNum}</span>
          </nav>
          <div className="flex items-center gap-3">
            <span aria-hidden="true">{(() => { const AtIcon = ATELIER_ICONS[atelierNum - 1]; return AtIcon ? <AtIcon size={36} aria-hidden="true" /> : null })()}</span>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                {(t.workshop as any)[`a${atelierNum}`]?.title ?? `${t.workshop.breadcrumbAtelier} ${atelierNum} — ${meta.titre}`}
              </h1>
              <p className="text-gray-500 text-sm mt-0.5">
                {t.ateliersMeta[atelierNum - 1]?.sousTitre ?? meta.sousTitre}
              </p>
            </div>
          </div>
        </header>

        {/* Navigation entre étapes — commentée car dupliquée par les onglets cliquables du composant atelier */}
        {/* {meta.etapes && meta.etapes.length > 0 && (
          <ol
            aria-label="Étapes de l'atelier"
            className="flex gap-1 mb-6 overflow-x-auto pb-1 list-none p-0"
          >
            {meta.etapes.map((e, i) => (
              <li key={i} className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs text-gray-600">
                <span aria-hidden="true" className="text-gray-500">{i + 1}.</span>
                <span className="sr-only">Étape {i + 1} : </span>{e}
              </li>
            ))}
          </ol>
        )} */}

        {/* Lecture seule imposée par le statut ou le gel (l'utilisateur a pourtant le droit d'édition) */}
        {motifLectureSeule && (
          <div role="status" className="mb-6 bg-blue-50 border border-blue-200 rounded-xl px-5 py-3 flex items-start gap-3 text-sm text-blue-900 dark:text-blue-100">
            <Lock size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span className="flex-1">{t.apiErrors[motifLectureSeule]}</span>
            {/* BAL-KO-3 : le bandeau invite à retirer la soumission → bouton (éditeur seulement : motifLectureSeule l'exige) */}
            {motifLectureSeule === 'ANALYSE_SOUMISE' && <RetirerSoumission analyseId={analyse.id} />}
          </div>
        )}

        {/* Bandeau mode Flash */}
        {flashMode && (
          <div className="mb-6 bg-amber-50 border border-amber-300 rounded-xl px-5 py-3 flex items-start gap-3">
            <span className="text-xl"><Zap size={20} aria-hidden="true" /></span>
            <div className="flex-1">
              <span className="font-semibold text-amber-900 text-sm">{t.analyses.expressTitle} — {t.analyses.expressSubtitle}</span>
              <span className="text-amber-700 text-sm ml-2">{t.analyses.expressInfo}</span>
              {editable && <span className="ml-2"><QuitterFlashButton analyseId={analyse.id} atelierNum={atelierNum} /></span>}
              {/* Conseil de dimensionnement spécifique à l'atelier en mode Flash */}
              {(t.analyses.flashTips as Record<string, string>)[`a${atelierNum}`] && (
                <p className="mt-2 text-sm text-amber-900">
                  <span className="font-semibold"><Lightbulb size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.analyses.flashTipLabel} :</span>{' '}
                  {(t.analyses.flashTips as Record<string, string>)[`a${atelierNum}`]}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Catalogue de vulnérabilités issu du socle (ateliers 3 & 4) */}
        {showCatalogue && (
          <div className="card p-5 mb-6 border-l-4 border-l-red-400">
            <h2 className="font-semibold text-gray-800 mb-1"><ShieldCheck size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.conformite.vulnPanelTitle}</h2>
            <p className="text-xs text-gray-500 mb-3">{t.conformite.vulnPanelIntro}</p>
            {nonConfItems.length === 0 ? (
              <p className="text-sm text-gray-500">{t.conformite.vulnPanelEmpty}</p>
            ) : (
              <ul className="space-y-1.5">
                {nonConfItems.map(it => (
                  <li key={it.ref} className="text-sm text-gray-700 flex gap-2">
                    <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${it.statut === 'non_conforme' ? 'bg-red-500' : 'bg-amber-500'}`} />
                    <span>
                      <span className="text-gray-400 mr-1">{it.ref}</span>{it.nom}
                      <span className="ml-1 text-xs text-gray-400">({(t.conformite.statuts as Record<string, string>)[it.statut]})</span>
                      {it.commentaire && <span className="text-gray-500"> — {it.commentaire}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}


        {/* Composant atelier (+ panneau conseils latéral optionnel) */}
        <div className="flex items-start gap-6">
          <div className="min-w-0 flex-1">
            {atelierNum === 1 && (
              <Atelier1
                analyseId={analyse.id}
                editable={workshopsEditable}
                initialData={initialData}
                analyse={analyse}
                flashMode={flashMode}
                conformiteInherited={conformiteActive && confCtx.level !== 'ANALYSE'}
                conformiteLevel={confCtx.level}
                conformiteSourceId={confCtx.sourceId}
                conformiteSourceNom={confCtx.sourceNom}
                conformitePortee={(analyse as any).conformitePortee ?? ''}
                orgConformiteOrgScoped={usesConformiteEntity(orgConfig.conformiteNiveau)}
                referentielsDesactives={orgConfig.referentielsDesactives}
              />
            )}
            {atelierNum === 2 && (
              <Atelier2
                analyseId={analyse.id}
                editable={workshopsEditable}
                initialData={initialData}
                analyse={analyse}
                flashMode={flashMode}
              />
            )}
            {atelierNum === 3 && (
              <Atelier3
                analyseId={analyse.id}
                editable={workshopsEditable}
                initialData={initialData}
                analyse={analyse}
                flashMode={flashMode}
              />
            )}
            {atelierNum === 4 && (
              <Atelier4
                analyseId={analyse.id}
                editable={workshopsEditable}
                initialData={initialData}
                analyse={analyse}
                flashMode={flashMode}
              />
            )}
            {atelierNum === 5 && (
              <Atelier5
                analyseId={analyse.id}
                editable={workshopsEditable}
                initialData={initialData}
                analyse={analyse}
                initialTab={resolvedSearchParams.tab}
                flashMode={flashMode}
                scaleConfig={await getEffectiveScaleConfig((analyse as any).organizationId)}
                nonConformites={nonConfItems}
                conformiteByRef={conformiteByRef}
              />
            )}
          </div>
          {conseilsActive && <AtelierGuidancePanel num={atelierNum} />}
        </div>
      </main>
      <PageScrollNavigation {...t.scrollNavigation} />
    </div>
  )
}
