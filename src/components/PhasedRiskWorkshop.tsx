'use client'

// ─── Parcours d'analyse PAR PHASES — générique, piloté par le registre ───────
// Composant unique pour les méthodes phasées à saisie directe (ISO/IEC 27005:2022,
// NIST SP 800-30, et ISO 31000 ramené à une seule phase). Remplace les composants
// dédiés (Iso27005Workshop, Nist80030Workshop). Les phases + leur type viennent du
// registre (`lib/methodes.ts`) ; les libellés (résolus i18n) sont fournis par la
// page. Chaque phase se rend selon son `type` :
//   context = périmètre/objectifs · appreciation = registre éditable ·
//   review = registre lecture seule (priorisation) · note = conseils seuls ·
//   qualification = données et services, questionnaire 360 + import cyber (analyse projet 360) ;
//   projet 360 : documents du projet sous le contexte.
// L'appréciation réutilise RisquesDirects (saisie directe gravité × vraisemblance).

import CritereAcceptationApplique from '@/components/CritereAcceptationApplique'
import { useState } from 'react'
import RisquesDirects from '@/components/RisquesDirects'
import PhaseGuidance from '@/components/PhaseGuidance'
import ContexteEditor from '@/components/ContexteEditor'
import Questionnaire360 from '@/components/projet360/Questionnaire360'
import ImportCyberRisks from '@/components/projet360/ImportCyberRisks'
import Dashboard360 from '@/components/projet360/Dashboard360'
import ProjectTiers, { type Tier } from '@/components/projet360/ProjectTiers'
import PlansParPriorite from '@/components/projet360/PlansParPriorite'
import FichiersProjet from '@/components/projet360/FichiersProjet'
import ActifsProjet from '@/components/projet360/ActifsProjet'
import ImportRisquesTypes, { type ContexteProjet } from '@/components/projet360/ImportRisquesTypes'
import type { PhaseType, ApprMode } from '@/lib/methodes'
import type { RisqueExemple } from '@/lib/risque-exemples'
import type { ScaleConfig } from '@/lib/risk-scale'
import type { AppetitConfig } from '@/lib/appetit'

export interface WorkshopPhase {
  key: string
  type: PhaseType
  label: string
  /** Texte de conseils/description affiché au-dessus de la phase (optionnel). */
  desc?: string
  /** Conseils pédagogiques repliables (R2) : démarche de la phase. */
  guidance?: { intro?: string; points?: readonly string[] }
  /** Sous-mode d'appréciation (différenciation ISO 27005). */
  apprMode?: ApprMode
}

