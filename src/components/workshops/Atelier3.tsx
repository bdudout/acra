'use client'

/**
 * Atelier3 — Scénarios stratégiques (EBIOS RM Workshop 3)
 *
 * Analyses the attack paths through the organisation's ecosystem:
 *  - Parties prenantes : third-party stakeholders (suppliers, partners, clients…)
 *    with dependency level and cyber exposure score
 *  - Scénarios stratégiques : high-level attack paths linking a SR/OV couple
 *    to a business value via a stakeholder, with gravité and likelihood scores
 *  - Mesures écosystème : security measures for at-risk stakeholders,
 *    selectable from the active security framework (ISO 27001, NIST CSF, etc.)
 *
 * Auto-saves via `useAutoSave`. Scenario suggestions are generated from
 * `SCENARIOS_STRATEGIQUES_EXEMPLES` filtered by DICT criteria.
 *
 * Props:
 *  - analyseId   : Prisma cuid of the parent Analyse
 *  - initialData : { partiesPrenantes, scenariosStrategiques } from DB
 *  - analyse     : parent Analyse (used for referentiel and source names)
 */

import PartyTierLink from '@/components/PartyTierLink'
import { AlertTriangle, CheckCircle2, ClipboardList, Handshake, Plus, ShieldCheck } from 'lucide-react'
import { useMemo, useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import AutocompleteInput from '@/components/AutocompleteInput'
import { uid } from '@/lib/uid'
import ConfirmDialog from '@/components/ConfirmDialog'
import BrouillonAtelier from '@/components/BrouillonAtelier'
import ZoneEdition, { BoutonConsultation } from '@/components/workshops/ZoneEdition'
import { BlocRepliable, BoutonSupprimer, VerbeDepliage } from '@/components/workshops/ElementsAtelier'
import { OngletsAtelier } from '@/components/workshops/CommunAteliers'
import AutoSaveBadge from '@/components/AutoSaveBadge'
import { enregistrerAtelier } from '@/lib/atelier-save'
import { useAutoSave } from '@/lib/useAutoSave'
import { useAddedFeedback } from '@/lib/useAddedFeedback'
import { useEbiosData } from '@/lib/i18n/use-ebios-data'
import { resolveExemples } from '@/lib/exemples-ateliers'
import { rankExemples } from '@/lib/exemples-context'
import { sousSecteursOf } from '@/lib/sous-secteurs'
import { patternsOf } from '@/lib/patterns-archi'
import { withSectorExemples } from '@/lib/exemples-sectoriels'
import PertinenceBadge from '@/components/workshops/PertinenceBadge'
import { PRIORITES_MESURE, comparePriorite, measuresApplyingTo } from '@/lib/ecosystem-measures'
import { CONTRACTUAL_CLAUSE_KEYS, contractualClauseMeasure, isContractualMeasure, groupMeasuresByPartiePrenante } from '@/lib/ecosystem-contractual-clauses'
import { defaultExemplesFor, type ExemplesTranslations } from '@/lib/exemples-defaults'
import { getRiskTier, niveauxAffiches, scoreMaximal, type RiskTier, type ScaleConfig } from '@/lib/risk-scale'
import FrameworkControlsPanel from '@/components/FrameworkControlsPanel'
import EcosystemRadar from '@/components/EcosystemRadar'
import { menace as menaceOf, zoneOf, type EcosystemZone } from '@/lib/ecosystem-radar'
import { resolveEchelles, maxValeur, nomNiveau, type EchellesEcosysteme } from '@/lib/ecosystem-echelles'
import { graviteHeritee, risqueSurevaluation, valeursMetierConcernees } from '@/lib/ebios-gravite'
import { FRAMEWORK_META, type FrameworkControl, type FrameworkId } from '@/lib/frameworks-data'

interface Props {
  analyseId: string
  initialData?: { partiesPrenantes: any[]; scenariosStrategiques: any[] }
  analyse: any
  /** Mode « Flash » (Club EBIOS) — parcours rapide guidé, propage le flag */
  flashMode?: boolean
  /** Édition autorisée (faux = analyse gelée/validée → lecture seule, pas d'auto-save). */
  editable?: boolean
  /** Échelle configurée (4 ou 5 niveaux) : curseurs, libellés et score maximal. */
  scaleConfig?: ScaleConfig | null
}

// uid() centralisé dans @/lib/uid (audit R05)

// Couleur par zone de dangerosité (statique, 3 zones : danger=orange, contrôle=jaune, veille=vert).
const ZONE_COLOR: Record<EcosystemZone, { color: string; dot: string }> = {
  danger:   { color: 'text-orange-700', dot: 'bg-orange-500' },
  controle: { color: 'text-yellow-700', dot: 'bg-yellow-500' },
  veille:   { color: 'text-green-700',  dot: 'bg-green-500' },
}

/**
 * Valeurs dérivées d'une partie prenante (méthode Club EBIOS) :
 *   exposition = dépendance × pénétration · fiabilité = maturité × confiance
 *   menace     = exposition / fiabilité   → zone.
 * Tolère les anciens objets (sans sous-critères) via des défauts.
 */
function ppDerived(p: any) {
  const dependance  = Number(p?.dependance  ?? 2)
  const penetration = Number(p?.penetration ?? 2)
  const maturite    = Number(p?.maturite    ?? 3)
  const confiance   = Number(p?.confiance   ?? 3)
  const exposition  = dependance * penetration
  const fiabilite   = maturite * confiance
  const m           = menaceOf(exposition, fiabilite)
  return { dependance, penetration, maturite, confiance, exposition, fiabilite, menace: m, zone: zoneOf(m) }
}

// Curseur d'un sous-critère sur son échelle (1..max, pas fin) ; affiche le nom du niveau.
function CritereSlider({ label, value, max, levelName, accent, onChange }: {
  label: string; value: number; max: number; levelName: string; accent: string; onChange: (v: number) => void
}) {
  return (
    <div>
      <div className="mb-0.5 text-sm text-gray-600">
        {label} : <span className="font-medium text-gray-800">{levelName}</span>
        <span> ({Number(value).toFixed(1)})</span>
      </div>
      <input type="range" min={1} max={max} step={0.1} value={value} aria-label={label} aria-valuetext={`${levelName} (${Number(value).toFixed(1)})`}
        onChange={e => onChange(parseFloat(e.target.value))}
        className={`w-full ${accent}`} />
    </div>
  )
}

const NIVEAU_RISQUE_COLOR: Record<RiskTier, string> = {
  critique: 'bg-red-100 text-red-700 border-red-200',
  eleve:    'bg-orange-100 text-orange-700 border-orange-200',
  modere:   'bg-yellow-100 text-yellow-700 border-yellow-200',
  faible:   'bg-green-100 text-green-700 border-green-200',
}
function getNiveauRisqueColor(score: number) {
  return NIVEAU_RISQUE_COLOR[getRiskTier(score)]
}

export default function Atelier3({ analyseId, initialData, analyse, flashMode, editable = true, scaleConfig }: Props) {
  const router = useRouter()
  const { t, locale } = useTranslation()
  const { NIVEAUX_VRAISEMBLANCE: NIVEAUX_VRAISEMBLANCE_LIVRES, NIVEAUX_GRAVITE: NIVEAUX_GRAVITE_LIVRES, SOUS_SECTEURS } = useEbiosData()
  const trNiveau = (l: string) => (t.scaleDefaults as Record<string, string>)[l] ?? l
  const scoreMax = scoreMaximal(scaleConfig)
  const NIVEAUX_GRAVITE = niveauxAffiches(NIVEAUX_GRAVITE_LIVRES, scaleConfig, 'echelleGravite', trNiveau)
  const NIVEAUX_VRAISEMBLANCE = niveauxAffiches(NIVEAUX_VRAISEMBLANCE_LIVRES, scaleConfig, 'echelleVraisemblance', trNiveau)
  const sousSecteurLabel = SOUS_SECTEURS.find((s: { id: string }) => s.id === analyse?.sousSecteur)?.label ?? null

  const nombre = (v: number, d: number) => v.toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d })
  const NIVEAU_LABEL: Record<RiskTier, string> = {
    critique: t.workshop.a3.riskCritique, eleve: t.workshop.a3.riskEleve, modere: t.workshop.a3.riskModere, faible: t.workshop.a3.riskFaible,
  }

  // Translated arrays (re-derived on locale change)
  const TYPES_PP = [
    { value: 'FOURNISSEUR',          label: t.workshop.a3.ppTypes.FOURNISSEUR },
    { value: 'CLIENT',               label: t.workshop.a3.ppTypes.CLIENT },
    { value: 'PARTENAIRE',           label: t.workshop.a3.ppTypes.PARTENAIRE },
    { value: 'PRESTATAIRE',          label: t.workshop.a3.ppTypes.PRESTATAIRE },
    { value: 'ORGANISME_REGULATION', label: t.workshop.a3.ppTypes.ORGANISME_REGULATION },
    { value: 'AUTRE',                label: t.workshop.a3.ppTypes.AUTRE },
  ]
  const MESURES_ECOSYSTEME_TYPES: string[] = t.workshop.a3.measTypesList as unknown as string[]

  function getZoneLabel(zone: EcosystemZone) {
    return { label: t.workshop.a3.zoneLabels[zone], ...ZONE_COLOR[zone] }
  }

  // Exemples : override organisation si présent, sinon défauts (ebios-data)
  const [exOverride, setExOverride] = useState<Record<string, any[]>>({})
  // Échelles de cotation des 4 sous-critères (configurables) — défauts si non personnalisées.
  const [echelles, setEchelles] = useState<EchellesEcosysteme>(() => resolveEchelles(null))
  // Noms de tiers déjà connus (autres analyses) → auto-complétion à la saisie (issue #46)
  // Identités de tiers autorisées pour l'organisation (rattachement facultatif d'une partie prenante ; scores inchangés).
  const [tierIdentities, setTierIdentities] = useState<{ id: string; nom: string; lei: string | null; aliases: string[] }[]>([])
  const [knownTierNames, setKnownTierNames] = useState<string[]>([])
  useEffect(() => {
    fetch('/api/admin/organization-config').then(r => r.ok ? r.json() : null).then(d => {
      if (d?.exemplesAteliers && typeof d.exemplesAteliers === 'object' && !Array.isArray(d.exemplesAteliers)) setExOverride(d.exemplesAteliers)
      setEchelles(resolveEchelles(d?.echellesEcosysteme))
    }).catch(() => {})
    fetch('/api/tier-registry').then(r => r.ok ? r.json() : null).then(d => {
      if (Array.isArray(d?.tiers)) setTierIdentities(d.tiers.map((x: { id: string; nom: string; lei: string | null; aliases?: string[] }) => ({ id: x.id, nom: x.nom, lei: x.lei ?? null, aliases: x.aliases ?? [] })))
    }).catch(() => {})
    fetch('/api/tiers/names').then(r => r.ok ? r.json() : null).then(d => {
      if (Array.isArray(d?.noms)) setKnownTierNames(d.noms)
    }).catch(() => {})
  }, [])
  const tEx = t as unknown as ExemplesTranslations
  const ppExamples = useMemo(() => resolveExemples(exOverride.partiesPrenantes, defaultExemplesFor('partiesPrenantes', tEx, locale)) as any[], [t, exOverride]) // eslint-disable-line react-hooks/exhaustive-deps
  // Parties prenantes sectorielles (ex. autorités santé ANS/CERT Santé/ARS) en tête (issue #81)
  const ppExamplesSector = useMemo(
    () => withSectorExemples(ppExamples, analyse?.secteur, 'partiesPrenantes', locale, sousSecteursOf(analyse), patternsOf(analyse)) as any[],
    [ppExamples, analyse?.secteur, sousSecteurLabel, locale] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const scExamples = useMemo(() => resolveExemples(exOverride.scenariosStrategiques, defaultExemplesFor('scenariosStrategiques', tEx, locale)) as any[], [t, exOverride]) // eslint-disable-line react-hooks/exhaustive-deps
  // Exemples contextuels : scénarios stratégiques sectoriels remontés en tête
  const scExamplesRanked = useMemo(
    () => rankExemples(withSectorExemples(scExamples, analyse?.secteur, 'scenariosStrategiques', locale, sousSecteursOf(analyse), patternsOf(analyse)), { secteur: analyse?.secteur, sousSecteur: sousSecteurLabel }),
    [scExamples, analyse?.secteur, sousSecteurLabel, locale]
  )
  const meExamplesBase = useMemo(() => resolveExemples(exOverride.mesuresEcosysteme, defaultExemplesFor('mesuresEcosysteme', tEx, locale)) as any[], [t, exOverride]) // eslint-disable-line react-hooks/exhaustive-deps
  // Mesures d'écosystème sectorielles (contrats des éditeurs/hébergeurs, conventions d'interconnexion…) en tête
  const meExamples = useMemo(
    () => withSectorExemples(meExamplesBase, analyse?.secteur, 'mesuresEcosysteme', locale, sousSecteursOf(analyse), patternsOf(analyse)) as any[],
    [meExamplesBase, analyse?.secteur, analyse?.sousSecteur, analyse?.sousSecteurs, locale],
  )

  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<{ msg: string; action: () => void } | null>(null)
  const [tab, setTab] = useState<'pp' | 'scenarios' | 'mesures'>('pp')
  // Partie prenante mise en évidence après un clic sur le radar (surlignage temporaire)
  const [highlightPP, setHighlightPP] = useState<string | null>(null)
  // PP survolée sur le radar → surlignage temporaire de la ligne du tableau
  const [hoverPP, setHoverPP] = useState<string | null>(null)
  // Fiches de parties prenantes dépliées (repliées au départ, contenu toujours monté)
  const [openPP, setOpenPP] = useState<Set<string>>(() => new Set())
  const togglePP = (id: string) => setOpenPP(prev => { const n = new Set(prev); if (!n.delete(id)) n.add(id); return n })

  // Clic sur un point du radar → défile vers la carte de la PP et la surligne brièvement
  function focusPartiePrenante(id: string) {
    setTab('pp')
    setOpenPP(prev => new Set(prev).add(id))
    setHighlightPP(id)
    requestAnimationFrame(() => {
      document.getElementById(`pp-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    window.setTimeout(() => setHighlightPP(prev => (prev === id ? null : prev)), 2000)
  }

  // Arrivée depuis le radar de la synthèse (lien « Modifier les tiers ») avec un hash
  // #pp-<id> → défile et surligne le tiers concerné.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const m = window.location.hash.match(/^#pp-(.+)$/)
    if (!m) return
    const tid = window.setTimeout(() => focusPartiePrenante(decodeURIComponent(m[1])), 350)
    return () => window.clearTimeout(tid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { flash: flashMesEco, isAdded: isMesEcoAdded } = useAddedFeedback()

  // ── Auto-save (defined after state declarations below) ───────────────────
  // Composer de l'onglet « Mesures » (référentiel + manuel + clauses contractuelles)
  const [composerScenarioId, setComposerScenarioId] = useState('')
  const [composerPP, setComposerPP] = useState('')
  const [composerManual, setComposerManual] = useState('')
  const [groupByPP, setGroupByPP] = useState(false)

  // Chaque PP reçoit une clé stable (cle) — générée si absente (legacy) — pour relier
  // les PP connexes (rangs 2/3) indépendamment de l'id DB régénéré à chaque sauvegarde.
  const [parties, setParties] = useState<any[]>(() =>
    (initialData?.partiesPrenantes || []).map((p: any) => ({ ...p, cle: p.cle || uid(), rang: p.rang || 1 })))
  // Reconstruire coupleLabel depuis sourceRisqueId + objectifVise au chargement depuis DB
  // (coupleLabel est un champ UI-only non persisté en base)
  const [scenarios, setScenarios] = useState<any[]>(() => {
    const allSR = analyse?.sourcesRisque?.filter((s: any) => s.retenu) || []
    return (initialData?.scenariosStrategiques || []).map((s: any) => {
      if (!s.coupleLabel && s.sourceRisqueId && s.objectifVise) {
        const sr = allSR.find((x: any) => x.id === s.sourceRisqueId)
        if (sr) return { ...s, coupleLabel: `${sr.nom} → ${s.objectifVise}` }
      }
      return s
    })
  })
  const [expanded, setExpanded] = useState<string | null>(null)
  // Garde-fou : chaque scénario stratégique doit être rattaché à ≥1 événement redouté
  // avant de passer aux mesures de l'écosystème (recette).
  const [erGateWarning, setErGateWarning] = useState(false)
  function goToMesures() {
    const sansEr = scenarios.filter(s => erIdsOf(s).length === 0)
    if (sansEr.length > 0) {
      setErGateWarning(true)
      setExpanded(sansEr[0].id) // le champ à compléter est visible
      window.scrollTo({ top: 0, behavior: 'auto' })
      return
    }
    setErGateWarning(false)
    setTab('mesures')
  }

  // ── Auto-save ─────────────────────────────────────────────────────────────
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const autoSaveData = useMemo(() => ({ partiesPrenantes: parties, scenariosStrategiques: scenarios }), [parties, scenarios])
  const revisionRef = useRef<number>(Number(analyse?.revisionAtelier3 ?? 0))
  const { status: autoStatus, lastSaved, error: autoError, saveNow } = useAutoSave(
    autoSaveData,
    // Verrou optimiste (T9) : un autre éditeur a enregistré cet atelier → 409, rien n'est écrasé.
    (data, depart) => enregistrerAtelier(analyseId, 3, data, revisionRef, { conflit: t.apiErrors.CONFLIT_EDITION, echec: t.brouillonAtelier.reprise }, depart),
    { delay: 1500, disabled: !editable }
  )

  // Récupérer les couples SR/OV depuis l'analyse si disponibles
  const sourcesRisque: any[] = analyse?.sourcesRisque?.filter((s: any) => s.retenu) || []
  const couplesDisponibles = sourcesRisque.flatMap((sr: any) =>
    (sr.objectifsVises || []).map((ov: any) => ({
      id: `${sr.id}-${ov.id}`,
      label: `${sr.nom} → ${ov.nom}`,
      priorite: ov.priorite || 'P2',
      srId: sr.id,
      srNom: sr.nom,
      ovNom: ov.nom,
    }))
  )

  // Événements redoutés disponibles depuis l'atelier 1
  const evenementsRedoutes: any[] = analyse?.cadrage?.evenementsRedoutes || []
  const valeursMetier: any[] = analyse?.cadrage?.valeursMetier || []
  const vmLabel = (id: string) => valeursMetier.find((v: any) => v.id === id)?.nom || id
  // Liste d'ids ER liés à un scénario (nouveau champ ; repli sur l'ancien ref unique)
  const erIdsOf = (s: any): string[] =>
    Array.isArray(s.evenementsRedoutesIds) ? s.evenementsRedoutesIds
    : (s.evenementRedouteRef ? [s.evenementRedouteRef] : [])

  function addPP(exemple?: any, parent?: any) {
    const dependance  = exemple?.dependance  ?? 2
    const penetration = exemple?.penetration ?? 2
    const maturite    = exemple?.maturite    ?? 3
    const confiance   = exemple?.confiance   ?? 3
    const id = uid()
    const nouvelle = {
      id,
      cle: uid(),
      nom: exemple?.nom || '',
      type: exemple?.type || (parent ? parent.type : 'PRESTATAIRE'),
      description: exemple?.description || '',
      dependance, penetration, maturite, confiance,
      exposition: dependance * penetration, // dérivé (1-N²)
      fiabilite:  maturite * confiance,      // dérivé (1-N²)
      critique:   !!exemple?.critique,
      // PP connexe (rang 2/3) si créée depuis une PP parente.
      rang:       parent ? Math.min(3, (parent.rang || 1) + 1) : 1,
      parentCle:  parent ? parent.cle : undefined,
    }
    // Insère une PP connexe juste après sa parente (regroupement visuel).
    setParties(prev => {
      if (!parent) return [...prev, nouvelle]
      const i = prev.findIndex(x => x.id === parent.id)
      if (i < 0) return [...prev, nouvelle]
      return [...prev.slice(0, i + 1), nouvelle, ...prev.slice(i + 1)]
    })
    // Fiche vierge : ouverte pour la saisie. Exemple prérempli : reste repliée, on peut en choisir plusieurs de suite.
    if (!exemple) setOpenPP(prev => new Set(prev).add(id))
  }

  function updatePP(id: string, field: string, value: any) {
    setParties(prev => prev.map(p => {
      if (p.id !== id) return p
      const up = { ...p, [field]: value }
      // Recalcule les dérivés depuis les 4 sous-critères.
      up.exposition = (Number(up.dependance) || 2) * (Number(up.penetration) || 2)
      up.fiabilite  = (Number(up.maturite) || 3)   * (Number(up.confiance) || 3)
      return up
    }))
  }

  function addScenario(exemple?: any) {
    const id = uid()
    const vr = exemple?.vraisemblanceDefaut ?? 2
    const gr = exemple?.graviteDefaut ?? 3
    const defaultCouple = couplesDisponibles[0]
    const defaultEr = evenementsRedoutes[0]
    setScenarios(prev => [{
      id,
      nom: exemple?.nom || '',
      sourceRisqueId: exemple?.sourceRisqueId || defaultCouple?.srId || '',
      objectifVise:   exemple?.objectifVise   || defaultCouple?.ovNom || '',
      coupleLabel:    exemple?.coupleLabel    || defaultCouple?.label || '',
      description: exemple?.description || '',
      // Lien ER id-based (fiche Club EBIOS) ; pas d'auto-lien à la création :
      // l'analyste relie les ER de l'objectif visé → la gravité s'hérite alors.
      evenementRedouteRef: exemple?.evenementRedouteRef || '',
      evenementsRedoutesIds: Array.isArray(exemple?.evenementsRedoutesIds) ? exemple.evenementsRedoutesIds : [],
      cheminAttaque: [],
      mesuresEcosysteme: [],
      vraisemblance: vr, gravite: gr, niveauRisque: vr * gr, retenu: true,
    }, ...prev])
    setExpanded(id)
    // Passer automatiquement à l'onglet scénarios si on était ailleurs
    setTab('scenarios')
  }

  function updateScenario(id: string, field: string, value: any) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== id) return s
      const up = { ...s, [field]: value }
      if (field === 'vraisemblance' || field === 'gravite') {
        up.niveauRisque = up.vraisemblance * up.gravite
      }
      // Héritage de gravité (fiche Club EBIOS A3) : quand les ER liés changent,
      // la gravité = max des gravités des ER liés (sinon on garde la valeur courante).
      if (field === 'evenementsRedoutesIds') {
        const ids: string[] = Array.isArray(value) ? value : []
        up.evenementRedouteRef = ids[0] || '' // garde l'ancien champ synchronisé (ER primaire)
        if (ids.length > 0) {
          up.gravite = graviteHeritee(ids, evenementsRedoutes, up.gravite, NIVEAUX_GRAVITE.length)
          up.niveauRisque = up.vraisemblance * up.gravite
        }
      }
      // Si on choisit un couple SR/OV, pré-remplir sourceRisqueId et objectifVise
      if (field === 'coupleLabel') {
        const couple = couplesDisponibles.find(c => c.label === value)
        if (couple) {
          up.sourceRisqueId = couple.srId
          up.objectifVise = couple.ovNom
        }
      }
      return up
    }))
  }

  // Coche/décoche un ER lié à un scénario (multi-sélection → héritage du max)
  function toggleEr(scenarioId: string, erId: string) {
    const sc = scenarios.find(s => s.id === scenarioId)
    const current = erIdsOf(sc)
    const next = current.includes(erId) ? current.filter(x => x !== erId) : [...current, erId]
    updateScenario(scenarioId, 'evenementsRedoutesIds', next)
  }

  // Garde-fou anti-surévaluation : scinder un SS en un scénario par valeur métier ciblée,
  // chacun héritant de la gravité (max) de SES ER. Évite de retenir un max trop élevé.
  function scinderScenario(id: string) {
    const sc = scenarios.find(s => s.id === id)
    if (!sc) return
    const ids = erIdsOf(sc)
    const byVm = new Map<string, string[]>()
    for (const er of evenementsRedoutes) {
      if (ids.includes(er.id) && er.valeurMetierId) {
        if (!byVm.has(er.valeurMetierId)) byVm.set(er.valeurMetierId, [])
        byVm.get(er.valeurMetierId)!.push(er.id)
      }
    }
    if (byVm.size < 2) return
    const fragments = [...byVm.entries()].map(([vmId, erIds]) => {
      const g = graviteHeritee(erIds, evenementsRedoutes, sc.gravite, NIVEAUX_GRAVITE.length)
      return {
        ...sc, id: uid(),
        nom: `${sc.nom} — ${vmLabel(vmId)}`,
        evenementsRedoutesIds: erIds,
        evenementRedouteRef: erIds[0] || '',
        gravite: g, niveauRisque: sc.vraisemblance * g,
      }
    })
    setScenarios(prev => prev.flatMap(s => (s.id === id ? fragments : [s])))
    setExpanded(fragments[0]?.id ?? null)
  }

  function addMesureEcosysteme(scenarioId: string, ppNom?: string, mesure?: string) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== scenarioId) return s
      return {
        ...s,
        mesuresEcosysteme: [
          ...(s.mesuresEcosysteme || []),
          { id: uid(), partiePrenante: ppNom || '', mesure: mesure || '', description: '', priorite: 'P2', type: 'ORGANISATIONNELLE', statut: 'A_FAIRE' },
        ],
      }
    }))
  }

  function addMesureEcosystemeISO27001(scenarioId: string, controle: FrameworkControl, ppNom?: string) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== scenarioId) return s
      return {
        ...s,
        mesuresEcosysteme: [
          ...(s.mesuresEcosysteme || []),
          {
            id: uid(),
            partiePrenante: ppNom || '',
            mesure: `[${controle.ref}] ${controle.nom}`,
            description: controle.description || '',
            priorite: 'P2',
            type: controle.type === 'HUMAINE'       ? 'ORGANISATIONNELLE'
                : controle.type === 'PHYSIQUE'       ? 'ORGANISATIONNELLE'
                : controle.type === 'TECHNOLOGIQUE'  ? 'TECHNIQUE'
                : controle.type,
            statut: 'A_FAIRE',
          },
        ],
      }
    }))
  }

  /** Ajoute une clause contractuelle (RGPD, PAS, SLA…) taguée au prestataire. */
  function addMesureContractuelle(scenarioId: string, ppNom: string, clauseKey: string) {
    const label = (t.workshop.a3.measClauses as Record<string, string>)[clauseKey]
    const desc  = (t.workshop.a3.measClauseDescs as Record<string, string>)[clauseKey]
    const skeleton = contractualClauseMeasure(t.workshop.a3.measClauseTag, label, ppNom, desc)
    setScenarios(prev => prev.map(s => {
      if (s.id !== scenarioId) return s
      return { ...s, mesuresEcosysteme: [...(s.mesuresEcosysteme || []), { id: uid(), ...skeleton }] }
    }))
  }

  function updateMesure(scenarioId: string, mesureId: string, field: string, value: string) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== scenarioId) return s
      return {
        ...s,
        mesuresEcosysteme: s.mesuresEcosysteme.map((m: any) => m.id === mesureId ? { ...m, [field]: value } : m),
      }
    }))
  }

  // Met à jour une mesure d'écosystème PARTOUT où elle vit (vue consolidée : on ne
  // connaît pas le scénario propriétaire, la mesure peut être mutualisée).
  function updateMesureEcoAny(mesureId: string, field: string, value: string) {
    setScenarios(prev => prev.map(s => ({
      ...s,
      mesuresEcosysteme: (s.mesuresEcosysteme || []).map((m: any) => m.id === mesureId ? { ...m, [field]: value } : m),
    })))
  }

  /** Mutualise/retire une mesure vers un autre scénario stratégique (issue #2). */
  function toggleMesureScenario(scenarioId: string, mesureId: string, targetScenarioId: string) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== scenarioId) return s
      return {
        ...s,
        mesuresEcosysteme: s.mesuresEcosysteme.map((m: any) => {
          if (m.id !== mesureId) return m
          const ids: string[] = Array.isArray(m.scenarioIds) ? m.scenarioIds : []
          return { ...m, scenarioIds: ids.includes(targetScenarioId) ? ids.filter(x => x !== targetScenarioId) : [...ids, targetScenarioId] }
        }),
      }
    }))
  }

  function removeMesure(scenarioId: string, mesureId: string) {
    setScenarios(prev => prev.map(s => {
      if (s.id !== scenarioId) return s
      return { ...s, mesuresEcosysteme: s.mesuresEcosysteme.filter((m: any) => m.id !== mesureId) }
    }))
  }

  async function save() {
    setSaving(true)
    await saveNow()
    // Recette n° 14 : seul ce bouton fait avancer l'analyse (jamais la sauvegarde automatique).
    await fetch(`/api/analyses/${analyseId}/workshop/3`, { method: 'POST' }).catch(() => null)
    setSaving(false)
    router.push(`/analyses/${analyseId}/atelier/4${flashMode ? '?mode=flash' : ''}`)
  }

  const retained = scenarios.filter(s => s.retenu)

  // Zones de dangerosité (FM5)
  // Source de vérité UNIQUE : on redérive exposition/fiabilité/menace/zone depuis les
  // 4 sous-critères à chaque rendu, pour la cartographie ET le tableau des 3 zones.
  // Évite qu'un `exposition`/`fiabilite` stocké (issu du chargement/seed) reste figé
  // et que la carte ne se mette pas à jour quand on bouge les curseurs (recette).
  const ppLive = parties.map(p => ({ ...p, ...ppDerived(p) }))
  const ppByZone: Record<EcosystemZone, any[]> = {
    danger:   ppLive.filter(p => p.zone === 'danger'),
    controle: ppLive.filter(p => p.zone === 'controle'),
    veille:   ppLive.filter(p => p.zone === 'veille'),
  }
  // Métadonnées d'affichage des 3 zones de dangerosité (cartographie FM5).
  const ZONE_INFO: Record<EcosystemZone, { title: string; desc: string }> = {
    danger:   { title: t.workshop.a3.zoneDangerTitle,   desc: t.workshop.a3.zoneDangerDesc },
    controle: { title: t.workshop.a3.zoneControleTitle, desc: t.workshop.a3.zoneControleDesc },
    veille:   { title: t.workshop.a3.zoneVeilleTitle,   desc: t.workshop.a3.zoneVeilleDesc },
  }
  const ZONE_ORDER: EcosystemZone[] = ['danger', 'controle', 'veille']
  // Libellés/échelles des 4 sous-critères (échelle configurable).
  const CRIT_META = [
    { key: 'dependance',  label: t.workshop.a3.ppDependanceLabel,  accent: 'accent-ebios-600', echelle: echelles.dependance },
    { key: 'penetration', label: t.workshop.a3.ppPenetrationLabel, accent: 'accent-ebios-600', echelle: echelles.penetration },
    { key: 'maturite',    label: t.workshop.a3.ppMaturiteLabel,    accent: 'accent-green-600', echelle: echelles.maturite },
    { key: 'confiance',   label: t.workshop.a3.ppConfianceLabel,   accent: 'accent-green-600', echelle: echelles.confiance },
  ] as const

  const nomReferentiel = FRAMEWORK_META[analyse?.referentielMesures as FrameworkId]?.nom ?? t.workshop.a5.chooseRef
  const selectPriorite = (m: any, onChange: (v: string) => void) => (
    <select value={m.priorite || 'P2'} aria-label={t.workshop.a3.measPrioriteLabel} onChange={e => onChange(e.target.value)} className="input">
      {PRIORITES_MESURE.map(pr => <option key={pr} value={pr}>{t.workshop.a3.measPriorites[pr]}</option>)}
    </select>
  )
  const selectStatut = (m: any, onChange: (v: string) => void) => (
    <select value={m.statut || 'A_FAIRE'} aria-label={t.a11y.measureStatus} onChange={e => onChange(e.target.value)} className="input">
      <option value="A_FAIRE">{t.workshop.a3.statutFaire}</option>
      <option value="EN_COURS">{t.workshop.a3.statutEnCours}</option>
      <option value="REALISE">{t.workshop.a3.statutRealise}</option>
    </select>
  )
  /** Mesure de la vue consolidée : intitulé entier, puis rattachement, priorité et statut (empilés sur mobile). */
  const ligneMesure = (m: any, rattachement: string) => (
    <li key={m.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <p className="text-base text-gray-900 wrap-break-word">{m.mesure}</p>
        {m.description && <p className="mt-0.5 text-sm text-gray-600 wrap-break-word">{m.description}</p>}
        <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-gray-600">
          <span>{rattachement}</span>
          {isContractualMeasure(m) && <span className="font-medium text-gray-700">{t.workshop.a3.measTypeContractuelle}</span>}
          {m._mutualisee && <span className="font-medium text-gray-700">{t.workshop.a3.measMutualisee}</span>}
        </p>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 sm:w-96">
        {selectPriorite(m, v => updateMesureEcoAny(m.id, 'priorite', v))}
        {selectStatut(m, v => updateMesureEcoAny(m.id, 'statut', v))}
      </div>
    </li>
  )

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <AutoSaveBadge status={autoStatus} lastSaved={lastSaved} error={autoError} /><BrouillonAtelier analyseId={analyseId} num={3} actuel={autoSaveData} revision={Number(analyse?.revisionAtelier3 ?? 0)} />
        </div>
        <p className="text-base text-gray-700">{t.workshop.a3.desc}</p>
      </div>

      {/* Onglets */}
      <OngletsAtelier actif={tab} onChange={setTab} onglets={[
        { id: 'pp',        label: `${t.workshop.a3.tabEco} (${parties.length})`,    Icon: Handshake },
        { id: 'scenarios', label: `${t.workshop.a3.tabScen} (${scenarios.length})`, Icon: ClipboardList },
        { id: 'mesures',   label: t.workshop.a3.ecoMeasLabel,                       Icon: ShieldCheck },
      ]} />

      {/* BAL-KO-2 : lecture seule réelle (onglets hors zone) */}
      <ZoneEdition editable={editable}>
      {/* ── PARTIES PRENANTES ─────────────────────────────────────────────── */}
      {tab === 'pp' && (
        <div className="space-y-4">
          <p className="text-base text-gray-700">{t.workshop.a3.ppInfoText}</p>

          <div className="card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-gray-900">{t.workshop.a3.ppEvalTitle} ({parties.length})</h2>
              <button type="button" onClick={() => addPP()} className="btn-secondary min-h-11 text-sm">{t.workshop.a3.ppAddManual}</button>
            </div>
            {parties.length === 0 && (
              <p className="py-4 text-center text-base text-gray-600">{t.workshop.a3.ppEmpty}</p>
            )}
            {/* Auto-complétion des noms de tiers déjà saisis dans d'autres analyses */}
            <datalist id="acra-tiers-known">
              {knownTierNames.map(n => <option key={n} value={n} />)}
            </datalist>
            <div className="space-y-2">
              {parties.map(p => {
                const d = ppDerived(p)
                const { label, color, dot } = getZoneLabel(d.zone)
                const rang = p.rang || 1
                const ouvert = openPP.has(p.id)
                // Guide ANSSI : on n'approfondit (PP connexes) que les tiers critiques
                // ou en zone danger/contrôle, jusqu'au rang 3.
                const peutConnexe = (d.zone !== 'veille' || p.critique) && rang < 3
                return (
                  <div key={p.id} id={`pp-${p.id}`}
                    style={rang > 1 ? { marginLeft: (rang - 1) * 20 } : undefined}
                    className={`scroll-mt-28 rounded-lg border border-gray-200 transition-colors ${(highlightPP === p.id || hoverPP === p.id) ? 'bg-ebios-50 ring-2 ring-ebios-400' : 'bg-white'}`}>
                    <div className="flex items-center gap-1 pr-2">
                      <BoutonConsultation onClick={() => togglePP(p.id)} aria-expanded={ouvert} aria-controls={`pp-fiche-${p.id}`}
                        className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left">
                        <span className="min-w-0 flex-1 basis-48">
                          <span className="block font-medium text-gray-900 wrap-break-word">{p.nom || <em className="text-gray-600">{t.workshop.nameLabel}</em>}</span>
                          <span className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-gray-600">
                            <span>{TYPES_PP.find(x => x.value === p.type)?.label ?? t.workshop.a3.ppTypes.AUTRE}</span>
                            {rang > 1 && <span>{`${t.workshop.a3.rangBadge} ${rang}`}</span>}
                            {p.critique && <span><span className="text-amber-500" aria-hidden="true">★</span> {t.workshop.a3.ppCritiqueLabel}</span>}
                          </span>
                        </span>
                        <span className="w-36 shrink-0 text-sm">
                          <span className="flex items-center gap-1.5"><span className={`size-2.5 rounded-full ${dot}`} aria-hidden="true" /><span className={`font-semibold ${color}`}>{label}</span></span>
                          <span className="block text-gray-600">{t.workshop.a3.ppMenaceLabel} {nombre(d.menace, 2)}</span>
                        </span>
                        <VerbeDepliage ouvert={ouvert} />
                      </BoutonConsultation>
                      <BoutonSupprimer objet={p.nom || t.workshop.nameLabel} onClick={() => setPendingDelete({ msg: t.deleteDialog.pp, action: () => setParties(prev => prev.filter(x => x.id !== p.id)) })} />
                    </div>
                    <div id={`pp-fiche-${p.id}`} hidden={!ouvert} className="border-t border-gray-200 p-4">
                      <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="label" htmlFor={`pp-nom-${p.id}`}>{t.workshop.nameLabel}</label>
                          <input id={`pp-nom-${p.id}`} value={p.nom} onChange={e => updatePP(p.id, 'nom', e.target.value)}
                            list="acra-tiers-known" className="input" />
                        </div>
                        <div>
                          <label className="label" htmlFor={`pp-type-${p.id}`}>{t.workshop.typeLabel}</label>
                          <select id={`pp-type-${p.id}`} value={p.type} onChange={e => updatePP(p.id, 'type', e.target.value)} className="input">
                            {TYPES_PP.map(tp => <option key={tp.value} value={tp.value}>{tp.label}</option>)}
                          </select>
                        </div>
                        {/* Nom court : libellé affiché sur le radar (sinon réf T1, T2…). */}
                        <div className="sm:col-span-2">
                          <label className="label" htmlFor={`pp-court-${p.id}`}>{t.workshop.a3.ppNomCourtPlaceholder}</label>
                          <input id={`pp-court-${p.id}`} value={p.nomCourt ?? ''} onChange={e => updatePP(p.id, 'nomCourt', e.target.value.slice(0, 12))}
                            maxLength={12} className="input" />
                        </div>
                        <PartyTierLink name={p.nom} tierId={p.tierId} tiers={tierIdentities} disabled={editable === false} onChange={v => updatePP(p.id, 'tierId', v)} />
                      </div>
                      {/* Exposition = dépendance × pénétration · Fiabilité = maturité × confiance */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                        {CRIT_META.map(cm => (
                          <CritereSlider key={cm.key}
                            label={cm.label}
                            value={d[cm.key]}
                            max={maxValeur(cm.echelle)}
                            levelName={nomNiveau(cm.echelle, d[cm.key])}
                            accent={cm.accent}
                            onChange={v => updatePP(p.id, cm.key, v)} />
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-gray-200 pt-3 text-sm text-gray-600">
                        <span>{t.workshop.a3.ppExpLabel} <span className="font-semibold text-gray-800">{nombre(d.exposition, 1)}</span></span>
                        <span>{t.workshop.a3.ppFiabLabel} <span className="font-semibold text-gray-800">{nombre(d.fiabilite, 1)}</span></span>
                        <label className="flex min-h-9 cursor-pointer items-center gap-2 pointer-coarse:min-h-11">
                          <input type="checkbox" checked={!!p.critique} onChange={e => updatePP(p.id, 'critique', e.target.checked)}
                            className="size-4 accent-ebios-600" />
                          <span className={p.critique ? 'font-semibold text-gray-800' : ''}><span className="text-amber-500" aria-hidden="true">★</span> {t.workshop.a3.ppCritiqueLabel}</span>
                        </label>
                        {peutConnexe && (
                          <button type="button" onClick={() => addPP(undefined, p)}
                            className="min-h-9 text-left text-ebios-700 underline hover:text-ebios-800 pointer-coarse:min-h-11 dark:text-ebios-300">+ {t.workshop.a3.addConnexe} ({t.workshop.a3.rangBadge} {rang + 1})</button>
                        )}
                      </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <BlocRepliable titre={t.workshop.a3.ecoExTitle} ouvertParDefaut={parties.length === 0}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ppExamplesSector.map((p: any, i) => {
                const d = ppDerived(p)
                const { label, color, dot } = getZoneLabel(d.zone)
                const added = parties.some((x: any) => x.nom === p.nom)
                return (
                  <button key={i} type="button" onClick={() => { if (!added) addPP(p) }}
                    className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                      added ? 'cursor-default border-gray-200 bg-gray-50' : 'border-dashed border-gray-300 hover:border-ebios-400 hover:bg-ebios-50'
                    }`}>
                    {added && <span className="mb-1 block font-semibold text-green-700">{t.workshop.addedLabel}</span>}
                    {!added && <PertinenceBadge ex={p} className="text-sm mb-1" />}
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0 text-base font-medium text-gray-800">{p.nom}</span>
                      <span className="inline-flex shrink-0 items-center gap-1.5 pt-0.5"><span className={`size-2.5 rounded-full ${dot}`} aria-hidden="true" /><span className={`font-semibold ${color}`}>{label}</span></span>
                    </span>
                    <span className="mt-1 block text-gray-600">{t.workshop.a3.ppExpLabel} {nombre(d.exposition, 0)} · {t.workshop.a3.ppFiabLabel} {nombre(d.fiabilite, 0)} · {t.workshop.a3.ppMenaceLabel} {nombre(d.menace, 2)}</span>
                  </button>
                )
              })}
            </div>
          </BlocRepliable>

          {/* Radar de menace de l'écosystème (vue polaire) */}
          {parties.length > 0 && (
            <EcosystemRadar parties={ppLive} onSelect={focusPartiePrenante} echelles={echelles}
              onEditShortName={(id, v) => updatePP(id, 'nomCourt', v)} onHover={setHoverPP} />
          )}

          {/* Cartographie des zones de dangerosité FM5 */}
          {parties.length > 0 && (
            <div className="card p-5">
              <h2 className="mb-3 text-xl font-semibold text-gray-900">{t.workshop.a3.ppMapTitle}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {ZONE_ORDER.map(zone => {
                  const info = ZONE_INFO[zone]
                  return (
                    <section key={zone} className="rounded-lg border border-gray-200 p-3">
                      <h3 className="flex items-center gap-2 text-base font-semibold text-gray-900">
                        <span className={`size-3 shrink-0 rounded-full ${ZONE_COLOR[zone].dot}`} aria-hidden="true" /><span>{info.title}</span>
                      </h3>
                      <p className="mb-2 mt-1 text-sm text-gray-600">{info.desc}</p>
                      {ppByZone[zone].length === 0 ? <p className="text-sm text-gray-600">{t.workshop.a3.zoneEmpty}</p> :
                        <ul className="divide-y divide-gray-200 text-sm">
                          {ppByZone[zone].map(p => (
                            <li key={p.id} className="flex items-start justify-between gap-3 py-1.5">
                              <span className="min-w-0 text-gray-800 wrap-break-word">{p.nom}</span>
                              <span className="font-semibold tabular-nums text-gray-800">{nombre(p.menace, 2)}</span>
                            </li>
                          ))}
                        </ul>
                      }
                    </section>
                  )
                })}
              </div>
            </div>
          )}

          <BoutonConsultation onClick={() => setTab('scenarios')} className="btn-primary">{t.workshop.a3.ppNextBtn}</BoutonConsultation>
        </div>
      )}

      {/* ── SCÉNARIOS STRATÉGIQUES ───────────────────────────────────────── */}
      {tab === 'scenarios' && (
        <div className="space-y-4">
          <p className="text-base text-gray-700">{t.workshop.a3.scenDesc}</p>
          {couplesDisponibles.length === 0 && (
            <p className="flex items-start gap-2 text-base font-medium text-gray-800">
              <AlertTriangle size={18} className="mt-1 shrink-0 text-amber-600" aria-hidden="true" /> {t.workshop.a3.scenNoCouples}
            </p>
          )}
          {erGateWarning && (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10 px-4 py-3 text-base text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{t.workshop.a3.scenErRequired}</span>
            </div>
          )}

          <div className="card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-gray-900">{t.workshop.a3.scenTitle} ({scenarios.length})</h2>
              <button type="button" onClick={() => addScenario()} className="btn-secondary min-h-11 text-sm">{t.workshop.a3.scenAddBtn}</button>
            </div>

            {scenarios.length === 0 && (
              <p className="py-4 text-center text-base text-gray-600">
                {t.workshop.a3.scenEmpty}
              </p>
            )}

            <div className="space-y-3">
              {scenarios.map(s => (
                <div key={s.id} className={`border rounded-xl overflow-hidden ${
                  erGateWarning && erIdsOf(s).length === 0
                    ? 'border-amber-400 ring-1 ring-amber-300 dark:border-amber-500/60 dark:ring-amber-500/40'
                    : s.retenu ? 'border-gray-200' : 'border-dashed border-gray-300 bg-gray-50'
                }`}>
                  {/* Case à cocher et suppression à côté du bouton de dépliage, jamais dedans (axe nested-interactive). */}
                  <div className="flex items-center gap-1 pl-4 pr-2 hover:bg-gray-50">
                    <label className="flex min-h-11 shrink-0 items-center gap-2 pr-2 text-sm text-gray-700">
                      <input type="checkbox" checked={s.retenu}
                        onChange={e => updateScenario(s.id, 'retenu', e.target.checked)}
                        aria-label={`${t.workshop.retained} : ${s.nom || t.workshop.a3.scenNoTitle}`}
                        className="size-4 accent-ebios-600" />
                      <span className="hidden sm:inline" aria-hidden="true">{t.workshop.retained}</span>
                    </label>
                    <BoutonConsultation onClick={() => setExpanded(expanded === s.id ? null : s.id)} aria-expanded={expanded === s.id}
                      className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 py-3 text-left">
                      <span className="min-w-0 flex-1 basis-48">
                        <span className="block font-medium text-gray-900 wrap-break-word">{s.nom || <em className="text-gray-600">{t.workshop.a3.scenNoTitle}</em>}</span>
                        {s.coupleLabel && <span className="mt-0.5 block text-sm text-gray-600 wrap-break-word">{s.coupleLabel}</span>}
                      </span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-sm font-medium ${getNiveauRisqueColor(s.niveauRisque)}`}>
                        {t.workshop.a3.scenRiskBadge} {s.niveauRisque}/{scoreMax} — {NIVEAU_LABEL[getRiskTier(s.niveauRisque)]}
                      </span>
                      <VerbeDepliage ouvert={expanded === s.id} />
                    </BoutonConsultation>
                    <BoutonSupprimer objet={s.nom || t.workshop.a3.scenNoTitle} onClick={() => setPendingDelete({ msg: t.deleteDialog.scenStrat, action: () => setScenarios(prev => prev.filter(x => x.id !== s.id)) })} />
                  </div>

                  {expanded === s.id && (
                    <div className="space-y-5 border-t border-gray-200 p-4">
                      {/* Traçabilité vers Atelier 2 */}
                      <div>
                        <label className="label" htmlFor={`ss-couple-${s.id}`}>{t.workshop.a3.traceTitle}</label>
                        {couplesDisponibles.length > 0 ? (
                          <select id={`ss-couple-${s.id}`} value={s.coupleLabel || ''}
                            onChange={e => updateScenario(s.id, 'coupleLabel', e.target.value)}
                            className="input">
                            <option value="">{t.workshop.a3.selectCouplePh}</option>
                            {couplesDisponibles.map(c => (
                              <option key={c.id} value={c.label}>
                                {`${c.priorite === 'P1' ? '★ P1' : 'P2'} ${c.label}`}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <p className="text-sm text-gray-600">{t.workshop.a3.scenCompleteA2}</p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="label" htmlFor={`ss-nom-${s.id}`}>{t.workshop.nameLabel}</label>
                          <input value={s.nom} onChange={e => updateScenario(s.id, 'nom', e.target.value)}
                        id={`ss-nom-${s.id}`}
                            className="input" placeholder={t.ph.a3Scenario} />
                        </div>
                        <div>
                          <label className="label" htmlFor={`ss-ov-${s.id}`}>{t.workshop.a3.scenOVLabel}</label>
                          <input value={s.objectifVise} onChange={e => updateScenario(s.id, 'objectifVise', e.target.value)}
                        id={`ss-ov-${s.id}`}
                            className="input" placeholder={t.ph.a3Feared} />
                        </div>
                      </div>

                      {/* Lien vers Atelier 1 — ER (multi-sélection → gravité héritée = max, fiche Club EBIOS) */}
                      {evenementsRedoutes.length > 0 && (
                        <div>
                          <p className="label" id={`ss-er-${s.id}`}>{t.workshop.a3.erLinkLabel}</p>
                          <div role="group" aria-labelledby={`ss-er-${s.id}`} className="space-y-1 rounded-lg border border-gray-200 p-3">
                            {evenementsRedoutes.map((er: any) => {
                              const checked = erIdsOf(s).includes(er.id)
                              const g = er.graviteDefaut ?? er.gravite
                              return (
                                <label key={er.id} className="flex cursor-pointer items-start gap-2 py-1 text-base">
                                  <input type="checkbox" checked={checked}
                                    onChange={() => toggleEr(s.id, er.id)} className="mt-1 size-4 accent-ebios-600" />
                                  <span className="flex-1">{er.description}</span>
                                  {g != null && <span className="text-sm text-gray-600 shrink-0">{t.workshop.a3.scenGLabel} G{g}</span>}
                                </label>
                              )
                            })}
                          </div>
                          {erIdsOf(s).length > 0 && (
                            <p className="mt-1 text-sm text-gray-600">{t.workshop.a3.graviteHeriteeHint}</p>
                          )}
                          {risqueSurevaluation(erIdsOf(s), evenementsRedoutes) && (
                            <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                              <p className="font-medium">{t.workshop.a3.surevalTitle}</p>
                              <p className="mt-0.5">{t.workshop.a3.surevalDesc.replace('{vms}', valeursMetierConcernees(erIdsOf(s), evenementsRedoutes).map(vmLabel).join(', '))}</p>
                              <button type="button" onClick={() => scinderScenario(s.id)}
                                className="mt-1.5 min-h-9 text-left font-medium text-amber-900 underline pointer-coarse:min-h-11">{t.workshop.a3.scinderBtn}</button>
                            </div>
                          )}
                        </div>
                      )}

                      <div>
                        <label className="label" htmlFor={`ss-desc-${s.id}`}>{t.workshop.a3.attackPathLabel}</label>
                        <textarea value={s.description} onChange={e => updateScenario(s.id, 'description', e.target.value)}
                        id={`ss-desc-${s.id}`}
                          className="input field-sizing-content min-h-24 resize-y" rows={3}
                          placeholder={t.ph.a3Desc} />
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="label" htmlFor={`ss-vrais-${s.id}`}>{t.workshop.a3.vraisLabel} V{s.vraisemblance} — {NIVEAUX_VRAISEMBLANCE[s.vraisemblance - 1]?.label}</label>
                          <input type="range" min={1} max={NIVEAUX_GRAVITE.length} value={s.vraisemblance}
                          id={`ss-vrais-${s.id}`}
                            onChange={e => updateScenario(s.id, 'vraisemblance', parseInt(e.target.value))}
                            className="w-full accent-ebios-600" />
                          <p className="text-sm text-gray-600 mt-1">{NIVEAUX_VRAISEMBLANCE[s.vraisemblance - 1]?.description}</p>
                        </div>
                        <div>
                          <label className="label" htmlFor={`ss-grav-${s.id}`}>{t.workshop.a3.scenGLabel} G{s.gravite} — {NIVEAUX_GRAVITE[s.gravite - 1]?.label}{erIdsOf(s).length > 0 && <span className="ml-1 text-sm text-ebios-700 dark:text-ebios-300">({t.workshop.a3.graviteHeriteeBadge})</span>}</label>
                          <input type="range" min={1} max={NIVEAUX_GRAVITE.length} value={s.gravite}
                          id={`ss-grav-${s.id}`}
                            onChange={e => updateScenario(s.id, 'gravite', parseInt(e.target.value))}
                            className="w-full accent-ebios-600" />
                          <p className="text-sm text-gray-600 mt-1">{NIVEAUX_GRAVITE[s.gravite - 1]?.description}</p>
                        </div>
                      </div>
                      <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium border ${getNiveauRisqueColor(s.niveauRisque)}`}>
                        {t.workshop.a3.riskNiveauLabel} {s.niveauRisque}/{scoreMax} — {NIVEAU_LABEL[getRiskTier(s.niveauRisque)]}
                      </div>

                      {/* Mesures écosystème du scénario : la saisie d'abord, les propositions ensuite */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-gray-900">{t.workshop.a3.measEcoSectionLabel}</h3>
                          <button type="button" onClick={() => addMesureEcosysteme(s.id)} className="btn-secondary min-h-11 text-sm">{t.workshop.a3.measAddBtn}</button>
                        </div>
                        {(s.mesuresEcosysteme || []).map((m: any) => {
                          const ppKnown = parties.some((p: any) => p.nom === m.partiePrenante)
                          return (
                            <div key={m.id} className="space-y-2 rounded-lg border border-gray-200 p-3">
                              <div className="flex items-start gap-1">
                                <div className="min-w-0 flex-1">
                                  <AutocompleteInput field="mesure" lang={locale} value={m.mesure}
                                    onChange={v => updateMesure(s.id, m.id, 'mesure', v)}
                                    aria-label={t.workshop.a3.measPh} className="input w-full" placeholder={t.workshop.a3.measPh} />
                                </div>
                                <BoutonSupprimer objet={m.mesure || t.workshop.a3.measPh} onClick={() => setPendingDelete({ msg: t.deleteDialog.mesureEco, action: () => removeMesure(s.id, m.id) })} />
                              </div>
                              <input value={m.description || ''}
                                onChange={e => updateMesure(s.id, m.id, 'description', e.target.value)}
                                aria-label={t.workshop.a3.measDescPh} className="input" placeholder={t.workshop.a3.measDescPh} />
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                <select value={ppKnown ? m.partiePrenante : (m.partiePrenante ? '__legacy__' : '')}
                                  onChange={e => updateMesure(s.id, m.id, 'partiePrenante', e.target.value === '__legacy__' ? m.partiePrenante : e.target.value)}
                                  className="input" aria-label={t.workshop.a3.measPPPh}>
                                  <option value="">{t.workshop.a3.measPPPh}</option>
                                  {parties.map((p: any) => (
                                    <option key={p.id} value={p.nom}>{p.nom}</option>
                                  ))}
                                  {m.partiePrenante && !ppKnown && (
                                    <option value="__legacy__">{m.partiePrenante}</option>
                                  )}
                                </select>
                                {selectPriorite(m, v => updateMesure(s.id, m.id, 'priorite', v))}
                                {selectStatut(m, v => updateMesure(s.id, m.id, 'statut', v))}
                              </div>
                              {scenarios.length > 1 && (
                                <div className="flex flex-wrap items-center gap-2 text-sm">
                                  <span className="text-gray-600">{t.workshop.a3.measAlsoApply}</span>
                                  {scenarios.filter((sc: any) => sc.id !== s.id).map((sc: any) => {
                                    const on = Array.isArray(m.scenarioIds) && m.scenarioIds.includes(sc.id)
                                    return (
                                      <button key={sc.id} type="button" aria-pressed={on}
                                        onClick={() => toggleMesureScenario(s.id, m.id, sc.id)}
                                        className={`min-h-8 rounded-lg border px-2 py-1 text-left transition-colors pointer-coarse:min-h-11 ${
                                          on ? 'border-ebios-300 bg-ebios-100 font-medium text-ebios-800' : 'border-gray-300 bg-white text-gray-700 hover:border-ebios-400'
                                        }`}>
                                        {on ? '✓ ' : ''}{sc.nom || t.workshop.a3.scenNoTitle}
                                      </button>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          )
                        })}

                        <div className="flex flex-wrap gap-2">
                          {MESURES_ECOSYSTEME_TYPES.map((m, i) => {
                            const key = `mestype-${s.id}-${i}`
                            const added = isMesEcoAdded(key)
                            return (
                              <button key={i} type="button" onClick={() => { addMesureEcosysteme(s.id, '', m); flashMesEco(key) }}
                                className={`min-h-8 rounded-lg border px-2.5 py-1 text-left text-sm transition-colors pointer-coarse:min-h-11 ${
                                  added ? 'border-green-400 bg-green-50 text-green-700' : 'border-dashed border-gray-300 bg-white text-gray-700 hover:border-ebios-400 hover:bg-ebios-50'
                                }`}>
                                {added ? '✓' : '+'} {m}
                              </button>
                            )
                          })}
                        </div>

                        <BlocRepliable niveau={4} paresseux titre={`${t.workshop.a3.measComposerFrameworkToggle} — ${nomReferentiel}`}>
                          <p className="mb-2 text-sm text-gray-600">{t.workshop.a5.frameworkAddDesc}</p>
                          <FrameworkControlsPanel
                            frameworkId={analyse?.referentielMesures || 'ISO27001'}
                            customControles={analyse?.cadrage?.customControles}
                            onSelect={controle => addMesureEcosystemeISO27001(s.id, controle)}
                          />
                        </BlocRepliable>
                        <BlocRepliable niveau={4} titre={t.workshop.a3.measEcoExTitle}>
                          <p className="mb-2 text-sm text-gray-600">{t.workshop.a3.measEcoExInfo}</p>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {meExamples.map((ex, i) => {
                              const added = (s.mesuresEcosysteme || []).some((x: any) => x.mesure === ex.mesure)
                              return (
                                <button key={i} type="button"
                                  onClick={() => { if (!added) addMesureEcosysteme(s.id, '', ex.mesure) }}
                                  className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                                    added ? 'cursor-default border-gray-200 bg-gray-50' : 'border-dashed border-gray-300 bg-white hover:border-ebios-400 hover:bg-ebios-50'
                                  }`}>
                                  {added && <span className="mb-0.5 block font-semibold text-green-700">{t.workshop.addedLabel}</span>}
                                  {!added && <PertinenceBadge ex={ex} className="text-sm mb-0.5" />}
                                  <span className="block font-medium text-gray-800">{ex.mesure}</span>
                                  <span className="mt-0.5 block text-gray-600">
                                    {(t.actions.type as Record<string, string>)[ex.type] ?? ex.type} · {t.workshop.a3.measEcoExRef} {ex.iso27005}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        </BlocRepliable>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <p className="mt-4 text-base text-gray-700">
              <CheckCircle2 size={16} className="mr-1.5 inline align-[-0.15em] text-green-600" aria-hidden="true" />
              <strong>{retained.length}</strong> {t.workshop.a3.scenSummaryRetenu} {scenarios.length} {t.workshop.a3.scenSummaryTotal}
            </p>
          </div>

          {/* ── Propositions par critère DICT ─────────────────────────── */}
          <BlocRepliable titre={t.workshop.a3.scenExTitle} ouvertParDefaut={scenarios.length === 0}>
            <p className="mb-4 text-base text-gray-600">{t.workshop.a3.scenExInfo}</p>
            <div className="space-y-6">
              {(['D', 'I', 'C', 'T'] as const).map(critere => {
                const critLabels: Record<string, string> = {
                  D: t.workshop.a1.vmDictD,
                  I: t.workshop.a1.vmDictI,
                  C: t.workshop.a1.vmDictC,
                  T: t.workshop.a1.vmDictT,
                }
                const exemples = scExamplesRanked.filter(e => e.critere === critere)
                const alreadyHas = scenarios.some(s => s.nom && exemples.some(e => e.nom === s.nom))
                return (
                  <section key={critere}>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-gray-900">{critLabels[critere]}</h3>
                      {alreadyHas && <span className="text-sm font-medium text-green-700">✓ {t.workshop.a3.scenExCouvert}</span>}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {exemples.map((ex, i) => {
                        const alreadyAdded = scenarios.some(s => s.nom === ex.nom)
                        const score = ex.vraisemblanceDefaut * ex.graviteDefaut
                        return (
                          <button key={i} type="button"
                            onClick={() => !alreadyAdded && addScenario(ex)}
                            disabled={alreadyAdded}
                            className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                              alreadyAdded
                                ? 'cursor-not-allowed border-gray-200 bg-gray-50'
                                : 'cursor-pointer border-dashed border-gray-300 bg-white hover:border-ebios-400 hover:bg-ebios-50'
                            }`}>
                            {alreadyAdded
                              ? <span className="mb-1 block font-semibold text-green-700">{t.workshop.addedLabel}</span>
                              : <PertinenceBadge ex={ex} className="text-sm mb-1" />}
                            <span className="block text-base font-medium text-gray-800">{ex.nom}</span>
                            <span className="mt-1 block text-gray-600">{ex.description}</span>
                            <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-600">
                              <span>{t.workshop.a3.vraisLabel} V{ex.vraisemblanceDefaut}</span>
                              <span>{t.workshop.a3.scenGLabel} G{ex.graviteDefaut}</span>
                              <span className={`rounded-full border px-2 py-0.5 font-medium ${getNiveauRisqueColor(score)}`}>{score}/{scoreMax} — {NIVEAU_LABEL[getRiskTier(score)]}</span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </section>
                )
              })}
            </div>
          </BlocRepliable>

          <BoutonConsultation onClick={goToMesures} className="btn-primary w-full text-base py-3 sm:w-auto">
            {t.workshop.a3.nextMesures}
          </BoutonConsultation>
        </div>
      )}

      {/* ── MESURES ÉCOSYSTÈME (vue consolidée) ─────────────────────────── */}
      {tab === 'mesures' && (() => {
        const composerTarget = composerScenarioId || retained[0]?.id || ''
        // Toutes les mesures d'écosystème (dédupliquées par id), avec provenance scénario.
        const allEco: any[] = []
        const seenEco = new Set<string>()
        for (const s of scenarios) {
          for (const m of (s.mesuresEcosysteme || [])) {
            if (m.id && seenEco.has(m.id)) continue
            if (m.id) seenEco.add(m.id)
            allEco.push({ ...m, _ownerNom: s.nom || t.workshop.a3.scenNoTitle })
          }
        }
        const existingTitles = new Set(allEco.map(m => m.mesure))
        const ppGroups = groupMeasuresByPartiePrenante(allEco)
        // Les clauses contractuelles ne concernent qu'un tiers avec qui on contractualise
        // (fournisseur/prestataire/partenaire). Sans PP sélectionnée → autorisé (générique).
        const PROVIDER_TYPES = ['FOURNISSEUR', 'PRESTATAIRE', 'PARTENAIRE']
        const selectedPPType = parties.find((p: any) => p.nom === composerPP)?.type
        const clausesAllowed = !composerPP || PROVIDER_TYPES.includes(selectedPPType)
        return (
        <div className="space-y-4">
          <p className="text-base text-gray-700">{t.workshop.a3.measEcoDesc}</p>

          {/* Bascule d'affichage */}
          {allEco.length > 0 && (
            <div className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg bg-gray-100 p-1">
              {[
                { id: false, label: t.workshop.a3.measGroupByScenario },
                { id: true,  label: t.workshop.a3.measGroupByPP },
              ].map(opt => (
                <BoutonConsultation key={String(opt.id)} onClick={() => setGroupByPP(opt.id)} aria-pressed={groupByPP === opt.id}
                  className={`min-h-9 rounded-md px-3 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${groupByPP === opt.id ? 'bg-white shadow-xs text-ebios-700' : 'text-gray-600 hover:text-gray-900'}`}>
                  {opt.label}
                </BoutonConsultation>
              ))}
            </div>
          )}

          {/* ── Vue par partie prenante ── */}
          {groupByPP && ppGroups.map(g => (
            <div key={g.partiePrenante || '__none__'} className="card p-5">
              <h2 className="mb-2 text-xl font-semibold text-gray-900 wrap-break-word">{g.partiePrenante || t.workshop.a3.measGroupPPUnassigned} <span className="text-sm font-normal text-gray-600">({g.measures.length})</span></h2>
              <ul className="divide-y divide-gray-200">
                {[...g.measures].sort((a, b) => comparePriorite(a, b)).map((m: any) => ligneMesure(m, m._ownerNom))}
              </ul>
            </div>
          ))}

          {/* ── Vue par scénario ── */}
          {!groupByPP && scenarios.filter(s => measuresApplyingTo(scenarios, s.id).length > 0).map(s => (
            <div key={s.id} className="card p-5">
              <h2 className="text-xl font-semibold text-gray-900 wrap-break-word">{s.nom || t.workshop.a3.scenNoTitle}</h2>
              {s.coupleLabel && <p className="mt-0.5 text-sm text-gray-600">{t.workshop.a3.coupleLabel} {s.coupleLabel}</p>}
              <ul className="mt-2 divide-y divide-gray-200">
                {measuresApplyingTo(scenarios, s.id).sort((a, b) => comparePriorite(a, b)).map((m: any) => ligneMesure(m, `${t.workshop.a3.measThPP} : ${m.partiePrenante || '—'}`))}
              </ul>
            </div>
          ))}

          {/* ── Composer : manuel + référentiel + clauses contractuelles ── */}
          <div className="card p-5">
            <h2 className="mb-1 text-xl font-semibold text-gray-900">{t.workshop.a3.measComposerTitle}</h2>
            <p className="mb-4 text-base text-gray-600">{t.workshop.a3.measComposerIntro}</p>
            {allEco.length === 0 && retained.length > 0 && <p className="mb-4 text-base font-medium text-gray-800">{t.workshop.a3.measEcoEmpty}</p>}

            {retained.length === 0 ? (
              <p className="text-base font-medium text-gray-800">
                {t.workshop.a3.measComposerNoScenario}
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="label" htmlFor="mes-scenario">{t.workshop.a3.measComposerScenario}</label>
                    <select id="mes-scenario" className="input" value={composerTarget} onChange={e => setComposerScenarioId(e.target.value)}>
                      {retained.map(s => (
                        <option key={s.id} value={s.id}>{s.nom || t.workshop.a3.scenNoTitle}</option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label className="label" htmlFor="mes-partie">{t.workshop.a3.measComposerPP}</label>
                    <select id="mes-partie" className="input" value={composerPP} onChange={e => setComposerPP(e.target.value)}>
                      <option value="">{t.workshop.a3.measComposerPPNone}</option>
                      {parties.map((p: any) => (
                        <option key={p.cle} value={p.nom}>{p.nom}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Ajout manuel */}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    className="input flex-1"
                    placeholder={t.workshop.a3.measComposerManualPh}
                    aria-label={t.workshop.a3.measComposerManualPh}
                    value={composerManual}
                    onChange={e => setComposerManual(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && composerManual.trim()) {
                        addMesureEcosysteme(composerTarget, composerPP, composerManual.trim())
                        setComposerManual('')
                      }
                    }}
                  />
                  <button type="button"
                    onClick={() => { if (composerManual.trim()) { addMesureEcosysteme(composerTarget, composerPP, composerManual.trim()); setComposerManual('') } }}
                    disabled={!composerManual.trim()}
                    className="btn-secondary min-h-11 whitespace-nowrap disabled:opacity-50"
                  >
                    {t.workshop.a3.measComposerManualAdd}
                  </button>
                </div>

                {/* Depuis un référentiel (même sélecteur que l'A5) */}
                <BlocRepliable niveau={3} paresseux titre={`${t.workshop.a3.measComposerFrameworkToggle} — ${nomReferentiel}`}>
                  <FrameworkControlsPanel
                    frameworkId={analyse?.referentielMesures || 'ISO27001'}
                    customControles={analyse?.cadrage?.customControles}
                    onSelect={controle => addMesureEcosystemeISO27001(composerTarget, controle, composerPP)}
                  />
                </BlocRepliable>

                {/* Clauses contractuelles par prestataire */}
                <BlocRepliable niveau={3} titre={t.workshop.a3.measClausesTitle} ouvertParDefaut={allEco.length === 0}>
                  <p className="text-sm text-gray-600">{t.workshop.a3.measClausesIntro}</p>
                  {!clausesAllowed && (
                    <p className="mt-2 text-sm font-medium text-gray-800">
                      <AlertTriangle size={16} className="mr-1 inline align-[-0.15em] text-amber-600" aria-hidden="true" /> {t.workshop.a3.measClausesProviderHint}
                    </p>
                  )}
                  <div className="mt-2 divide-y divide-gray-200">
                    {CONTRACTUAL_CLAUSE_KEYS.map(key => {
                      const label = (t.workshop.a3.measClauses as Record<string, string>)[key]
                      const title = `[${t.workshop.a3.measClauseTag}] ${label}${composerPP ? ` — ${composerPP}` : ''}`
                      const added = existingTitles.has(title)
                      const disabled = added || !clausesAllowed
                      return (
                        <button key={key} type="button" disabled={disabled}
                          onClick={() => { if (!disabled) addMesureContractuelle(composerTarget, composerPP, key) }}
                          className={`flex w-full flex-wrap items-start justify-between gap-x-4 gap-y-1 px-2 py-3 text-left ${disabled ? 'cursor-not-allowed' : 'hover:bg-ebios-50'}`}>
                          <span className="min-w-0 flex-1 basis-60">
                            <span className="block text-base font-medium text-gray-900">{label}</span>
                            <span className="mt-0.5 block text-base text-gray-600">{(t.workshop.a3.measClauseDescs as Record<string, string>)[key]}</span>
                          </span>
                          {added
                            ? <span className="shrink-0 text-sm font-semibold text-green-700">{t.workshop.addedLabel}</span>
                            : clausesAllowed && <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ebios-700 dark:text-ebios-300"><Plus size={16} aria-hidden="true" />{t.workshop.a3.measComposerManualAdd}</span>}
                        </button>
                      )
                    })}
                  </div>
                </BlocRepliable>
              </div>
            )}
          </div>

          <button onClick={save} disabled={saving} className="btn-primary w-full text-base py-3 sm:w-auto">
            {saving ? t.workshop.saving : t.workshop.saveNext}
          </button>
        </div>
        )
      })()}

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
