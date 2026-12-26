'use client'

/**
 * Atelier4 — Scénarios opérationnels (EBIOS RM Workshop 4)
 *
 * Drills down from strategic scenarios to concrete technical attack sequences:
 *  - Scénarios opérationnels : detailed attack chains linked to a strategic
 *    scenario, described as sequences of elementary actions (MITRE ATT&CK tactics)
 *  - Actions élémentaires : individual technical steps with technique ID,
 *    likelihood, and detection difficulty
 *  - Vraisemblance technique : overall technical likelihood score (1–4) for
 *    the full operational scenario
 *
 * Scenario data is linked back to Atelier 3 via `scenarioStrategiqueId` so
 * each operational scenario is traceable to its strategic parent.
 *
 * Auto-saves via `useAutoSave`.
 *
 * Props:
 *  - analyseId   : Prisma cuid of the parent Analyse
 *  - initialData : { scenariosOperationnels } from DB
 *  - analyse     : parent Analyse (used for strategic scenario names in dropdowns)
 */

import { AlertTriangle, CheckCircle2, Star, Zap } from 'lucide-react'
import { useMemo, useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { uid } from '@/lib/uid'
import ConfirmDialog from '@/components/ConfirmDialog'
import BrouillonAtelier from '@/components/BrouillonAtelier'
import ZoneEdition, { BoutonConsultation } from '@/components/workshops/ZoneEdition'
import { BlocRepliable, BoutonSupprimer, ChampLong, VerbeDepliage } from '@/components/workshops/ElementsAtelier'
import AutoSaveBadge from '@/components/AutoSaveBadge'
import { enregistrerAtelier } from '@/lib/atelier-save'
import { useAutoSave } from '@/lib/useAutoSave'
import { niveauxAffiches, scoreMaximal, type ScaleConfig } from '@/lib/risk-scale'
import { useEbiosData } from '@/lib/i18n/use-ebios-data'
import { resolveExemples } from '@/lib/exemples-ateliers'
import { sousSecteursOf } from '@/lib/sous-secteurs'
import { patternsOf } from '@/lib/patterns-archi'
import { withSectorExemples } from '@/lib/exemples-sectoriels'
import { pertinenceText } from '@/components/workshops/PertinenceBadge'
import { rankExemples, keywordsFromAnswers } from '@/lib/exemples-context'
import { defaultExemplesFor, type ExemplesTranslations } from '@/lib/exemples-defaults'
import { OPERATEURS_AE, normalizeOperateur } from '@/lib/operateur-ae'
import { METHODES_VRAISEMBLANCE, normalizeMethode, aggregateVraisemblance, type MethodeVraisemblance } from '@/lib/vraisemblance-methode'

interface Props {
  analyseId: string
  initialData?: { scenariosOperationnels: any[] }
  analyse: any
  /** Mode « Flash » (Club EBIOS) — A4 réduit : ≥1 scénario opérationnel par scénario stratégique */
  flashMode?: boolean
  /** Édition autorisée (faux = analyse gelée/validée → lecture seule, pas d'auto-save). */
  editable?: boolean
  /** Échelle configurée (4 ou 5 niveaux) : curseurs, libellés et score maximal. */
  scaleConfig?: ScaleConfig | null
}

// uid() centralisé dans @/lib/uid (audit R05)

function getNiveauRisqueColor(score: number) {
  if (score >= 12) return 'bg-red-100 text-red-700 border-red-200'
  if (score >= 8)  return 'bg-orange-100 text-orange-700 border-orange-200'
  if (score >= 4)  return 'bg-yellow-100 text-yellow-700 border-yellow-200'
  return 'bg-green-100 text-green-700 border-green-200'
}

export default function Atelier4({ analyseId, initialData, analyse, flashMode, editable = true, scaleConfig }: Props) {
  const router = useRouter()
  const { t, locale } = useTranslation()
  const { TYPES_ACTION_ELEMENTAIRE, NIVEAUX_VRAISEMBLANCE: NIVEAUX_VRAISEMBLANCE_LIVRES, NIVEAUX_GRAVITE: NIVEAUX_GRAVITE_LIVRES } = useEbiosData()
  const trNiveau = (l: string) => (t.scaleDefaults as Record<string, string>)[l] ?? l
  const scoreMax = scoreMaximal(scaleConfig)
  const NIVEAUX_GRAVITE = niveauxAffiches(NIVEAUX_GRAVITE_LIVRES, scaleConfig, 'echelleGravite', trNiveau)
  const NIVEAUX_VRAISEMBLANCE = niveauxAffiches(NIVEAUX_VRAISEMBLANCE_LIVRES, scaleConfig, 'echelleVraisemblance', trNiveau)
  // Exemples : override organisation si présent, sinon défauts (ebios-data)
  const [exOverride, setExOverride] = useState<Record<string, any[]>>({})
  useEffect(() => {
    fetch('/api/admin/organization-config').then(r => r.ok ? r.json() : null).then(d => {
      if (d?.exemplesAteliers && typeof d.exemplesAteliers === 'object' && !Array.isArray(d.exemplesAteliers)) setExOverride(d.exemplesAteliers)
    }).catch(() => {})
  }, [])
  const aeExamplesBase = useMemo(() => resolveExemples(exOverride.actionsElementaires, defaultExemplesFor('actionsElementaires', t as unknown as ExemplesTranslations, locale)) as any[], [t, exOverride]) // eslint-disable-line react-hooks/exhaustive-deps
  // Modes opératoires propres au secteur / sous-secteur (ex. bourrage d'identifiants sur un portail patient) en tête
  const aeExamples = useMemo(
    () => withSectorExemples(aeExamplesBase, analyse?.secteur, 'actionsElementaires', locale, sousSecteursOf(analyse), patternsOf(analyse)) as any[],
    [aeExamplesBase, analyse?.secteur, analyse?.sousSecteur, analyse?.sousSecteurs, locale],
  )
  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<{ msg: string; action: () => void } | null>(null)
  // Reconstruire scenarioStrategiqueNom depuis scenarioStrategiqueId au chargement depuis DB
  const [scenarios, setScenarios] = useState<any[]>(() => {
    const allSS = analyse?.scenariosStrategiques?.filter((s: any) => s.retenu) || []
    return (initialData?.scenariosOperationnels || []).map((s: any) => {
      if (!s.scenarioStrategiqueNom && s.scenarioStrategiqueId) {
        const ss = allSS.find((x: any) => x.id === s.scenarioStrategiqueId)
        if (ss) return { ...s, scenarioStrategiqueNom: ss.nom }
      }
      return s
    })
  })
  const [expanded, setExpanded] = useState<string | null>(null)
  // Méthode d'évaluation de la vraisemblance (label EXI_M4_07) — s'applique à tous les scénarios.
  const [methode, setMethode] = useState<MethodeVraisemblance>(() => normalizeMethode(analyse?.methodeVraisemblance))

  // Recalcule la vraisemblance d'un scénario depuis la cotation des AE (standard/avancée).
  function withComputedVrais(s: any, m: MethodeVraisemblance) {
    const v = aggregateVraisemblance(s.actionsElementaires || [], m)
    return v == null ? s : { ...s, vraisemblance: v }
  }

  // Change la méthode : persiste sur l'analyse et recote tous les scénarios.
  function changeMethode(m: MethodeVraisemblance) {
    setMethode(m)
    setScenarios(prev => prev.map(s => withComputedVrais(s, m)))
    fetch(`/api/analyses/${analyseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ methodeVraisemblance: m }),
    }).catch(() => {})
  }

  // ── Auto-save ─────────────────────────────────────────────────────────────
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const autoSaveData = useMemo(() => ({ scenariosOperationnels: scenarios }), [scenarios])
  const revisionRef = useRef<number>(Number(analyse?.revisionAtelier4 ?? 0))
  const { status: autoStatus, lastSaved, error: autoError, saveNow } = useAutoSave(
    autoSaveData,
    // Verrou optimiste (T9) : un autre éditeur a enregistré cet atelier → 409, rien n'est écrasé.
    (data, depart) => enregistrerAtelier(analyseId, 4, data, revisionRef, { conflit: t.apiErrors.CONFLIT_EDITION, echec: t.brouillonAtelier.reprise }, depart),
    { delay: 1500, disabled: !editable }
  )

  // Scénarios stratégiques retenus de l'atelier 3
  const scenariosStrat: any[] = analyse?.scenariosStrategiques?.filter((s: any) => s.retenu) || []

  // Biens supports de l'atelier 1
  const biensSupports: any[] = analyse?.cadrage?.biensSupports || []

  // Exemples contextuels : techniques (actions élémentaires) remontées selon les
  // biens supports déjà saisis (ex. cloud → upload cloud, VPN/RDP → accès distant)
  // et le secteur. Techniques cross-secteur → l'apport vient surtout des réponses.
  const aeExamplesRanked = useMemo(
    () => rankExemples(aeExamples, {
      secteur: analyse?.secteur,
      extraKeywords: keywordsFromAnswers(biensSupports),
    }),
    [aeExamples, analyse?.secteur, analyse?.cadrage?.biensSupports] // eslint-disable-line react-hooks/exhaustive-deps
  )

  function addScenario(scenarioStratRef?: any) {
    const id = uid()
    setScenarios(prev => [{
      id,
      nom: scenarioStratRef ? `${scenarioStratRef.nom} — déclinaison opérationnelle` : '',
      scenarioStrategiqueId: scenarioStratRef?.id || '',
      scenarioStrategiqueNom: scenarioStratRef?.nom || '',
      description: '',
      actionsElementaires: [],
      vraisemblance: 2,
      gravite: scenarioStratRef?.gravite || 3,
    }, ...prev])
    setExpanded(id)
  }

  function updateScenario(id: string, field: string, value: any) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== id) return s
      const up = { ...s, [field]: value }
      // Si on change le lien avec un scénario stratégique, hériter la gravité
      if (field === 'scenarioStrategiqueId') {
        const ss = scenariosStrat.find((x: any) => x.id === value)
        if (ss) {
          up.gravite = ss.gravite
          up.scenarioStrategiqueNom = ss.nom
        }
      }
      return up
    }))
  }

  function addAction(scenarioId: string, exemple?: any) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== scenarioId) return s
      const updated = {
        ...s,
        actionsElementaires: [
          ...(s.actionsElementaires || []),
          {
            id: uid(),
            type: exemple?.type || 'ACCES_INITIAL',
            nom: exemple?.nom || '',
            description: exemple?.description || '',
            bienSupport: '',
            vulnerabilite: exemple?.vulnerabiliteDefaut || '',
            operateur: 'ET', // lien logique avec l'étape précédente (EXI_M4_06)
            probabiliteSucces: 2,   // cotation méthode standard/avancée (EXI_M4_10/11)
            difficulteTechnique: 2, // cotation méthode avancée (EXI_M4_11)
          },
        ],
      }
      return withComputedVrais(updated, methode)
    }))
  }

  function updateAction(scenarioId: string, actionId: string, field: string, value: any) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== scenarioId) return s
      const updated = {
        ...s,
        actionsElementaires: s.actionsElementaires.map((a: any) =>
          a.id === actionId ? { ...a, [field]: value } : a
        ),
      }
      // La cotation des AE recalcule la vraisemblance (méthodes standard/avancée).
      return (field === 'probabiliteSucces' || field === 'difficulteTechnique')
        ? withComputedVrais(updated, methode)
        : updated
    }))
  }

  function removeAction(scenarioId: string, actionId: string) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== scenarioId) return s
      const updated = { ...s, actionsElementaires: s.actionsElementaires.filter((a: any) => a.id !== actionId) }
      return withComputedVrais(updated, methode)
    }))
  }

  async function save() {
    setSaving(true)
    await saveNow()
    // Recette n° 14 : seul ce bouton fait avancer l'analyse (jamais la sauvegarde automatique).
    await fetch(`/api/analyses/${analyseId}/workshop/4`, { method: 'POST' }).catch(() => null)
    setSaving(false)
    router.push(`/analyses/${analyseId}/atelier/5${flashMode ? '?mode=flash' : ''}`)
  }

  // Grouper les scénarios opérationnels par scénario stratégique
  const byStrat = scenariosStrat.map(ss => ({
    ss,
    ops: scenarios.filter(s => s.scenarioStrategiqueId === ss.id),
  }))
  const orphelins = scenarios.filter(s => !s.scenarioStrategiqueId || !scenariosStrat.find((ss: any) => ss.id === s.scenarioStrategiqueId))

  const niveauLabel = (score: number) =>
    score >= 12 ? t.workshop.a4.riskCritique : score >= 8 ? t.workshop.a4.riskEleve : score >= 4 ? t.workshop.a4.riskModere : t.workshop.a4.riskFaible
  const operateurLabel = (v: unknown) => t.workshop.a4.operateurs[normalizeOperateur(v)]
  // « — Bien support ciblé — » (invite de liste) → « Bien support ciblé » (libellé de champ)
  const libelleBien = t.workshop.a4.aeBienSelectPh.replace(/^[—\s]+|[—\s]+$/g, '')

  return (
    <div className="space-y-6">
      {flashMode && (
        <div className="flex items-start gap-3 rounded-xl border border-ebios-200 bg-ebios-50 px-5 py-3">
          <Zap size={20} className="mt-0.5 shrink-0 text-ebios-700 dark:text-ebios-300" aria-hidden="true" />
          <p className="text-base text-gray-800">{t.workshop.a4.flashHint}</p>
        </div>
      )}
      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <AutoSaveBadge status={autoStatus} lastSaved={lastSaved} error={autoError} /><BrouillonAtelier analyseId={analyseId} num={4} actuel={autoSaveData} revision={Number(analyse?.revisionAtelier4 ?? 0)} />
        </div>
        <p className="text-base text-gray-700">{t.workshop.a4.desc}</p>
      </div>

      {/* BAL-KO-2 : lecture seule réelle (onglets hors zone) */}
      <ZoneEdition editable={editable}>
      {/* Suggestion : créer un SO par scénario stratégique */}
      {scenariosStrat.length > 0 && (
        <div className="card p-5">
          <h2 className="mb-2 text-xl font-semibold text-gray-900">{t.workshop.a4.stratPanelTitle}</h2>
          <ul className="divide-y divide-gray-200">
            {byStrat.map(({ ss, ops }) => (
              <li key={ss.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-medium text-gray-900 wrap-break-word">{ss.nom}</p>
                  {ss.coupleLabel && <p className="text-sm text-gray-600 wrap-break-word">{ss.coupleLabel}</p>}
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
                    <span className={`rounded-full border px-2.5 py-0.5 font-medium ${getNiveauRisqueColor(ss.niveauRisque)}`}>
                      {t.workshop.a4.stratRiskLabel} {ss.niveauRisque}/{scoreMax} — {niveauLabel(ss.niveauRisque)}
                    </span>
                    <span>{ops.length} {t.workshop.a4.stratLinkedLabel}</span>
                  </p>
                </div>
                <button type="button" onClick={() => addScenario(ss)} className="btn-secondary min-h-11 shrink-0 text-sm">
                  {t.workshop.a4.stratCreateBtn}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-gray-900">{t.workshop.a4.scenListTitle} ({scenarios.length})</h2>
          <button type="button" onClick={() => addScenario()} className="btn-secondary min-h-11 text-sm">{t.workshop.a4.scenAddBtn}</button>
        </div>

        {/* Méthode d'évaluation de la vraisemblance (EXI_M4_07) — s'applique à tous les scénarios */}
        <div className="mb-5">
          <label className="label" htmlFor="methode-vrais">{t.workshop.a4.methodeLabel}</label>
          <select id="methode-vrais" value={methode} onChange={e => changeMethode(normalizeMethode(e.target.value))}
            className="input max-w-md">
            {METHODES_VRAISEMBLANCE.map(m => (
              <option key={m} value={m}>{t.workshop.a4.methodes[m]}</option>
            ))}
          </select>
          <p className="mt-1 text-sm text-gray-600">{t.workshop.a4.methodeHints[methode]}</p>
        </div>

        {scenarios.length === 0 && (
          <p className="py-4 text-center text-base text-gray-600">
            {t.workshop.a4.scenEmpty}
          </p>
        )}

        <div className="space-y-3">
          {scenarios.map(s => (
            <div key={s.id} className="border border-gray-200 rounded-xl overflow-hidden">
              {/* Suppression à côté du bouton de dépliage, jamais dedans (axe nested-interactive). */}
              <div className="flex items-center gap-1 pr-2 hover:bg-gray-50">
                <BoutonConsultation onClick={() => setExpanded(expanded === s.id ? null : s.id)} aria-expanded={expanded === s.id}
                  className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left">
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block font-medium text-gray-900 wrap-break-word">{s.nom || <em className="text-gray-600">{t.workshop.a4.scenNoTitle}</em>}</span>
                    {s.scenarioStrategiqueNom && (
                      <span className="mt-0.5 block text-sm text-gray-600 wrap-break-word">{t.workshop.a4.scenSSPrefix} {s.scenarioStrategiqueNom}</span>
                    )}
                    <span className="mt-0.5 block text-sm text-gray-600">{(s.actionsElementaires || []).length} {t.workshop.a4.scenAE}</span>
                  </span>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-sm font-medium ${getNiveauRisqueColor(s.vraisemblance * s.gravite)}`}>
                    {s.vraisemblance * s.gravite}/{scoreMax} — {niveauLabel(s.vraisemblance * s.gravite)}
                  </span>
                  <VerbeDepliage ouvert={expanded === s.id} />
                </BoutonConsultation>
                <BoutonSupprimer objet={s.nom || t.workshop.a4.scenNoTitle} onClick={() => setPendingDelete({ msg: t.deleteDialog.scenOp, action: () => setScenarios(prev => prev.filter(x => x.id !== s.id)) })} />
              </div>

              {expanded === s.id && (
                <div className="space-y-6 border-t border-gray-200 p-4">
                  {/* Traçabilité vers Atelier 3 */}
                  {scenariosStrat.length > 0 ? (
                    <div>
                      <label className="label" htmlFor={`ss-link-${s.id}`}>{t.workshop.a4.traceTitle}</label>
                      <select id={`ss-link-${s.id}`} value={s.scenarioStrategiqueId || ''}
                        onChange={e => updateScenario(s.id, 'scenarioStrategiqueId', e.target.value)}
                        className="input">
                        <option value="">{t.workshop.a4.selectSSPh}</option>
                        {scenariosStrat.map((ss: any) => (
                          <option key={ss.id} value={ss.id}>{ss.nom}</option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <p className="label">{t.workshop.a4.traceTitle}</p>
                      <p className="text-sm text-gray-600">{t.workshop.a4.completeA3}</p>
                    </div>
                  )}

                  <div>
                    <label className="label" htmlFor={`sop-nom-${s.id}`}>{t.workshop.nameLabel}</label>
                    <ChampLong id={`sop-nom-${s.id}`} value={s.nom ?? ''} onChange={v => updateScenario(s.id, 'nom', v)} placeholder={t.ph.a4Scenario} />
                  </div>
                  <div>
                    <label className="label" htmlFor={`sop-desc-${s.id}`}>{t.workshop.a4.modeOperLabel}</label>
                    <ChampLong id={`sop-desc-${s.id}`} value={s.description ?? ''} onChange={v => updateScenario(s.id, 'description', v)} placeholder={t.ph.a4Summary} />
                  </div>

                  {/* Actions élémentaires */}
                  <div className="space-y-3">
                    <h3 className="text-base font-semibold text-gray-900">{t.workshop.a4.aeSequenceTitle}</h3>

                    {(s.actionsElementaires || []).length > 0 && (
                      <>
                        {/* Frise : séquence verticale sur mobile, à la ligne sur grand écran — jamais de défilement horizontal. */}
                        <ol aria-label={t.workshop.a4.aeSequenceTitle} className="flex flex-col gap-2 rounded-lg bg-gray-50 p-3 text-sm sm:flex-row sm:flex-wrap sm:items-center">
                          {s.actionsElementaires.map((a: any, idx: number) => {
                            const type = TYPES_ACTION_ELEMENTAIRE.find(tae => tae.value === a.type)
                            return (
                              <li key={a.id} className="flex min-w-0 max-w-full flex-col items-start gap-2 sm:flex-row sm:items-center">
                                {idx > 0 && <span className="px-3 text-sm font-semibold text-ebios-700 sm:px-0 dark:text-ebios-300">{operateurLabel(a.operateur)}</span>}
                                <span className="min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-gray-800 wrap-break-word">
                                  {idx + 1}. {a.nom || (type?.label ?? t.workshop.a4.aeNamePh)}
                                </span>
                              </li>
                            )
                          })}
                        </ol>

                        <div className="space-y-3">
                          {s.actionsElementaires.map((a: any, idx: number) => (
                            <div key={a.id} className="rounded-lg border border-gray-200 bg-white p-3">
                              <div className="mb-2 flex items-center gap-3">
                                {/* Opérateur logique ET/OU avec l'étape précédente (EXI_M4_06) */}
                                {idx > 0 && (
                                  <select value={normalizeOperateur(a.operateur)}
                                    aria-label={t.workshop.a4.aeOperateurLabel}
                                    onChange={e => updateAction(s.id, a.id, 'operateur', e.target.value)}
                                    className="input w-auto font-semibold">
                                    {OPERATEURS_AE.map(op => <option key={op} value={op}>{operateurLabel(op)}</option>)}
                                  </select>
                                )}
                                <span className="text-base font-semibold text-gray-900">{idx + 1}</span>
                                <span className="ml-auto"><BoutonSupprimer objet={`${idx + 1}. ${a.nom || t.workshop.a4.aeNamePh}`} onClick={() => removeAction(s.id, a.id)} /></span>
                              </div>
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="min-w-0">
                                  <label className="label" htmlFor={`ae-type-${a.id}`}>{t.a11y.actionType}</label>
                                  <select id={`ae-type-${a.id}`} value={a.type} onChange={e => updateAction(s.id, a.id, 'type', e.target.value)} className="input">
                                    {TYPES_ACTION_ELEMENTAIRE.map(tae => (
                                      <option key={tae.value} value={tae.value}>{tae.label}</option>
                                    ))}
                                  </select>
                                </div>
                                <div className="min-w-0">
                                  <label className="label" htmlFor={`ae-bien-${a.id}`}>{libelleBien}</label>
                                  <select id={`ae-bien-${a.id}`} value={a.bienSupport ?? ''} onChange={e => updateAction(s.id, a.id, 'bienSupport', e.target.value)} className="input">
                                    <option value="">{t.workshop.a4.aeBienSelectPh}</option>
                                    {biensSupports.map((b: any) => (
                                      <option key={b.id} value={b.nom}>{b.nom}</option>
                                    ))}
                                    <option value="__custom__">{t.workshop.a4.aeOtherOption}</option>
                                  </select>
                                </div>
                                <div className="min-w-0">
                                  <label className="label" htmlFor={`ae-nom-${a.id}`}>{t.workshop.a4.aeNamePh}</label>
                                  <ChampLong id={`ae-nom-${a.id}`} value={a.nom ?? ''} onChange={v => updateAction(s.id, a.id, 'nom', v)} />
                                </div>
                                {a.bienSupport === '__custom__' ? (
                                  <div className="min-w-0">
                                    <label className="label" htmlFor={`ae-autre-${a.id}`}>{libelleBien} — {t.workshop.a4.aeOtherOption}</label>
                                    <ChampLong id={`ae-autre-${a.id}`} value={a.bienSupportCustom || ''} onChange={v => updateAction(s.id, a.id, 'bienSupportCustom', v)} />
                                  </div>
                                ) : (
                                  <div className="min-w-0">
                                    <label className="label" htmlFor={`ae-vuln-${a.id}`}>{t.workshop.a4.aeVulnPh}</label>
                                    <ChampLong id={`ae-vuln-${a.id}`} value={a.vulnerabilite ?? ''} onChange={v => updateAction(s.id, a.id, 'vulnerabilite', v)} />
                                  </div>
                                )}
                                {/* Cotation par action (méthodes standard/avancée) — EXI_M4_10/11 */}
                                {methode !== 'EXPRESSE' && (
                                  <div className="min-w-0">
                                    <label className="label" htmlFor={`ae-proba-${a.id}`}>{t.workshop.a4.probaLabel}</label>
                                    <select id={`ae-proba-${a.id}`} value={a.probabiliteSucces ?? 2}
                                      onChange={e => updateAction(s.id, a.id, 'probabiliteSucces', parseInt(e.target.value))} className="input">
                                      {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}/4</option>)}
                                    </select>
                                  </div>
                                )}
                                {methode === 'AVANCEE' && (
                                  <div className="min-w-0">
                                    <label className="label" htmlFor={`ae-diff-${a.id}`}>{t.workshop.a4.difficulteLabel}</label>
                                    <select id={`ae-diff-${a.id}`} value={a.difficulteTechnique ?? 2}
                                      onChange={e => updateAction(s.id, a.id, 'difficulteTechnique', parseInt(e.target.value))} className="input">
                                      {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}/4</option>)}
                                    </select>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                    <button type="button" onClick={() => addAction(s.id)} className="btn-secondary min-h-11 text-sm">
                      {t.workshop.a4.aeAddManual}
                    </button>

                    <BlocRepliable niveau={4} titre={t.workshop.a4.aeTypesTitle} ouvertParDefaut={(s.actionsElementaires || []).length === 0}>
                      <p className="mb-2 text-sm text-gray-600">{t.workshop.a4.aeTypesHint}</p>
                      <div className="flex flex-wrap gap-2">
                        {aeExamplesRanked.map((a, i) => {
                          const pertinence = pertinenceText(a, t.workshop, locale)
                          return (
                            <button key={i} type="button" onClick={() => addAction(s.id, a)} title={pertinence ?? undefined}
                              className="min-h-8 rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-left text-sm text-gray-800 transition-colors hover:border-ebios-500 hover:bg-ebios-50 pointer-coarse:min-h-11">
                              + {a.nom}
                              {a.pertinent && <Star size={14} className="ml-1.5 inline align-[-0.1em] text-ebios-700 dark:text-ebios-300" aria-hidden="true" />}
                              {pertinence && <span className="sr-only"> ({pertinence})</span>}
                            </button>
                          )
                        })}
                      </div>
                    </BlocRepliable>
                  </div>

                  {/* Évaluation vraisemblance + gravité */}
                  <div className="grid grid-cols-1 gap-4 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-2">
                    <div>
                      <label className="label">
                        {t.workshop.a4.vraisLabel} V{s.vraisemblance} — {NIVEAUX_VRAISEMBLANCE[s.vraisemblance - 1]?.label}
                        {methode !== 'EXPRESSE' && (s.actionsElementaires?.length ?? 0) > 0 && (
                          <span className="ml-2 text-sm font-normal text-ebios-700 dark:text-ebios-300">{t.workshop.a4.vraisComputed}</span>
                        )}
                      </label>
                      <input type="range" min={1} max={NIVEAUX_GRAVITE.length} value={s.vraisemblance} aria-label={t.workshop.a4.vraisLabel}
                        onChange={e => updateScenario(s.id, 'vraisemblance', parseInt(e.target.value))}
                        className="w-full accent-ebios-600" />
                      <p className="mt-1 text-sm text-gray-600">{NIVEAUX_VRAISEMBLANCE[s.vraisemblance - 1]?.description}</p>
                    </div>
                    <div>
                      <label className="label">{t.workshop.a4.scenGLabel} G{s.gravite} — {NIVEAUX_GRAVITE[s.gravite - 1]?.label}</label>
                      <input type="range" min={1} max={NIVEAUX_GRAVITE.length} value={s.gravite} aria-label={t.workshop.a4.scenGLabel}
                        onChange={e => updateScenario(s.id, 'gravite', parseInt(e.target.value))}
                        className="w-full accent-ebios-600" />
                      <p className="mt-1 text-sm text-gray-600">
                        {s.scenarioStrategiqueNom ? `${t.workshop.a4.inheritedFromSS} "${s.scenarioStrategiqueNom}"` : NIVEAUX_GRAVITE[s.gravite - 1]?.description}
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium border ${getNiveauRisqueColor(s.vraisemblance * s.gravite)}`}>
                        {t.workshop.a4.riskOpLabel} {s.vraisemblance * s.gravite}/{scoreMax} — {niveauLabel(s.vraisemblance * s.gravite)}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Tableau de couverture */}
      {scenariosStrat.length > 0 && scenarios.length > 0 && (
        <div className="card p-5">
          <h2 className="mb-2 text-xl font-semibold text-gray-900">{t.workshop.a4.coverageTitle}</h2>
          <ul className="divide-y divide-gray-200">
            {byStrat.map(({ ss, ops }) => (
              <li key={ss.id} className="flex items-start gap-3 py-2.5">
                {ops.length > 0 ? <CheckCircle2 size={18} className="mt-1 shrink-0 text-green-600" aria-hidden="true" /> : <AlertTriangle size={18} className="mt-1 shrink-0 text-amber-600" aria-hidden="true" />}
                <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4">
                  <span className="min-w-0 text-base text-gray-800 wrap-break-word">{ss.nom}</span>
                  <span className={`text-sm ${ops.length > 0 ? 'text-gray-600' : 'font-medium text-gray-800'}`}>
                    {ops.length > 0 ? `${ops.length} ${t.workshop.a4.stratLinkedLabel}` : t.workshop.a4.coverageSOCreate}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {editable ? (
        <button onClick={save} disabled={saving} className="btn-primary w-full text-base py-3 sm:w-auto">
          {saving ? t.workshop.saving : t.workshop.saveNext}
        </button>
      ) : (
        // Lecture seule : navigation de consultation, sans sauvegarde ni avancement de l'analyse.
        <BoutonConsultation onClick={() => router.push(`/analyses/${analyseId}/atelier/5${flashMode ? '?mode=flash' : ''}`)} className="btn-primary w-full text-base py-3 sm:w-auto">
          {t.workshop.nextReadOnly}
        </BoutonConsultation>
      )}

      </ZoneEdition>

      {pendingDelete && (
        <ConfirmDialog
          message={pendingDelete.msg}
          onConfirm={() => { pendingDelete.action(); setPendingDelete(null) }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  )
}
