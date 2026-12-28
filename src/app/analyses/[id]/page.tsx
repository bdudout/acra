import { sanitizeApprobations, completerQualification, qualificationDepuisProjet } from '@/lib/projet360'
import VueAnalyseProjet from '@/components/VueAnalyseProjet'
import TitreEditable from '@/components/TitreEditable'
import AssocierProjet from '@/components/AssocierProjet'
import { projetLieAccessible } from '@/lib/projet360-sources.server'
import { AlertTriangle, CheckCircle2, Compass, Landmark, Link2, Lock, Map as MapIcon, Settings, ShieldCheck, User, VenetianMask } from 'lucide-react'
import { ATELIER_ICONS } from '@/lib/atelier-icons'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { chargerDroitsApprobation } from '@/lib/droits-approbation.server'
import { analyseAccessWhere, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import AccesAnalyseRefuse from '@/components/AccesAnalyseRefuse'
import { ATELIERS_META } from '@/lib/ebios-data'

// Désactiver le cache Next.js pour toujours afficher les données fraîches
export const dynamic = 'force-dynamic'
export const revalidate = 0
import RiskMatrixTabs from '@/components/RiskMatrixTabs'
import EcosystemRadar from '@/components/EcosystemRadar'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { getOrgConfig, optionsStructure } from '@/lib/org-config.server'
import { analyseGelee } from '@/lib/gel-analyse'
import { verrouStatut, peutOuvrirNouvelleVersion } from '@/lib/analyse-statut-transition'
import { avancementAnalyse, cleLibelleStatut, clotureeApresApprobation, estCloturee, etatAtelier } from '@/lib/analyse-statut-affichage'
import AccessPanel from '@/components/AccessPanel'
import PhasesMethode from '@/components/PhasesMethode'
import { phasesMethode } from '@/lib/phases-methode'
import ExportAnalyseMenu from '@/components/ExportAnalyseMenu'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { sousSecteursOf } from '@/lib/sous-secteurs'
import { patternsOf } from '@/lib/patterns-archi'
import AnalyseMetaEditor from '@/components/AnalyseMetaEditor'
import SocleToggle from '@/components/SocleToggle'
import QualificationPanel from '@/components/QualificationPanel'
import ConformitePie from '@/components/ConformitePie'
import { isQualificationComplete, qualificationEnTete, sanitizeQualification, type QualificationAnswers } from '@/lib/qualification'
import { sanitizeConformite, conformiteStats, marquerDerogations } from '@/lib/conformite'
import { getConformiteContext } from '@/lib/conformite.server'
import { derogRefsActives } from '@/lib/derogation.server'
import { getFrameworkControles, FRAMEWORK_META, type FrameworkId } from '@/lib/frameworks-data'
import { avecAnciennesExigences } from '@/lib/anciennes-exigences'
import { getServerT, getServerLocale } from '@/lib/i18n'
import { normalizeMentionProtection, isProtectedMention } from '@/lib/mention-protection'
import { formatVersion } from '@/lib/version-analyse'
import RevisionPanel from '@/components/RevisionPanel'
import QualiteDonnee from '@/components/QualiteDonnee'
import { blocageDemandeValidation, controlerAnalyseDemandable, couvertureValidationQualite, statutQualiteAgrege, validationAnalyseEnCours } from '@/lib/qualite-demande'
import { qualiteListe } from '@/lib/qualite-liste.server'
import { formatDate } from '@/lib/format'
import {
  canViewAnalyse, canEditAnalyse, canSubmitAnalyse, peutDemanderValidationQualite,
  canManageAccess, canAcceptResidualRisks, STATUT_APPROBATION_LABELS, resolveAnalyseRole,
  type UserRole,
} from '@/lib/permissions'
import ResidualRisksPanel from '@/components/ResidualRisksPanel'
import PastilleNiveau from '@/components/PastilleNiveau'
import { classerRisque } from '@/lib/risk-scale'
import { resumeRisquesResiduels } from '@/lib/acceptation-residuels'
import { riskTreatmentHref, usesDirectRiskEntry } from '@/lib/methodes'
import DerogationsPanel from '@/components/DerogationsPanel'

export default async function AnalyseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const t = await getServerT()
  const locale = await getServerLocale()

  const { id } = await params
  const userId = (session.user as any).id
  const userRole: UserRole = (session.user as any).role ?? 'ANALYSTE'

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
      user: { select: { id: true, name: true, email: true } },
      socle: { select: { id: true, nom: true, referentielMesures: true, cadrage: { select: { socleSecurite: true, customControles: true } } } },
      _count: { select: { heritiers: true, revisions: true } },
    },
  })

  if (!analyse) notFound()

  // Vérification des permissions
  const ownership = { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs }
  const sessionUser = { id: userId, role: userRole }

  // Workflow d'approbation : mêmes règles que la route (rôle EFFECTIF dans l'organisation de
  // l'analyse, cumul des rôles en petite structure).
  const orgAnalyse = (analyse as any).organizationId as string | null
  const roleWorkflow = resolveAnalyseRole(userRole, orgAnalyse, orgAnalyse ? await getEffectiveRoleForOrg(userId, userRole, orgAnalyse) : null)

  // Visibilité : même règle que la liste et l'API (rôle effectif + statut, n° 63) ; l'analyse
  // existe dans l'organisation → écran « Accès non autorisé » avec « Demander l'accès ».
  if (!canViewAnalyse({ id: userId, role: roleWorkflow }, { ...ownership, statut: analyse.statut })) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
        <Navbar />
        <main id="main-content" className="cadre py-8">
          <AccesAnalyseRefuse analyseId={analyse.id} nom={analyse.nom} />
        </main>
      </div>
    )
  }

  const editable = canEditAnalyse(sessionUser, ownership)
  const userWorkflow = { id: userId, role: roleWorkflow }
  const structure = await optionsStructure(orgAnalyse)
  const canSubmit = canSubmitAnalyse(userWorkflow, ownership, structure)
  // A7 : même règle que /approbation et le PATCH {statut} (auto-approbation de l'org comprise).
  // B2 : `revenir` inclut l'auteur quand aucun autre valideur n'existe ; auto-validation directe (mono-utilisateur, petite structure).
  const droits = await chargerDroitsApprobation(userWorkflow, { ...ownership, organizationId: orgAnalyse }, structure)
  const canManage = canManageAccess(sessionUser, ownership)

  // Échelle/seuils configurés (admin) pour piloter la matrice des risques
  const scaleConfig = await getEffectiveScaleConfig((analyse as any).organizationId)

  // Fonctionnalité optionnelle : questionnaire de qualification (cf. OrganizationConfig)
  // Config résolue par l'organisation de l'analyse (héritage des ancêtres).
  const orgConfig = await getOrgConfig((analyse as any).organizationId)
  const qualificationActive = orgConfig.qualificationActive
  // Qualité de l'analyse (audit UX B1) : demande en attente et motif de masquage de « Demander la validation ».
  const qualiteAnalyse = orgAnalyse
    ? (await qualiteListe({ orgId: orgAnalyse, cfg: orgConfig, cibleType: 'ANALYSE', userId, items: [{ id: analyse.id, auteurId: analyse.userId }] })).get(analyse.id)
    : { validationEnAttente: false, blocageDemande: blocageDemandeValidation({ couvert: couvertureValidationQualite(orgConfig, 'ANALYSE'), valideurEligible: false }) }

  // Camembert de conformité au référentiel : niveau ORGANISATION (entité), sinon
  // conformité propre de l'analyse ou héritée du socle. Résolution org-aware.
  const socleForConf = (analyse as any).socle as { id: string; nom: string; referentielMesures?: string; cadrage?: { socleSecurite?: unknown; customControles?: unknown } } | null
  const confCtxDetail = await getConformiteContext({
    organizationId: (analyse as any).organizationId,
    referentielMesures: (analyse as any).referentielMesures,
    ownEntries: analyse.cadrage ? sanitizeConformite((analyse.cadrage as any).socleSecurite) : [],
    socle: socleForConf?.cadrage
      ? { id: socleForConf.id, nom: socleForConf.nom, referentielMesures: socleForConf.referentielMesures, entries: sanitizeConformite(socleForConf.cadrage.socleSecurite) }
      : null,
    conformiteNiveau: orgConfig.conformiteNiveau,
  })
  let conformitePie: { stats: ReturnType<typeof conformiteStats>; frameworkNom: string; note: string | null } | null = null
  if (orgConfig.conformiteActive && confCtxDetail.entries.length > 0) {
    const custom = (confCtxDetail.level === 'ANALYSE'
      ? (analyse.cadrage as any)?.customControles
      : confCtxDetail.level === 'SOCLE' ? socleForConf?.cadrage?.customControles : undefined) as any[]
    const controles = avecAnciennesExigences(confCtxDetail.referentiel, getFrameworkControles(confCtxDetail.referentiel as FrameworkId, custom, locale), confCtxDetail.entries.map(e => e.ref), locale)
    const note = confCtxDetail.level === 'ORGANISATION'
      ? t.analysis.conformiteOrgNote.replace('{org}', confCtxDetail.sourceNom ?? '—')
      : confCtxDetail.level === 'SOCLE'
        ? t.analysis.conformiteInheritedNote.replace('{socle}', confCtxDetail.sourceNom ?? '—')
        : null
    // Marque les contrôles dérogés (non-conformité couverte par une dérogation active).
    let confEntries = confCtxDetail.entries
    if (orgConfig.derogationsActive) {
      const refs = await derogRefsActives({
        referentiel: String(confCtxDetail.referentiel),
        analyseId: confCtxDetail.level === 'ORGANISATION' ? null : analyse.id,
        organizationId: confCtxDetail.level === 'ORGANISATION' ? (analyse as any).organizationId : null,
      })
      confEntries = marquerDerogations(confEntries, refs)
    }
    conformitePie = {
      stats: conformiteStats(confEntries, controles.length),
      frameworkNom: FRAMEWORK_META[confCtxDetail.referentiel as FrameworkId]?.nom ?? String(confCtxDetail.referentiel),
      note,
    }
  }
  const qualificationObligatoire = orgConfig.qualificationObligatoire
  const qualificationComplete = isQualificationComplete(sanitizeQualification((analyse as any).qualification, orgConfig.qualificationQuestionnaire), orgConfig.qualificationQuestionnaire)

  // Verrouillage si analyse approuvée (sauf ADMIN) OU gelée (risques résiduels acceptés)
  const gelee = analyseGelee((analyse as any).risquesResiduelsStatut, orgConfig.gelApresAcceptationActive)
  // Recette 2026-12-16 (KO-3, KO-8) : SOUMIS figé pour tous, APPROUVE sauf ADMIN d'instance — même règle que l'API.
  const locked = verrouStatut(analyse.statut, userRole, { approuvee: !!analyse.approuveLe }) !== null || gelee
  const isOwner = analyse.userId === userId
  // KO-B (recette v2) : « Nouvelle révision » et « Rouvrir en nouvelle version » suivent la règle de POST /revisions.
  const nouvelleVersion = peutOuvrirNouvelleVersion(analyse.statut, analyse.approuveLe, { editable, peutApprouver: droits.revenir })
  // Fusion visuelle (2026-12-18) : plus de bouton « Marquer comme terminée » — une analyse approuvée est terminée
  // (le PATCH {statut:'TERMINE'} reste accepté par le serveur).

  // Projet 360 de rattachement (s'il reste accessible) : bascule de vue analyse ⇄ projet, et qualification complétée
  // par les réponses équivalentes de la qualification 360 (jamais à la place d'une réponse saisie).
  const projet = await projetLieAccessible(userId, userRole, analyse.projetSourceId, { qualification: true })
  const qualificationSaisie = (analyse.qualification && typeof analyse.qualification === 'object' && !Array.isArray(analyse.qualification) ? analyse.qualification : {}) as QualificationAnswers
  const qualif = projet && editable && !locked
    ? completerQualification(qualificationSaisie, qualificationDepuisProjet(projet.qualification))
    : { answers: qualificationSaisie, reprises: [] as string[] }

  // Mettre la qualification en avant (avant les ateliers) tant qu'elle est incomplète ; si elle est facultative,
  // elle se replie sur une ligne une fois l'atelier 1 passé, pour laisser voir les résultats.
  const qualificationPrompt = qualificationEnTete({
    active: qualificationActive, modifiable: editable && !locked, complete: qualificationComplete,
    obligatoire: qualificationObligatoire, atelierCourant: analyse.atelierCourant,
  })

  // En tête seulement si elle bloque l'atelier 1 ; sinon après les étapes, la matrice et l'approbation (refonte, vue 06).
  const qualificationBloquante = qualificationPrompt && qualificationObligatoire
  // Facultative à remplir, ou réponses reprises du projet à vérifier : questionnaire dans une section repliable.
  const qualificationAFaire = qualificationPrompt || (editable && !locked && qualif.reprises.length > 0)

  // Une analyse APPROUVE compte comme terminée (fusion visuelle) : 100 %, tous les ateliers consultables.
  const pct = avancementAnalyse(analyse.statut, analyse.atelierCourant)
  // Ateliers localisés : structure (num, icône, couleur) de ATELIERS_META + texte traduit (t.ateliersMeta)
  const ateliersL = ATELIERS_META.map((a, i) => ({ ...a, ...(t.ateliersMeta[i] ?? {}) }))
  // Méthodes à saisie directe : pas d'ateliers, ni d'avancement suivi.
  const direct = usesDirectRiskEntry(analyse.methode)
  const lienTraitement = riskTreatmentHref(analyse.id, analyse.methode)
  const currentAtelier = ateliersL[analyse.atelierCourant - 1]
  const statutVu = cleLibelleStatut(analyse.statut, !!analyse.approuveLe)
  const statutInfo = STATUT_APPROBATION_LABELS[statutVu] ?? STATUT_APPROBATION_LABELS.EN_COURS

  // Versions & révisions (label EBIOS RM §3.4) : en bas de page tant qu'il n'y a pas d'historique, sauf quand
  // « Nouvelle révision » est le moyen de rouvrir une analyse approuvée ou gelée.
  const versionsEnHaut = analyse._count.revisions > 0 || (locked && nouvelleVersion)
  const versions = (
    <RevisionPanel
      analyseId={analyse.id}
      initialVersion={formatVersion((analyse as any).versionMajeure ?? 1, (analyse as any).versionMineure ?? 0)}
      // KO-7 : la nouvelle version est le moyen de rouvrir une analyse approuvée ou gelée ; pas pendant la soumission.
      // Suite N-1 : sur une analyse approuvée, réservée à qui peut approuver (même règle que POST /revisions).
      canRevise={nouvelleVersion}
    />
  )

  const questionnaire = (
    <QualificationPanel
      analyseId={analyse.id}
      initial={qualif.answers}
      reprisesProjet={qualif.reprises}
      canEdit={editable && !locked}
      secteur={analyse.secteur}
      methode={analyse.methode}
      config={orgConfig.qualificationQuestionnaire}
      defaultOpen={qualificationAFaire}
      sansEnTete={qualificationAFaire}
    />
  )
  // Deuxième partie de la page : une colonne vide laisse toute la largeur à l'autre.
  const colonneGauche = analyse.mesures.length > 0 || analyse.partiesPrenantes.length > 0
  const colonneDroite = isOwner || orgConfig.acceptationRisquesActive || orgConfig.derogationsActive || conformitePie !== null

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />

      <main id="main-content" className="cadre py-8">
        <VueAnalyseProjet active="analyse" projet={projet && { id: projet.id, nom: projet.nom }} analyses={[{ id: analyse.id, nom: analyse.nom }]} />
        {/* Analyse cyber sans projet : créer un projet lié ou lier un projet existant. */}
        {!analyse.projetSourceId && editable && !locked && orgConfig.projets360Active && analyse.methode !== 'PROJET_360' && <div className="mb-4"><AssocierProjet analyseId={analyse.id} /></div>}
        {/* Header */}
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <Link href="/analyses" className="text-gray-500 hover:text-gray-600 text-sm">{t.analysis.backToList}</Link>
            </div>
            <TitreEditable analyseId={analyse.id} nom={analyse.nom} canEdit={editable && !locked} labels={t.titreAnalyse} className="text-[clamp(2rem,1.5rem+1.4vw,2.375rem)] font-bold leading-tight tracking-tight text-gray-900 wrap-break-word" />
            <p className="mt-1 flex items-center gap-1.5 text-base text-gray-600">
              <span>{[analyse.organisation, analyse.secteur].filter(Boolean).join(' · ') || t.analysis.metaMissing}</span>
              <AnalyseMetaEditor
                analyseId={analyse.id}
                nom={analyse.nom}
                organisation={analyse.organisation}
                secteur={analyse.secteur}
                sousSecteur={(analyse as any).sousSecteur ?? null}
                sousSecteurs={sousSecteursOf(analyse as { sousSecteurs?: unknown; sousSecteur?: string | null })}
                patternsArchi={patternsOf(analyse as { patternsArchi?: unknown })}
                canEdit={isOwner && !locked}
              />
            </p>
            <div className="flex items-center gap-x-3 gap-y-2 mt-3 flex-wrap">
              <span className={`text-sm px-2.5 py-1 rounded-full font-medium ${statutInfo.color}`}>
                {statutInfo.icon} {(t.statusLabels as Record<string, string>)[statutVu] ?? statutInfo.label}
              </span>
              {clotureeApresApprobation(analyse.statut, !!analyse.approuveLe) && <span className="text-sm text-gray-500">{t.analyses.closedNote}</span>}
              {isProtectedMention((analyse as any).mentionProtection) && (
                <span className="text-sm px-2.5 py-1 rounded-full font-medium bg-red-100 text-red-700">
                  <ShieldCheck size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.mentionProtection.levels[normalizeMentionProtection((analyse as any).mentionProtection)]}
                </span>
              )}
              {(() => {
                // Badge agrégé (lot G2c-3) : la qualité d'une analyse est celle de l'ensemble de ses risques (D11).
                // O7 : « En validation » seulement si la demande en attente est encore décidable (SOUMIS, APPROUVE, TERMINE).
                const q = statutQualiteAgrege(analyse.risques)
                return <QualiteDonnee cibleType="ANALYSE" cibleId={analyse.id} statut={q.statut} contestee={q.contestee} enValidation={validationAnalyseEnCours(analyse.statut, qualiteAnalyse?.validationEnAttente)} blocageDemande={qualiteAnalyse?.blocageDemande} peutDemander={peutDemanderValidationQualite(roleWorkflow) && !controlerAnalyseDemandable(analyse.statut, analyse.risques.length)} titre={t.qualiteDonnee.aideAnalyse} />
              })()}
              {!isOwner && (
                <span className="text-sm px-2 py-1 rounded-full bg-gray-100 text-gray-600">
                  <User size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.analysis.sharedBy} {analyse.user?.name ?? analyse.user?.email}
                </span>
              )}
              <span className="text-sm text-gray-500">
                {t.analysis.modifiedOn} {formatDate(analyse.updatedAt, locale)}
              </span>
              {locked && (
                <span className="text-sm px-2 py-1 rounded-full bg-green-100 text-green-700">
                  <Lock size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {analyse.statut === 'SOUMIS' ? t.analysis.readOnlySubmitted : t.analysis.readOnly}
                </span>
              )}
              {(analyse as any).isSocle && (
                <span className="text-sm px-2 py-1 rounded-full bg-purple-100 text-purple-700 font-medium">
                  <Landmark size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.a11y.baselineAnalysis}
                </span>
              )}
              {(analyse as any).socle && (
                <span className="text-sm px-2 py-1 rounded-full bg-indigo-100 text-indigo-700">
                  <Link2 size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.socleHeritage.inheritsFrom} <Link href={`/analyses/${(analyse as any).socle.id}`} className="underline hover:text-indigo-900">{(analyse as any).socle.nom}</Link>
                </span>
              )}
              <span className="text-sm px-2 py-1 rounded-full bg-gray-100 text-gray-600 font-mono">
                v{formatVersion((analyse as any).versionMajeure ?? 1, (analyse as any).versionMineure ?? 0)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            {editable && !locked && (
              <Link
                href={`/analyses/${analyse.id}/atelier/${analyse.atelierCourant}`}
                className="btn-primary"
              >
                {estCloturee(analyse.statut) ? t.analysis.editBtn : direct ? t.analysis.resumeShort : `${t.analysis.resumePrefix} ${analyse.atelierCourant})`}
              </Link>
            )}
            {/* Lecture seule (droit absent, ou analyse soumise / approuvée / gelée) : consultation des ateliers. */}
            {(!editable || locked) && (
              <Link
                href={`/analyses/${analyse.id}/atelier/1`}
                className="btn-secondary"
              >
                {t.analysis.viewBtn}
              </Link>
            )}
            {/* Export disponible pour toutes les analyses */}
            <ExportAnalyseMenu analyseId={analyse.id} />
          </div>
        </div>

        {versionsEnHaut && <div className="mb-6">{versions}</div>}

        {/* Qualification obligatoire incomplète : mise en avant AVANT les ateliers (elle conditionne l'atelier 1). */}
        {qualificationBloquante && (
          <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4">
            <div className="flex items-start gap-3 mb-3">
              <AlertTriangle size={18} className="mt-1 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <h2 className="text-xl font-semibold text-amber-900">{t.qualification.promptRequiredTitle}</h2>
                <p className="mt-0.5 text-sm text-amber-800">{t.qualification.promptRequiredText}</p>
              </div>
            </div>
            {questionnaire}
          </div>
        )}

        {/* Saisie directe (ISO, NIST, projet 360) : les phases de la méthode ; l'avancement par atelier n'existe que pour EBIOS RM. */}
        {direct ? (
          <PhasesMethode titre={analyse.methode === 'PROJET_360' ? t.projet360.phasesLabel : t.iso27005.phasesLabel} phases={phasesMethode(t, analyse.id, analyse.methode)} />
        ) : (
        <div className="card p-5 mb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h2 className="text-xl font-semibold text-gray-900">{t.analysis.progressTitle}</h2>
            <span className="text-sm text-gray-600">{pct}%{currentAtelier ? ` — ${currentAtelier.titre}` : ''}</span>
          </div>
          <div className="bg-gray-200 rounded-full h-2 mb-4">
            <div className={`h-2 rounded-full ${pct === 100 ? 'bg-green-500' : 'bg-ebios-500'}`} style={{ width: `${pct}%` }} />
          </div>
          <div className="grid grid-cols-5 gap-2">
            {ateliersL.map(a => {
              const { fait: done, actif: active, accessible } = etatAtelier(a.num, analyse.statut, analyse.atelierCourant)
              return (
                <Link
                  key={a.num}
                  href={accessible ? `/analyses/${analyse.id}/atelier/${a.num}` : '#'}
                  aria-current={active ? 'step' : undefined}
                  aria-label={`${a.num}. ${a.titre}`}
                  className={`p-3 rounded-xl text-center transition-colors ${
                    done    ? 'bg-ebios-100 text-ebios-700 hover:bg-ebios-200' :
                    active  ? 'bg-ebios-600 text-white shadow-xs' :
                    'bg-gray-50 text-gray-600 cursor-not-allowed'
                  }`}
                >
                  <div className="text-xl mb-1">{done ? <CheckCircle2 size={20} className="inline text-green-600" aria-hidden="true" /> : (() => { const AtIcon = ATELIER_ICONS[a.num - 1]; return AtIcon ? <AtIcon size={20} className={`inline ${active ? 'text-white' : 'text-gray-500'}`} aria-hidden="true" /> : null })()}</div>
                  <div className="hidden text-sm font-medium sm:block">{a.titre}</div>
                  <div className="text-sm font-medium sm:hidden">{a.num}</div>
                </Link>
              )
            })}
          </div>
        </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 min-w-0">
          {/* Colonne principale */}
          <div className="lg:col-span-2 space-y-6 min-w-0">
            {/* Résumé en chiffres */}
            <div className={`grid grid-cols-2 gap-4 ${direct ? '' : 'sm:grid-cols-4'}`}>
              {[
                ...(direct ? [] : [
                { label: analyse.sourcesRisque.filter((s: { retenu: boolean }) => s.retenu).length === 1 ? t.analysis.statSourcesSg    : t.analysis.statSources,    value: analyse.sourcesRisque.filter((s: { retenu: boolean }) => s.retenu).length, total: analyse.sourcesRisque.length, Icon: VenetianMask },
                { label: analyse.scenariosStrategiques.filter((s: { retenu: boolean }) => s.retenu).length === 1 ? t.analysis.statStrategicSg : t.analysis.statStrategic, value: analyse.scenariosStrategiques.filter((s: { retenu: boolean }) => s.retenu).length, total: analyse.scenariosStrategiques.length, Icon: MapIcon },
                { label: analyse.scenariosOperationnels.length === 1 ? t.analysis.statOpSg         : t.analysis.statOp,         value: analyse.scenariosOperationnels.length, total: null, Icon: Settings },
                ]),
                { label: analyse.risques.length === 1                ? t.analysis.statRisksSg      : t.analysis.statRisks,      value: analyse.risques.length, total: null, Icon: AlertTriangle },
                ...(direct ? [{ label: t.analysis.measuresLabel, value: analyse.mesures.length, total: null, Icon: ShieldCheck }] : []),
              ].map((s, i) => (
                <div key={i} className="card p-4 text-center">
                  <div className="mb-1 flex justify-center"><s.Icon size={22} className="text-gray-500" aria-hidden="true" /></div>
                  <div className="text-2xl font-bold text-gray-800">
                    {s.value}{s.total !== null && s.total > 0 ? <span className="text-sm text-gray-500">/{s.total}</span> : ''}
                  </div>
                  <div className="text-sm text-gray-600 first-letter:uppercase">{s.label}</div>
                </div>
              ))}
            </div>

            {/* Matrices des risques — onglets : bruts / à date / résiduels */}
            {analyse.risques.length > 0 && (
              <RiskMatrixTabs
                config={scaleConfig}
                risks={analyse.risques.map((r: {
                  id: string; nom: string; vraisemblance: number; gravite: number
                  graviteResiduelle: number | null; vraisemblanceResiduelle: number | null
                }) => ({
                  id: r.id,
                  nom: r.nom,
                  gravite: r.gravite,
                  vraisemblance: r.vraisemblance,
                  graviteResiduelle: r.graviteResiduelle,
                  vraisemblanceResiduelle: r.vraisemblanceResiduelle,
                }))}
                mesures={analyse.mesures.map((m: { risqueId: string | null; statut: string }) => ({
                  risqueId: m.risqueId, statut: m.statut,
                }))}
              />
            )}

            {/* Risques top 5 */}
            {analyse.risques.length > 0 && (
              <div className="card p-5">
                <h2 className="mb-4 text-xl font-semibold text-gray-900">{t.analysis.topRisks}</h2>
                <div className="space-y-2">
                  {([...analyse.risques] as Array<{ id: string; nom: string; niveauRisque: number; gravite: number; vraisemblance: number; strategie: string }>)
                    .sort((a, b) => b.niveauRisque - a.niveauRisque)
                    .slice(0, 5)
                    .map(r => {
                      const niveau = classerRisque({ score: r.niveauRisque, gravite: r.gravite, vraisemblance: r.vraisemblance }, scaleConfig)
                      return (
                        <Link
                          key={r.id}
                          href={lienTraitement}
                          className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors cursor-pointer"
                          title={t.analysis.editRiskTreatment}
                        >
                          {niveau && <PastilleNiveau niveau={niveau} score={r.niveauRisque} trad={t.niveauxRisque} />}
                          <span className="min-w-[12rem] flex-1 text-base text-gray-800">{r.nom}</span>
                          <span className={`text-sm px-2 py-0.5 rounded-full font-medium ${
                            r.strategie === 'REDUIRE' ? 'bg-blue-100 text-blue-700' :
                            r.strategie === 'ACCEPTER' ? 'bg-green-100 text-green-700' :
                            r.strategie === 'TRANSFERER' ? 'bg-yellow-100 text-yellow-700' :
                            'bg-red-100 text-red-700'
                          }`}>
                            {(t.strategyLabels as Record<string, string>)[r.strategie] ?? r.strategie}
                          </span>
                        </Link>
                      )
                    })}
                </div>
              </div>
            )}
          </div>

          {/* Colonne latérale : approbation, puis accès */}
          <div className="space-y-4 min-w-0">
            <AccessPanel
              analyseId={analyse.id}
              statut={analyse.statut}
              ownerId={analyse.userId}
              ownerName={analyse.user?.name}
              ownerEmail={analyse.user?.email}
              currentUserId={userId}
              currentUserRole={userRole}
              canManage={canManage}
              canSubmit={canSubmit}
              canEdit={editable}
              canApprove={droits.approuver}
              canAutoValidate={droits.autoValider}
              sansAutreValideur={droits.sansAutreValideur}
              commentaireApprobation={analyse.commentaireApprobation ?? null}
              approuveLe={analyse.approuveLe ? analyse.approuveLe.toISOString() : null}
              approbateurId={analyse.approbateurId ?? null}
              approbations={(analyse as { methode?: string }).methode === 'PROJET_360' ? sanitizeApprobations((analyse as { approbations?: unknown }).approbations) : undefined}
            />
          </div>
        </div>

        {/* Qualification (cf. fiche Club EBIOS, cadrage) : repliée après les résultats ; ouverte tant que l'atelier 1 n'est pas passé. */}
        {qualificationActive && !qualificationBloquante && (
          <div className="mt-6">
            {qualificationAFaire ? (
              <SectionRepliable
                titre={<><Compass size={18} className="mr-2 inline align-[-0.15em]" aria-hidden="true" />{qualificationPrompt ? t.qualification.promptOptionalTitle : t.qualification.title}</>}
                resume={qualif.reprises.length > 0 ? t.qualification.reprisesProjet.replace('{n}', String(qualif.reprises.length)) : t.qualification.notRealized}
                ouvertParDefaut={qualificationPrompt}
              >
                {qualificationPrompt && <p className="mb-3 text-sm text-gray-600">{t.qualification.promptOptionalText}</p>}
                {questionnaire}
              </SectionRepliable>
            ) : questionnaire}
          </div>
        )}

        {(colonneGauche || colonneDroite) && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6 min-w-0">
          {colonneGauche && (
          <div className={`space-y-6 min-w-0 ${colonneDroite ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
            {/* Plan d'action */}
            {analyse.mesures.length > 0 && (
              <div className="card p-5">
                <h2 className="mb-4 text-xl font-semibold text-gray-900">{t.analysis.actionPlanTitle} ({analyse.mesures.length} {t.analysis.measuresLabel})</h2>
                <div className="space-y-2">
                  {([...analyse.mesures] as Array<{ id: string; nom: string; priorite: number; statut: string; responsable?: string | null }>)
                    .sort((a, b) => a.priorite - b.priorite)
                    .slice(0, 8)
                    .map(m => (
                      <Link
                        key={m.id}
                        href={direct ? lienTraitement : `${lienTraitement}?tab=mesures`}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors cursor-pointer"
                        title={t.analysis.editMeasure}
                      >
                        <span className={`text-sm font-bold w-6 shrink-0 ${
                          m.priorite === 1 ? 'text-red-600' :
                          m.priorite === 2 ? 'text-orange-700' :
                          m.priorite === 3 ? 'text-yellow-700' : 'text-gray-500'
                        }`}>P{m.priorite}</span>
                        <span className="min-w-[12rem] flex-1 text-base text-gray-800">{m.nom}</span>
                        <span className={`text-sm px-2 py-0.5 rounded-full font-medium ${
                          m.statut === 'REALISE' ? 'bg-green-100 text-green-700' :
                          m.statut === 'EN_COURS' ? 'bg-blue-100 text-blue-700' :
                          'bg-gray-100 text-gray-600'
                        }`}>{(t.actions.statut as Record<string, string>)[m.statut] ?? m.statut}</span>
                        {m.responsable && (
                          <span className="text-sm text-gray-600">{m.responsable}</span>
                        )}
                      </Link>
                    ))}
                </div>
              </div>
            )}

            {/* Radar de menace de l'écosystème */}
            {analyse.partiesPrenantes.length > 0 && (
              <EcosystemRadar
                parties={analyse.partiesPrenantes.map((p: any) => ({
                  id: p.id, nom: p.nom, nomCourt: p.nomCourt ?? undefined, type: p.type,
                  exposition: p.exposition, fiabilite: p.fiabilite,
                  dependance: p.dependance, penetration: p.penetration, maturite: p.maturite, confiance: p.confiance,
                  critique: p.critique, rang: p.rang, cle: p.cle ?? undefined, parentCle: p.parentCle ?? undefined,
                }))}
                manageTiersHref={`/analyses/${analyse.id}/atelier/3`}
                manageTiersPerPoint
              />
            )}
          </div>
          )}

          {/* Décisions et conformité */}
          {colonneDroite && (
          <div className={`min-w-0 ${colonneGauche ? 'space-y-4' : 'grid gap-4 lg:col-span-3 lg:grid-cols-2 lg:items-start'}`}>
            {/* Acceptation des risques résiduels (Direction métier) — si activée pour l'org. */}
            {orgConfig.acceptationRisquesActive && (
              <ResidualRisksPanel
                analyseId={analyse.id}
                statut={(analyse as any).risquesResiduelsStatut ?? 'EN_ATTENTE'}
                le={(analyse as any).risquesResiduelsLe ? (analyse as any).risquesResiduelsLe.toISOString() : null}
                commentaire={(analyse as any).risquesResiduelsCommentaire ?? null}
                statutAnalyse={analyse.statut}
                resume={resumeRisquesResiduels(analyse.risques, scaleConfig)}
                risquesHref={riskTreatmentHref(analyse.id, analyse.methode)}
                canAct={canAcceptResidualRisks(userWorkflow, orgConfig.acceptationRisquesActive)}
                gelActive={orgConfig.gelApresAcceptationActive}
                canReopen={nouvelleVersion}
                locale={locale}
              />
            )}
            {/* Dérogations (acceptation temporaire de non-conformité) — si activées pour l'org. */}
            {orgConfig.derogationsActive && (
              <DerogationsPanel
                analyseId={analyse.id}
                currentUserId={userId}
                currentUserRole={userRole}
                canEdit={editable}
                referentielCourant={(analyse as any).referentielMesures ?? null}
                risques={analyse.risques.map((r: { id: string; nom: string }) => ({ id: r.id, nom: r.nom }))}
                locale={locale}
              />
            )}
            {/* Camembert de conformité au référentiel du socle (propre ou héritée). */}
            {conformitePie && (
              <ConformitePie
                stats={conformitePie.stats}
                frameworkNom={conformitePie.frameworkNom}
                title={t.analysis.conformiteTitle}
                rateLabel={t.dashboard.conformiteRate}
                labels={t.conformite.statuts as { conforme: string; partiel: string; non_conforme: string; na: string; deroge: string }}
                note={conformitePie.note}
              />
            )}
            {/* Socle toggle — visible pour le propriétaire et l'admin */}
            {isOwner && (
              <SocleToggle
                analyseId={analyse.id}
                isSocle={(analyse as any).isSocle ?? false}
                heritiersCount={(analyse as any)._count?.heritiers ?? 0}
              />
            )}
          </div>
          )}
        </div>
        )}
        {!versionsEnHaut && <div className="mt-6">{versions}</div>}
      </main>
    </div>
  )
}