export default function PhasedRiskWorkshop({
  analyseId, orgId, editable, phases, perimetre, objectifs, perimetreLabel, objectifsLabel, noContext, phasesLabel, peutGouvernerCritere,
  guidanceTitle, guidanceHide, guidanceShow, risqueSuggestions,
  contexteSave, contexteSaved, perimetrePlaceholder, objectifsPlaceholder, initialPhaseKey,
  withVulnerabilites, scale, appetit, ownerSuggestions, projet360,
}: {
  analyseId: string
  /** Organisation de l'analyse : les actions proches y sont cherchées (et non dans l'organisation active). */
  orgId?: string
  editable: boolean
  /** Échelle de l'organisation (4 ou 5 niveaux, paliers, matrice) — P1 de l'audit. */
  scale?: Partial<ScaleConfig> | null
  /** Appétit au risque de l'organisation (critère d'acceptation) — P2 de l'audit. */
  appetit?: AppetitConfig | null
  /** Suggestions de propriétaires (membres de l'org + entités) — P3 de l'audit. */
  ownerSuggestions?: string[]
  /** Active la saisie des vulnérabilités (ISO 27005) en phase d'identification. */
  withVulnerabilites?: boolean
  phases: WorkshopPhase[]
  perimetre?: string | null
  objectifs?: string | null
  perimetreLabel?: string
  objectifsLabel?: string
  /** Rôle de gouvernance de l'appétit (admin, gestionnaire des risques, RSSI) : lien vers le réglage du critère (n° 51). */
  peutGouvernerCritere?: boolean
  noContext?: string
  phasesLabel?: string
  guidanceTitle?: string
  guidanceHide?: string
  guidanceShow?: string
  /** Suggestions de risques sectoriels (R3) — proposées en phase d'appréciation. */
  risqueSuggestions?: RisqueExemple[]
  /** Libellés d'édition du contexte (phase « context » éditable). */
  contexteSave?: string
  contexteSaved?: string
  perimetrePlaceholder?: string
  objectifsPlaceholder?: string
  /** Ouvre directement cette phase (deep-link `?phase=`), ex. depuis le registre. */
  initialPhaseKey?: string
  /** Analyse projet 360 : réponses du questionnaire et seuil d'appétit global (tableau de bord). */
  projet360?: { answers: Record<string, boolean>; sources?: Record<string, string>; appetitSeuil: number | null; tiers: Tier[]
    /** Révision des tiers au chargement (verrou optimiste de PUT /api/analyses/[id]/tiers). */
    tiersRevision?: number
    /** Suppression d'un risque soumise à validation (RM, ou RSSI si cyber) : rôle effectif et configuration. */
    suppression?: { role: string; validationActive: boolean; petiteStructure?: boolean }
    /** Date de mise en service (AAAA-MM-JJ) : plans prévus après elle signalés en phase de traitement. */
    miseEnService?: string | null
    /** Contexte qui oriente les risques types (secteur, sous-secteurs, architecture), modifiable en phase d'identification. */
    contexte?: ContexteProjet }
}) {
  const initialIndex = initialPhaseKey ? phases.findIndex(p => p.key === initialPhaseKey) : -1
  const [active, setActive] = useState(initialIndex >= 0 ? initialIndex : 0)
  const phase = phases[active] ?? phases[0]
  const multi = phases.length > 1
  // Rechargement du registre après création de risques proposés ou import cyber.
  const [registryKey, setRegistryKey] = useState(0)
  // Réponses du questionnaire 360 enregistrées pendant la session (le questionnaire est démonté au changement de phase :
  // sans cela, il repartirait des réponses chargées avec la page).
  const [answers360, setAnswers360] = useState(projet360?.answers ?? {})
  const [sources360, setSources360] = useState(projet360?.sources)
  // Même raison pour les tiers : liste et révision du dernier enregistrement.
  const [tiers360, setTiers360] = useState({ tiers: projet360?.tiers ?? [], revision: projet360?.tiersRevision })

  return (
    <div>
      {multi && (
        <nav className="flex flex-wrap gap-1 border-b border-gray-200 dark:border-gray-700 mb-5" aria-label={phasesLabel}>
          {phases.map((ph, i) => (
            <button key={ph.key} onClick={() => setActive(i)}
              className={`px-3 py-2 text-sm font-medium rounded-t-lg -mb-px border-b-2 ${
                i === active ? 'border-ebios-600 text-ebios-700' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}>
              <span className="text-xs text-gray-500 dark:text-gray-400 mr-1">{i + 1}</span>{ph.label}
            </button>
          ))}
        </nav>
      )}

      {phase.guidance && (guidanceTitle !== undefined) && (
        <PhaseGuidance
          intro={phase.guidance.intro} points={phase.guidance.points}
          title={guidanceTitle} hideLabel={guidanceHide ?? ''} showLabel={guidanceShow ?? guidanceTitle}
        />
      )}

      {phase.type === 'context' ? (
        <>
        <section className="card p-6">
          <h2 className="text-base font-semibold text-gray-800 dark:text-gray-100 mb-1">{phase.label}</h2>
          {phase.desc && <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{phase.desc}</p>}
          {editable && contexteSave !== undefined ? (
            // Contexte ÉDITABLE (périmètre + objectifs/critères) — persistance PATCH.
            <ContexteEditor
              analyseId={analyseId} perimetre={perimetre} objectifs={objectifs}
              perimetreLabel={perimetreLabel ?? ''} objectifsLabel={objectifsLabel ?? ''}
              perimetrePlaceholder={perimetrePlaceholder} objectifsPlaceholder={objectifsPlaceholder}
              save={contexteSave} saved={contexteSaved ?? ''}
            />
          ) : (
            <dl className="space-y-3">
              <div>
                <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{perimetreLabel}</dt>
                <dd className="text-sm text-gray-800 dark:text-gray-200 mt-0.5 whitespace-pre-wrap">{perimetre?.trim() || <span className="text-gray-500 dark:text-gray-400 italic">{noContext}</span>}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{objectifsLabel}</dt>
                <dd className="text-sm text-gray-800 dark:text-gray-200 mt-0.5 whitespace-pre-wrap">{objectifs?.trim() || <span className="text-gray-500 dark:text-gray-400 italic">{noContext}</span>}</dd>
              </div>
            </dl>
          )}
          {/* Méthodes à saisie directe : critère d'acceptation réellement appliqué en évaluation (n° 51). */}
          {scale !== undefined && !projet360 && <CritereAcceptationApplique scale={scale} appetit={appetit} peutModifier={peutGouvernerCritere === true} />}
        </section>
        {/* Projet 360 : documents du projet (schémas, architecture, dossiers projet). */}
        {projet360 && <FichiersProjet analyseId={analyseId} editable={editable} />}
        </>
      ) : phase.type === 'qualification' && projet360 ? (
        <>
          <ActifsProjet analyseId={analyseId} editable={editable} />
          <Questionnaire360 analyseId={analyseId} editable={editable} initialAnswers={answers360} sources={sources360} onSaved={a => { setAnswers360(a); setSources360(undefined) }} onRisksCreated={() => setRegistryKey(k => k + 1)} />
          {editable && <ImportCyberRisks analyseId={analyseId} onImported={() => setRegistryKey(k => k + 1)} onVoirRisques={() => { const i = phases.findIndex(ph => ph.key === 'appreciation'); if (i >= 0) setActive(i) }} />}
          <ProjectTiers analyseId={analyseId} initial={tiers360.tiers} revision={tiers360.revision} editable={editable} onSaved={(tiers, revision) => setTiers360({ tiers, revision })} />
        </>
      ) : phase.type === 'note' ? (
        <section className="card p-6">
          <h2 className="text-base font-semibold text-gray-800 dark:text-gray-100 mb-1">{phase.label}</h2>
          {phase.desc && <p className="text-sm text-gray-500 dark:text-gray-400">{phase.desc}</p>}
        </section>
      ) : (
        <>
          {phase.desc && <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">{phase.desc}</p>}
          {projet360 && phase.type === 'review' && <Dashboard360 key={registryKey} analyseId={analyseId} appetitSeuil={projet360.appetitSeuil} answers={answers360} />}
          {/* appreciation = éditable ; review = lecture seule (priorisation +
              décision d'acceptation). Le sous-mode (identify/rate/treat) différencie
              les phases d'appréciation ISO 27005. */}
          {projet360?.contexte && phase.key === 'appreciation' && editable && <ImportRisquesTypes analyseId={analyseId} contexte={projet360.contexte} onImported={() => setRegistryKey(k => k + 1)} />}
          {projet360 && phase.key === 'traitement' && <PlansParPriorite analyseId={analyseId} reloadKey={registryKey} editable={editable} miseEnService={projet360.miseEnService ?? null} />}
          <RisquesDirects key={`${phase.key}-${registryKey}`} suppression={projet360?.suppression} analyseId={analyseId} orgId={orgId} editable={editable && phase.type !== 'review'} withDomaine={!!projet360}
            mode={phase.type === 'review' ? 'review' : (phase.apprMode ?? 'full')}
            withVulnerabilites={withVulnerabilites}
            scale={scale} appetit={appetit} ownerSuggestions={ownerSuggestions}
            treatmentSections={withVulnerabilites && phase.key === 'analyse' ? 'mesures'
              : withVulnerabilites && phase.key === 'traitement' ? 'plans' : undefined}
            suggestions={phase.type !== 'review' ? risqueSuggestions : undefined} />
        </>
      )}
    </div>
  )
}
