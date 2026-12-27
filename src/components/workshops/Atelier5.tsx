'use client'

/**
 * Atelier5 — Traitement du risque (EBIOS RM Workshop 5)
 *
 * The final workshop: turns the risk landscape built in A1–A4 into an
 * actionable treatment plan.
 *
 * Three tabs:
 * Order inside the tabs: what the user already entered comes first; imports,
 * suggestions and frameworks follow in collapsible sections (open while the
 * list is empty, content always mounted, still browsable in read-only mode).
 *
 *  - **Risques** : consolidated risk register (one row per strategic scenario)
 *    with residual gravity, likelihood, risk level, and treatment strategy
 *    (REDUIRE / ACCEPTER / TRANSFERER / REFUSER / SURVEILLER)
 *  - **Mesures** : security measures catalogue.  Each measure has a type
 *    (PREVENTIVE / DETECTIVE / CORRECTIVE / DISSUASIVE / ORGANISATIONNELLE /
 *    TECHNIQUE), an owner, a deadline, a status (A_FAIRE / EN_COURS / REALISE /
 *    REPORTE), and optional links to a cybersecurity framework control
 *    (ISO 27001, NIS2, NIST CSF …) via `FrameworkControlsPanel`.
 *  - **Synthèse** : read-only risk matrix (`RiskMatrix` component) showing
 *    residual risks, followed by export buttons (PDF / JSON).
 *
 * Treatment strategies are colour-coded via `stratColors`.
 * Example measures are seeded from `MESURES_SECURITE_EXEMPLES` (ebios-data).
 *
 * Auto-saves via `useAutoSave`.
 *
 * Props:
 *  - analyseId   : Prisma cuid of the parent Analyse
 *  - initialData : `{ risques, mesures }` pre-fetched from DB
 *  - analyse     : parent Analyse (provides strategic scenario names for the
 *                  risk register dropdown)
 */

import { AlertTriangle, BarChart3, BookOpen, Check, ChevronDown, ClipboardList, FileText, Files, Scale, ShieldCheck, Star, X } from 'lucide-react'
import { useEffect, useMemo, useState, useRef, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { uid } from '@/lib/uid'
import ConfirmDialog from '@/components/ConfirmDialog'
import BrouillonAtelier from '@/components/BrouillonAtelier'
import { OngletsAtelier } from '@/components/workshops/CommunAteliers'
import ZoneEdition, { BoutonConsultation } from '@/components/workshops/ZoneEdition'
import AutoSaveBadge from '@/components/AutoSaveBadge'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { formatDate } from '@/lib/format'
import { refsRisques } from '@/lib/risque-refs'
import { enregistrerAtelier } from '@/lib/atelier-save'
import { nouveauRisqueA5 } from '@/lib/atelier5-nouveau-risque'
import { useAutoSave } from '@/lib/useAutoSave'
import { useEbiosData } from '@/lib/i18n/use-ebios-data'
import RiskMatrix from '@/components/RiskMatrix'
import { creerClasseur, niveauxAffiches, niveauxDeRisque, scoreMaximal, traduirePalier, type NiveauDeRisque, type ScaleConfig } from '@/lib/risk-scale'
import PastilleNiveau, { PointNiveau } from '@/components/PastilleNiveau'
import ExportButtons from '@/components/ExportButtons'
import FrameworkControlsPanel from '@/components/FrameworkControlsPanel'
import { FRAMEWORK_META, recommendedFrameworksForSector, type FrameworkControl, type FrameworkId } from '@/lib/frameworks-data'
import { CATEGORIES_MESURE_EBIOS, normalizeCategorieMesure } from '@/lib/mesure-categorie'
import { taxonomieLabel, type TaxonomieNode } from '@/lib/taxonomie'
import { nis2CoverageForFramework, nis2LabelFor } from '@/lib/nis2-mapping'
import { detectRgpdArt9 } from '@/lib/rgpd-sensitive'
import { regulatoryObligations, reportUsageNotes } from '@/lib/regulatory-guidance'
import { isClassified } from '@/lib/classification'
import AutocompleteInput from '@/components/AutocompleteInput'
import QualificationRisksAtelier5 from '@/components/QualificationRisksAtelier5'
import { qualificationRiskToAtelier5Risk } from '@/lib/qualification-risks'
import type { ProposedRisk } from '@/components/QualificationRiskProposal'
import { sousSecteursOf } from '@/lib/sous-secteurs'
import { patternsOf } from '@/lib/patterns-archi'
import { PRIORITES_MESURE } from '@/lib/ecosystem-measures'
import SectorMeasuresPanel, { type SectorMeasure } from '@/components/workshops/SectorMeasuresPanel'
import { sectorExemplesFor } from '@/lib/exemples-sectoriels'

interface Props {
  analyseId: string
  initialData?: { risques: any[]; mesures: any[] }
  analyse: any
  /** Onglet à afficher au chargement (ex: "mesures" depuis un deep-link /actions) */
  initialTab?: string
  /** Mode « Flash » (Club EBIOS) — parcours rapide complet (A4 réalisé) */
  flashMode?: boolean
  /** Édition autorisée (faux = analyse gelée → lecture seule). */
  editable?: boolean
  /** Échelle/seuils configurés (admin) pour la matrice des risques */
  scaleConfig?: ScaleConfig | null
  /** Écarts du socle (non-conformités) à traiter, importables comme mesures (issue #3). */
  nonConformites?: { ref: string; nom: string; statut: string; commentaire?: string }[]
  /** Statut de conformité (Atelier 1) par réf. de contrôle → prérempli le statut des mesures importées. */
  conformiteByRef?: Record<string, string>
}

// uid() centralisé dans @/lib/uid (audit R05)

/** Date par défaut : aujourd'hui + 3 mois, format YYYY-MM-DD */
function defaultEcheance(): string {
  const d = new Date()
  d.setMonth(d.getMonth() + 3)
  return d.toISOString().slice(0, 10)
}

const TITRE = 'text-xl font-semibold text-gray-900'
const PASTILLE = 'inline-block rounded-full px-2.5 py-0.5 text-sm font-medium'
const ICONE_SUPPR = 'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 hover:text-red-600 pointer-coarse:size-11'
const LIEN_ACTION = 'inline-flex min-h-8 shrink-0 items-center text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11'

/** Date sans heure (AAAA-MM-JJ ou minuit UTC) dans la langue de l'interface ; UTC pour ne pas changer de jour. */
function dateLisible(v: unknown, locale: string): string {
  if (!v) return '—'
  const d = v instanceof Date ? v : new Date(String(v))
  return Number.isNaN(d.getTime()) ? String(v) : formatDate(d, locale, 'UTC')
}

/** Texte de traduction où `**…**` marque un passage en gras. */
function TexteGras({ texte }: { texte: string }) {
  return <>{texte.split('**').map((s, i) => i % 2 ? <strong key={i}>{s}</strong> : s)}</>
}

/** Lecture brut → résiduel d'un risque, la même dans la liste et dans la synthèse. Tout reste sur une ligne. */
function LectureNiveaux({ brut, scoreBrut, residuel, scoreResiduel, titreBrut, titreResiduel, trad, children }: {
  brut: NiveauDeRisque | null; scoreBrut: number; residuel: NiveauDeRisque | null; scoreResiduel?: number; trad: Record<string, string>
  titreBrut: string; titreResiduel: string; children?: ReactNode
}) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      {brut && <PastilleNiveau niveau={brut} score={scoreBrut} trad={trad} title={titreBrut} />}
      {residuel && <>
        <span className="text-sm text-gray-600" aria-hidden="true">→</span>
        <PastilleNiveau niveau={residuel} score={scoreResiduel} trad={trad} title={titreResiduel} />
      </>}
      {children}
    </span>
  )
}

/** Curseur de cotation : le niveau et son libellé restent écrits à côté du curseur. */
function CurseurCotation({ libelle, valeur, max, onChange }: { libelle: string; max: number; valeur: { code: string; niveau: number; texte?: string }; onChange: (n: number) => void }) {
  const lisible = `${valeur.code}${valeur.niveau}${valeur.texte ? ` — ${valeur.texte}` : ''}`
  return (
    <div className="flex min-w-0 flex-col justify-end">
      <div className="flex flex-wrap justify-between gap-x-2 text-sm">
        <span className="text-gray-600">{libelle}</span>
        <span className="font-medium text-gray-900">{lisible}</span>
      </div>
      <input type="range" min={1} max={max} value={valeur.niveau} aria-label={libelle} aria-valuetext={lisible}
        onChange={e => onChange(parseInt(e.target.value))} className="mt-1 h-6 w-full accent-ebios-600" />
    </div>
  )
}

/** Libellé visible au-dessus d'un champ de mesure. */
function Champ({ libelle, id, className = '', children }: { libelle: string; id: string; className?: string; children: ReactNode }) {
  return <div className={`min-w-0 ${className}`}><label htmlFor={id} className="label">{libelle}</label>{children}</div>
}

// Statut d'une mesure importée, déduit de la conformité cotée à l'Atelier 1 :
// conforme → réalisé · partiel → en cours · sinon (non conforme / non évalué) → à faire.
function statutMesureFromConf(confStatut: string | undefined): 'A_FAIRE' | 'EN_COURS' | 'REALISE' {
  if (confStatut === 'conforme') return 'REALISE'
  if (confStatut === 'partiel') return 'EN_COURS'
  return 'A_FAIRE'
}

export default function Atelier5({ analyseId, initialData, analyse, initialTab, flashMode, editable = true, scaleConfig, nonConformites = [], conformiteByRef = {} }: Props) {
  const router = useRouter()
  const { t, locale } = useTranslation()
  const { STRATEGIES_TRAITEMENT, NIVEAUX_GRAVITE: NIVEAUX_GRAVITE_LIVRES, NIVEAUX_VRAISEMBLANCE: NIVEAUX_VRAISEMBLANCE_LIVRES } = useEbiosData()
  const trNiveau = (l: string) => (t.scaleDefaults as Record<string, string>)[l] ?? l
  const scoreMax = scoreMaximal(scaleConfig)
  const NIVEAUX_GRAVITE = niveauxAffiches(NIVEAUX_GRAVITE_LIVRES, scaleConfig, 'echelleGravite', trNiveau)
  const NIVEAUX_VRAISEMBLANCE = niveauxAffiches(NIVEAUX_VRAISEMBLANCE_LIVRES, scaleConfig, 'echelleVraisemblance', trNiveau)

  const TYPES_MESURE = [
    { value: 'PREVENTIVE',        label: t.workshop.a5.measureTypes.PREVENTIVE },
    { value: 'DETECTIVE',         label: t.workshop.a5.measureTypes.DETECTIVE },
    { value: 'CORRECTIVE',        label: t.workshop.a5.measureTypes.CORRECTIVE },
    { value: 'DISSUASIVE',        label: t.workshop.a5.measureTypes.DISSUASIVE },
    { value: 'ORGANISATIONNELLE', label: t.workshop.a5.measureTypes.ORGANISATIONNELLE },
    { value: 'TECHNIQUE',         label: t.workshop.a5.measureTypes.TECHNIQUE },
  ]

  // Catégories EBIOS des mesures (fiche méthode n°9, EXI_M5_06).
  const CATEGORIES_MESURE = CATEGORIES_MESURE_EBIOS.map(value => ({
    value, label: t.workshop.a5.measureCategories[value],
  }))

  const STATUTS_MESURE = [
    { value: 'A_FAIRE',  label: t.workshop.a5.measureStatuses.A_FAIRE.label,  color: t.workshop.a5.measureStatuses.A_FAIRE.color },
    { value: 'EN_COURS', label: t.workshop.a5.measureStatuses.EN_COURS.label, color: t.workshop.a5.measureStatuses.EN_COURS.color },
    { value: 'REALISE',  label: t.workshop.a5.measureStatuses.REALISE.label,  color: t.workshop.a5.measureStatuses.REALISE.color },
    { value: 'REPORTE',  label: t.workshop.a5.measureStatuses.REPORTE.label,  color: t.workshop.a5.measureStatuses.REPORTE.color },
  ]

  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<{ msg: string; action: () => void } | null>(null)

  const validTab = (s?: string): 'risques' | 'mesures' | 'synthese' =>
    s === 'mesures' ? 'mesures' : s === 'synthese' ? 'synthese' : 'risques'

  const [tab, setTab] = useState<'risques' | 'mesures' | 'synthese'>(() => validTab(initialTab))
  // Garde-fou : tout risque doit être rattaché à un événement redouté avant les mesures.
  const [erRisqueWarning, setErRisqueWarning] = useState(false)
  function goToMesures5() {
    const sansEr = risques.filter(r => !r.evenementRedouteRef)
    if (sansEr.length > 0) {
      setErRisqueWarning(true)
      window.scrollTo({ top: 0, behavior: 'auto' })
      return
    }
    setErRisqueWarning(false)
    setTab('mesures')
  }
  // ID de la mesure à mettre en évidence après navigation depuis /actions
  const [highlightId, setHighlightId] = useState<string | null>(null)

  // Scroll vers la mesure ciblée via le hash URL (#mesure-xxx)
  useEffect(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash.slice(1) : ''
    if (!hash.startsWith('mesure-')) return
    setHighlightId(hash)
    // Délai court pour laisser le DOM s'afficher après le changement d'onglet
    const t1 = setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 250)
    // Retire le highlight après 2,5 s
    const t2 = setTimeout(() => setHighlightId(null), 2750)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Référentiel actif dans le panel multi-framework — initialisé depuis l'atelier 1
  const [activeFramework, setActiveFramework] = useState<FrameworkId | null>(
    () => (analyse?.referentielMesures as FrameworkId) ?? null
  )
  // Référentiels recommandés selon le secteur (suggestion non bloquante, cf. Atelier 1)
  const recommendedFw = recommendedFrameworksForSector(analyse?.secteur, analyse?.cadrage?.tailleAnalyse, analyse?.sousSecteur, analyse?.qualification?.statutReglementaire, analyse?.qualification?.entiteFinanciereAgreee)
  // Couverture NIS2 Art. 21 du référentiel actif (différenciateur EEI/OSE)
  const nis2Coverage = useMemo(
    () => (activeFramework ? nis2CoverageForFramework(activeFramework) : []),
    [activeFramework],
  )
  const nis2CoveredCnt = nis2Coverage.filter(m => m.covered).length
  const [showNis2, setShowNis2] = useState(false)
  // Reconstruire scenarioOpNom depuis scenarioOpId au chargement depuis DB
  const [risques, setRisques] = useState<any[]>(() => {
    const allSO = analyse?.scenariosOperationnels || []
    return (initialData?.risques || []).map((r: any) => {
      if (!r.scenarioOpNom && r.scenarioOpId) {
        const so = allSO.find((x: any) => x.id === r.scenarioOpId)
        if (so) return { ...r, scenarioOpNom: so.nom }
      }
      return r
    })
  })
  const [mesures, setMesures] = useState<any[]>(initialData?.mesures || [])
  // Mesures proposées pour le secteur / sous-secteur de l'analyse (packs sectoriels)
  const sectorMeasures = useMemo(
    () => sectorExemplesFor(analyse?.secteur, 'mesures', locale, sousSecteursOf(analyse), patternsOf(analyse)) as SectorMeasure[],
    [analyse?.secteur, analyse?.sousSecteur, analyse?.sousSecteurs, locale],
  )
  function addSectorMeasure(m: SectorMeasure) {
    const refs = Array.isArray(m.references) && m.references.length ? ` — ${t.workshop.a5.sectorMeasRefs} : ${(m.references as string[]).join(' ; ')}` : ''
    addMesure({ ...m, description: `${String(m.description ?? '')}${refs}` })
  }
  const [expandedId, setExpandedId] = useState<string | null>(null)

  // ── Entités responsables (liste configurable depuis l'admin) ──────────────
  const [entitesOrg, setEntitesOrg] = useState<string[]>([])
  // Options de traitement configurées par l'organisation (repli : défauts ebios-data)
  const [strategies, setStrategies] = useState(STRATEGIES_TRAITEMENT as readonly { value: string; label: string; color: string; description: string; conseil: string }[])
  useEffect(() => {
    fetch('/api/admin/organization-config')
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data.entitesMesures)) setEntitesOrg(data.entitesMesures)
        if (Array.isArray(data.strategiesTraitement) && data.strategiesTraitement.length) setStrategies(data.strategiesTraitement)
      })
      .catch(() => {})
  }, [])

  // Taxonomie des risques (catégories) — sert à appliquer l'appétit PAR CATÉGORIE.
  const [taxo, setTaxo] = useState<TaxonomieNode[]>([])
  useEffect(() => {
    fetch('/api/taxonomie').then(r => r.ok ? r.json() : { taxonomie: [] }).then(d => setTaxo(d.taxonomie ?? [])).catch(() => {})
  }, [])
  const trTaxo = useMemo(() => (key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], t) as string ?? '', [t])

  // ── Auto-save ─────────────────────────────────────────────────────────────
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const autoSaveData = useMemo(() => ({ risques, mesures }), [risques, mesures])
  const revisionRef = useRef<number>(Number(analyse?.revisionAtelier5 ?? 0))
  const { status: autoStatus, lastSaved, error: autoError, saveNow } = useAutoSave(
    autoSaveData,
    // Verrou optimiste (T9) : un autre éditeur a enregistré cet atelier → 409, rien n'est écrasé.
    (data, depart) => enregistrerAtelier(analyseId, 5, data, revisionRef, { conflit: t.apiErrors.CONFLIT_EDITION, echec: t.brouillonAtelier.reprise }, depart),
    { delay: 1500, disabled: !editable }
  )

  // Scénarios opérationnels pour lien de traçabilité
  const scenariosOp: any[] = analyse?.scenariosOperationnels || []
  const scenariosStrat: any[] = analyse?.scenariosStrategiques || []
  // Événement redouté déjà configuré pour un scénario opérationnel : porté par le SO,
  // sinon récupéré via son scénario stratégique (ER lié en Atelier 3). Évite de
  // redemander l'ER pour chaque risque (recette).
  function erRefForSO(so: any): string {
    if (!so) return ''
    if (so.evenementRedouteRef) return String(so.evenementRedouteRef)
    const ss = scenariosStrat.find((x: any) => x.id === so.scenarioStrategiqueId)
    if (ss) {
      const ids = Array.isArray(ss.evenementsRedoutesIds) ? ss.evenementsRedoutesIds
        : (ss.evenementRedouteRef ? [ss.evenementRedouteRef] : [])
      return ids[0] ? String(ids[0]) : ''
    }
    return ''
  }
  // Événements redoutés de l'atelier 1
  const evenementsRedoutes: any[] = analyse?.cadrage?.evenementsRedoutes || []
  // EBIOS RM peut valoir AIPD (RGPD art. 35) si données particulières (art. 9) en jeu
  const aipdPertinente = detectRgpdArt9(analyse?.cadrage?.valeursMetier || []).length > 0
  // Obligations réglementaires différenciées selon le statut (issue #68).
  const regObligations = regulatoryObligations(analyse?.qualification?.statutReglementaire, analyse?.secteur)
  // Opportunités d'usage du rapport (DORA art. 8 / homologation SSI) — issues #70/#74
  const hasClassifiedVm = (analyse?.cadrage?.valeursMetier || []).some((vm: any) => isClassified(vm?.classification))
  const usageNotes = reportUsageNotes(recommendedFw, analyse?.secteur, hasClassifiedVm, analyse?.sousSecteur)
  // Ressource sectorielle : rapport ANSSI « cabinets d'avocats » (issue #57)
  const isJuridique = /juridique|avocat|barreau|legal/i.test(analyse?.secteur || '')

  // Risques proposés/imposés par la qualification : ajoutés à l'état local (persistés
  // par l'auto-save de l'atelier), rattachés à leur règle d'origine.
  function addQualificationRisks(list: ProposedRisk[]) {
    setRisques(prev => [...prev, ...list.map(p => qualificationRiskToAtelier5Risk(p, uid()))])
  }

  function addRisque(fromScenario?: any) {
    const id = uid()
    const defaultSO = fromScenario ?? scenariosOp[0]
    // KO-6 (recette 2026-12-16) : résiduel initial = brut tant qu'aucune mesure n'est posée.
    setRisques(prev => [...prev, nouveauRisqueA5({
      id,
      nom: defaultSO ? `${t.workshop.a5.riskFromScenPrefix} ${defaultSO.nom}` : '',
      so: defaultSO,
      erRef: erRefForSO(defaultSO),
    })])
    setExpandedId(id)
  }

  function updateRisque(id: string, field: string, value: any) {
    setRisques(prev => prev.map(r => {
      if (r.id !== id) return r
      const up = { ...r, [field]: value }
      if (field === 'gravite' || field === 'vraisemblance') {
        up.niveauRisque = up.gravite * up.vraisemblance
      }
      if (field === 'graviteResiduelle' || field === 'vraisemblanceResiduelle') {
        up.niveauResiduel = (up.graviteResiduelle || 1) * (up.vraisemblanceResiduelle || 1)
      }
      // lien avec scénario op
      if (field === 'scenarioOpId') {
        const so = scenariosOp.find((s: any) => s.id === value)
        if (so) {
          up.scenarioOpNom = so.nom
          up.gravite = so.gravite
          up.vraisemblance = so.vraisemblance
          up.niveauRisque = so.gravite * so.vraisemblance
          // Récupère l'ER déjà configuré pour ce scénario (sans écraser un choix manuel).
          const er = erRefForSO(so)
          if (er) up.evenementRedouteRef = er
        }
      }
      return up
    }))
  }

  function addVulnResiduelle(risqueId: string) {
    setRisques(prev => prev.map(r => {
      if (r.id !== risqueId) return r
      return { ...r, vulnerabilitesResiduelles: [...(r.vulnerabilitesResiduelles || []), { id: uid(), description: '', niveau: 2 }] }
    }))
  }

  function updateVulnResiduelle(risqueId: string, vulnId: string, field: string, value: any) {
    setRisques(prev => prev.map(r => {
      if (r.id !== risqueId) return r
      return { ...r, vulnerabilitesResiduelles: r.vulnerabilitesResiduelles.map((v: any) => v.id === vulnId ? { ...v, [field]: value } : v) }
    }))
  }

  function addFacteurAggravant(risqueId: string) {
    setRisques(prev => prev.map(r => {
      if (r.id !== risqueId) return r
      return { ...r, facteursAggravants: [...(r.facteursAggravants || []), { id: uid(), description: '' }] }
    }))
  }

  function addMesure(exemple?: any) {
    setMesures(prev => [...prev, {
      id: uid(),
      nom: exemple?.nom || '',
      description: exemple?.description || '',
      type: exemple?.type || 'TECHNIQUE',
      categorieEbios: normalizeCategorieMesure(exemple?.categorieEbios),
      priorite: exemple?.prioriteDefaut || 2,
      statut: 'A_FAIRE',
      responsable: '',
      entite: '',
      echeance: defaultEcheance(),
      cout: '',
      efficacite: 3,
      risqueId: exemple?.risqueId || risques[0]?.id || '',
    }])
  }

  // Import d'un écart du socle (non-conformité) comme mesure de mise en conformité (issue #3).
  function addMesureFromEcart(nc: { ref: string; nom: string; statut: string }) {
    setMesures(prev => [...prev, {
      id: uid(),
      nom: `[${nc.ref}] ${nc.nom}`,
      description: t.workshop.a5.ecartMesureDesc,
      type: 'ORGANISATIONNELLE',
      categorieEbios: 'GOUVERNANCE',
      priorite: nc.statut === 'non_conforme' ? 1 : 2,
      statut: statutMesureFromConf(nc.statut),
      responsable: '',
      entite: '',
      echeance: defaultEcheance(),
      cout: '',
      efficacite: 3,
      risqueId: risques[0]?.id || '',
    }])
  }

  function addMesureISO27001(controle: FrameworkControl) {
    setMesures(prev => [...prev, {
      id: uid(),
      nom: `[${controle.ref}] ${controle.nom}`,
      description: controle.description,
      type: controle.type === 'HUMAINE'       ? 'ORGANISATIONNELLE'
           : controle.type === 'TECHNOLOGIQUE' ? 'TECHNIQUE'
           : controle.type === 'PHYSIQUE'      ? 'ORGANISATIONNELLE'
           : controle.type,
      priorite: 2,
      statut: statutMesureFromConf(conformiteByRef[controle.ref]),
      responsable: '',
      entite: '',
      echeance: defaultEcheance(),
      cout: '',
      efficacite: 3,
      risqueId: risques[0]?.id || '',
    }])
    // Ne pas fermer le panel : l'utilisateur peut ajouter plusieurs mesures d'affilée
  }

  function updateMesure(id: string, field: string, value: any) {
    setMesures(prev => prev.map(m => m.id === id ? { ...m, [field]: value } : m))
  }

  // Fin d'atelier (recette 2026-12-16, KO-2) : enregistre puis ramène sur la fiche, où l'analyste soumet
  // pour approbation. Le statut ne change pas ici : « Terminée » ne s'obtient qu'après approbation.
  async function save(redirect = true) {
    setSaving(true)
    await saveNow()
    setSaving(false)
    if (redirect) router.push(`/analyses/${analyseId}`)
  }

  // Paliers selon l'échelle de l'organisation (matrice qualitative comprise).
  const classer = creerClasseur(scaleConfig)
  const nomPalier = (n: NiveauDeRisque) => traduirePalier(n.label, t.niveauxRisque)
  const niveauBrut = (r: any) => classer({ score: r.niveauRisque, gravite: r.gravite, vraisemblance: r.vraisemblance })
  const niveauApres = (r: any) => (r.niveauResiduel ? classer({ score: r.niveauResiduel, gravite: r.graviteResiduelle, vraisemblance: r.vraisemblanceResiduelle }) : null)
  // Libellé traduit, sinon celui configuré par l'organisation ; jamais le code.
  const libelleStrategie = (v: string) =>
    (t.workshop.a5.stratLabels as Record<string, string>)[v] ?? strategies.find(s => s.value === v)?.label ?? ''
  // Un risque garde le même repère (R1, R2…) dans les deux matrices : du plus au moins critique avant traitement.
  const refs = refsRisques(risques.map(r => ({ id: r.id, g: r.gravite, v: r.vraisemblance })))
  const scenariosImportes = scenariosOp.filter((so: any) => risques.some(r => r.scenarioOpId === so.id)).length
  const ecartsImportes = new Set(mesures.map((m: any) => (String(m.nom).match(/^\[([^\]]+)\]/) || [])[1]).filter(Boolean))
  const resumeImport = (n: number, total: number) => t.workshop.a5.importResume.replace('{n}', String(n)).replace('{total}', String(total))
  const colonnesPlan = [t.workshop.a5.thMesure, t.workshop.a5.thPriorite, t.workshop.a5.thResponsable, t.workshop.a5.thEntite, t.workshop.a5.thEcheance, t.workshop.a5.thStatut]

  return (
    <div className="space-y-6">
      <div>
        <p className="text-base text-gray-600">{t.workshop.a5.desc}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden">
          <AutoSaveBadge status={autoStatus} lastSaved={lastSaved} error={autoError} /><BrouillonAtelier analyseId={analyseId} num={5} actuel={autoSaveData} revision={Number(analyse?.revisionAtelier5 ?? 0)} />
        </div>
      </div>

      <OngletsAtelier actif={tab} onChange={setTab} onglets={[
        { id: 'risques',  Icon: AlertTriangle, label: `${t.workshop.a5.tabRisques} (${risques.length})` },
        { id: 'mesures',  Icon: ShieldCheck,   label: `${t.workshop.a5.tabMesures} (${mesures.length})` },
        { id: 'synthese', Icon: BarChart3,     label: t.workshop.a5.tabPlan },
      ]} />

      {/* ── RISQUES ─────────────────────────────────────────────────────── */}
      {tab === 'risques' && (
        <div className="space-y-4">
          {erRisqueWarning && (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{t.workshop.a5.erRisqueRequired}</span>
            </div>
          )}

          {/* BAL-KO-2 : lecture seule réelle (onglets et replis hors zone) */}
          <ZoneEdition editable={editable}>
          <div className="card p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className={TITRE}>{t.workshop.a5.riskListTitle} ({risques.length})</h2>
              <button type="button" onClick={() => addRisque()} className="btn-secondary text-sm pointer-coarse:min-h-11">{t.workshop.a5.riskAddBtn}</button>
            </div>

            {risques.length === 0 && <p className="py-4 text-base text-gray-600">{t.workshop.a5.riskEmpty}</p>}

            <div className="space-y-3">
              {risques.map(r => {
                const niveau = niveauBrut(r)
                const niveauResiduel = niveauApres(r)
                const reduction = r.niveauResiduel ? Math.round(((r.niveauRisque - r.niveauResiduel) / r.niveauRisque) * 100) : 0

                return (
                  <div key={r.id} className={`border rounded-xl overflow-hidden ${
                    erRisqueWarning && !r.evenementRedouteRef
                      ? 'border-amber-400 ring-1 ring-amber-300 dark:border-amber-500/60 dark:ring-amber-500/40'
                      : 'border-gray-200'
                  }`}>
                    {/* Suppression à côté du bouton de dépliage, jamais dedans (axe nested-interactive). */}
                    <div className="flex items-center gap-1 pr-2 hover:bg-gray-50">
                      <BoutonConsultation onClick={() => setExpandedId(expandedId === r.id ? null : r.id)} aria-expanded={expandedId === r.id}
                        className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left">
                        <span className="flex min-w-0 flex-1 flex-col gap-2 lg:flex-row lg:items-center lg:gap-4">
                          <span className="min-w-0 flex-1 text-base font-medium text-gray-900 wrap-break-word">
                            {r.nom || <em className="text-gray-600">{t.workshop.a5.riskNoTitle}</em>}
                          </span>
                          <LectureNiveaux trad={t.niveauxRisque} brut={niveau} scoreBrut={r.niveauRisque} residuel={niveauResiduel} scoreResiduel={r.niveauResiduel}
                            titreBrut={t.workshop.a5.initialRiskTitle} titreResiduel={t.workshop.a5.residualRiskTitle}>
                            {reduction > 0 && <span className="text-sm font-medium text-gray-700">-{reduction}%</span>}
                            <span className={`${PASTILLE} border border-gray-300 text-gray-700`}>{libelleStrategie(r.strategie)}</span>
                          </LectureNiveaux>
                        </span>
                        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-gray-600 ${expandedId === r.id ? 'rotate-180' : ''}`} />
                      </BoutonConsultation>
                      <button type="button" aria-label={`${t.delete} — ${r.nom || t.workshop.a5.riskNoTitle}`} onClick={() => { setPendingDelete({ msg: t.deleteDialog.risque, action: () => setRisques(prev => prev.filter(x => x.id !== r.id)) }) }}
                        className={ICONE_SUPPR}><X size={18} aria-hidden="true" /></button>
                    </div>

                    {expandedId === r.id && (
                      <div className="p-4 border-t border-gray-100 bg-gray-50 space-y-4">
                        {/* Traçabilité */}
                        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
                          <div>
                            <label className="label" htmlFor={`r-so-${r.id}`}>{t.workshop.a5.traceSOLabel}</label>
                            {scenariosOp.length > 0 ? (
                              <select id={`r-so-${r.id}`} value={r.scenarioOpId || ''}
                                onChange={e => updateRisque(r.id, 'scenarioOpId', e.target.value)}
                                className="input text-sm">
                                <option value="">{t.workshop.a5.selectSOPh}</option>
                                {scenariosOp.map((so: any) => (
                                  <option key={so.id} value={so.id}>{so.nom}</option>
                                ))}
                              </select>
                            ) : <p className="text-sm text-gray-600">{t.workshop.a5.completeA4}</p>}
                          </div>
                          <div>
                            <label className="label" htmlFor={`r-er-${r.id}`}>{t.workshop.a5.traceERLabel}</label>
                            {evenementsRedoutes.length > 0 ? (
                              <select id={`r-er-${r.id}`} value={r.evenementRedouteRef || ''}
                                onChange={e => updateRisque(r.id, 'evenementRedouteRef', e.target.value)}
                                className="input text-sm">
                                <option value="">{t.workshop.a5.selectERPh}</option>
                                {evenementsRedoutes.map((er: any) => (
                                  <option key={er.id} value={er.id}>{er.description}</option>
                                ))}
                              </select>
                            ) : <p className="text-sm text-gray-600">{t.workshop.a5.completeA1}</p>}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="label" htmlFor={`r-nom-${r.id}`}>{t.workshop.nameLabel}</label>
                            <input id={`r-nom-${r.id}`} value={r.nom} onChange={e => updateRisque(r.id, 'nom', e.target.value)}
                              className="input text-sm" placeholder={t.ph.a5Feared} />
                            {taxo.length > 0 && (
                              <div className="mt-2">
                                <label className="label" htmlFor={`r-taxo-${r.id}`}>{t.workshop.a5.categorieLabel}</label>
                                <select id={`r-taxo-${r.id}`} value={r.taxonomieCode || ''} onChange={e => updateRisque(r.id, 'taxonomieCode', e.target.value || null)}
                                  className="input text-sm">
                                  <option value="">{t.workshop.a5.categorieNone}</option>
                                  {taxo.filter(x => x.actif !== false).map(x => (
                                    <option key={x.code} value={x.code}>{taxonomieLabel(x, trTaxo)}</option>
                                  ))}
                                </select>
                                <p className="text-sm text-gray-600 mt-1">{t.workshop.a5.categorieHint}</p>
                              </div>
                            )}
                          </div>
                          <div>
                            <label className="label" htmlFor={`r-strat-${r.id}`}>{t.workshop.a5.stratLabel}</label>
                            <select id={`r-strat-${r.id}`} value={r.strategie} onChange={e => updateRisque(r.id, 'strategie', e.target.value)}
                              className="input text-sm">
                              {strategies.map(s => (
                                <option key={s.value} value={s.value}>
                                  {t.workshop.a5.stratLabels[s.value as keyof typeof t.workshop.a5.stratLabels] ?? s.label} — {s.description}
                                </option>
                              ))}
                            </select>
                            <p className="text-sm text-gray-600 mt-1">
                              {t.workshop.a5.stratConseil[r.strategie as keyof typeof t.workshop.a5.stratConseil]}
                            </p>
                            {(r.strategie === 'ACCEPTER' || r.strategie === 'TRANSFERER' || r.strategie === 'REFUSER') && (
                              <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-sm p-2 mt-1.5">
                                <ClipboardList size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> <TexteGras texte={(t.workshop.a5.stratPlanAction as Record<string, string>)[r.strategie]} />
                              </p>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="label" htmlFor={`r-desc-${r.id}`}>{t.workshop.a5.riskDescLabel}</label>
                          <textarea id={`r-desc-${r.id}`} value={r.description} onChange={e => updateRisque(r.id, 'description', e.target.value)}
                            className="input text-sm resize-none" rows={2} placeholder={t.workshop.a5.riskDescPh} />
                        </div>

                        {/* Cotation : mêmes critères sur la même ligne, avant à gauche, après à droite. */}
                        <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-gray-200 bg-white p-4 sm:gap-x-8">
                          <h3 className="text-base font-semibold text-gray-900">{t.workshop.a5.initialRiskTitle}</h3>
                          <h3 className="text-base font-semibold text-gray-900">{t.workshop.a5.residualRiskTitle}</h3>
                          <CurseurCotation max={NIVEAUX_GRAVITE.length} libelle={t.workshop.a5.graviteLabel} onChange={n => updateRisque(r.id, 'gravite', n)}
                            valeur={{ code: 'G', niveau: r.gravite, texte: NIVEAUX_GRAVITE[r.gravite - 1]?.label }} />
                          <CurseurCotation max={NIVEAUX_GRAVITE.length} libelle={t.workshop.a5.graviteResLabel} onChange={n => updateRisque(r.id, 'graviteResiduelle', n)}
                            valeur={{ code: 'G', niveau: r.graviteResiduelle || 2, texte: NIVEAUX_GRAVITE[(r.graviteResiduelle || 2) - 1]?.label }} />
                          <CurseurCotation max={NIVEAUX_GRAVITE.length} libelle={t.workshop.a5.vraisLabel} onChange={n => updateRisque(r.id, 'vraisemblance', n)}
                            valeur={{ code: 'V', niveau: r.vraisemblance, texte: NIVEAUX_VRAISEMBLANCE[r.vraisemblance - 1]?.label }} />
                          <CurseurCotation max={NIVEAUX_GRAVITE.length} libelle={t.workshop.a5.vraisResLabel} onChange={n => updateRisque(r.id, 'vraisemblanceResiduelle', n)}
                            valeur={{ code: 'V', niveau: r.vraisemblanceResiduelle || 1, texte: NIVEAUX_VRAISEMBLANCE[(r.vraisemblanceResiduelle || 1) - 1]?.label }} />
                          {niveau && <p className="flex items-center gap-2 text-base font-semibold text-gray-900"><PointNiveau niveau={niveau} />{r.niveauRisque}/{scoreMax} — {nomPalier(niveau)}</p>}
                          {niveauResiduel ? (
                            <p className="flex items-center gap-2 text-base font-semibold text-gray-900">
                              <PointNiveau niveau={niveauResiduel} />{r.niveauResiduel}/{scoreMax} — {nomPalier(niveauResiduel)}
                              {reduction > 0 && <span className="ml-2 text-sm text-gray-700">(-{reduction}%)</span>}
                            </p>
                          ) : <p className="text-sm text-gray-600">{t.workshop.a5.notEvaluated}</p>}
                        </div>

                        {/* Vulnérabilités résiduelles & Facteurs aggravants (FM) */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="p-3 bg-white border border-gray-200 rounded-lg">
                            <div className="flex items-center justify-between mb-2">
                              <h3 className="text-base font-semibold text-gray-900">{t.workshop.a5.vulnResTitle}</h3>
                              <button type="button" onClick={() => addVulnResiduelle(r.id)} aria-label={`${t.workshop.a5.addBtn} — ${t.workshop.a5.vulnResTitle}`} className={LIEN_ACTION}>{t.workshop.a5.addBtn}</button>
                            </div>
                            <p className="text-sm text-gray-600 mb-2">{t.workshop.a5.vulnResDesc}</p>
                            <div className="space-y-1">
                              {(r.vulnerabilitesResiduelles || []).map((v: any) => (
                                <div key={v.id} className="flex items-center gap-2">
                                  <input value={v.description}
                                    onChange={e => updateVulnResiduelle(r.id, v.id, 'description', e.target.value)}
                                    aria-label={t.workshop.a5.vulnResPh} className="input text-sm flex-1" placeholder={t.workshop.a5.vulnResPh} />
                                  <button aria-label={t.delete} onClick={() => setRisques(prev => prev.map(rr => rr.id === r.id ? {
                                    ...rr, vulnerabilitesResiduelles: rr.vulnerabilitesResiduelles.filter((x: any) => x.id !== v.id)
                                  } : rr))} className={ICONE_SUPPR}><X size={18} aria-hidden="true" /></button>
                                </div>
                              ))}
                              {!(r.vulnerabilitesResiduelles?.length) && <p className="text-sm text-gray-600">{t.workshop.a5.vulnResNone}</p>}
                            </div>
                          </div>

                          <div className="p-3 bg-white border border-gray-200 rounded-lg">
                            <div className="flex items-center justify-between mb-2">
                              <h3 className="text-base font-semibold text-gray-900">{t.workshop.a5.facteurTitle}</h3>
                              <button type="button" onClick={() => addFacteurAggravant(r.id)} aria-label={`${t.workshop.a5.addBtn} — ${t.workshop.a5.facteurTitle}`} className={LIEN_ACTION}>{t.workshop.a5.addBtn}</button>
                            </div>
                            <p className="text-sm text-gray-600 mb-2">{t.workshop.a5.facteurDesc}</p>
                            <div className="space-y-1">
                              {(r.facteursAggravants || []).map((f: any) => (
                                <div key={f.id} className="flex items-center gap-2">
                                  <input value={f.description}
                                    onChange={e => setRisques(prev => prev.map(rr => rr.id === r.id ? {
                                      ...rr, facteursAggravants: rr.facteursAggravants.map((x: any) => x.id === f.id ? { ...x, description: e.target.value } : x)
                                    } : rr))}
                                    aria-label={t.workshop.a5.facteurPh} className="input text-sm flex-1" placeholder={t.workshop.a5.facteurPh} />
                                  <button aria-label={t.delete} onClick={() => setRisques(prev => prev.map(rr => rr.id === r.id ? {
                                    ...rr, facteursAggravants: rr.facteursAggravants.filter((x: any) => x.id !== f.id)
                                  } : rr))} className={ICONE_SUPPR}><X size={18} aria-hidden="true" /></button>
                                </div>
                              ))}
                              {!(r.facteursAggravants?.length) && <p className="text-sm text-gray-600">{t.workshop.a5.facteurNone}</p>}
                            </div>
                          </div>
                        </div>

                        {/* Justification de l'acceptation du risque résiduel */}
                        <div>
                          <label className="label" htmlFor={`r-justif-${r.id}`}>{t.workshop.a5.justifLabel}</label>
                          <textarea id={`r-justif-${r.id}`} value={r.justificationResiduelle || ''}
                            onChange={e => updateRisque(r.id, 'justificationResiduelle', e.target.value)}
                            className="input text-sm resize-none" rows={2}
                            placeholder={t.workshop.a5.justifPh} />
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          </ZoneEdition>

          {editable && (
            <QualificationRisksAtelier5
              analyseId={analyseId}
              existingRuleIds={risques.flatMap(r => (typeof r.qualificationRuleId === 'string' && r.qualificationRuleId ? [r.qualificationRuleId] : []))}
              onAdd={addQualificationRisks}
            />
          )}

          {/* Import depuis scénarios opérationnels (A4 réalisé, y compris en mode Flash) : ouvert tant qu'il en reste. */}
          {scenariosOp.length > 0 && (
            <SectionRepliable titre={t.workshop.a5.soImportTitle} resume={resumeImport(scenariosImportes, scenariosOp.length)}
              ouvertParDefaut={risques.length === 0 || scenariosImportes < scenariosOp.length}>
              <ZoneEdition editable={editable}>
              <ul className="divide-y divide-gray-200">
                {scenariosOp.map((so: any) => (
                  <li key={so.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                    <span className="min-w-48 flex-1 text-base text-gray-800">{so.nom}</span>
                    <span className="text-sm text-gray-600">{(so.vraisemblance || 2) * (so.gravite || 3)}/{scoreMax}</span>
                    {risques.some(r => r.scenarioOpId === so.id) ? (
                      <span className="inline-flex items-center gap-1 text-sm text-gray-700"><Check size={16} className="text-green-700" aria-hidden="true" />{t.workshop.a5.soImported}</span>
                    ) : (
                      <button type="button" onClick={() => addRisque(so)} className="btn-secondary px-3 py-1.5 text-sm pointer-coarse:min-h-11">{t.workshop.a5.soImportBtn}</button>
                    )}
                  </li>
                ))}
              </ul>
              </ZoneEdition>
            </SectionRepliable>
          )}

          <BoutonConsultation onClick={goToMesures5} className="btn-primary">{`${t.workshop.a5.mesuresTitle} →`}</BoutonConsultation>
        </div>
      )}

      {/* ── MESURES ─────────────────────────────────────────────────────── */}
      {tab === 'mesures' && (
        <div className="space-y-4">
          <ZoneEdition editable={editable}>
          <div className="card p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className={TITRE}>{t.workshop.a5.measPlanTitle} ({mesures.length})</h2>
              <button type="button" onClick={() => addMesure()} className="btn-secondary text-sm pointer-coarse:min-h-11">{t.workshop.a5.measAddCustomBtn}</button>
            </div>
            {mesures.length === 0 && <p className="py-4 text-base text-gray-600">{t.workshop.a5.measEmpty}</p>}
            <div className="space-y-3">
              {[...mesures].sort((a, b) => a.priorite - b.priorite).map(m => (
                <div
                  key={m.id}
                  id={`mesure-${m.id}`}
                  className={`flex items-start gap-2 rounded-lg border p-3 scroll-mt-20 transition-colors duration-500 sm:p-4 ${
                    highlightId === `mesure-${m.id}`
                      ? 'bg-ebios-50 border-ebios-400 shadow-md ring-2 ring-ebios-300'
                      : 'bg-white border-gray-200'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <Champ id={`m-nom-${m.id}`} libelle={t.workshop.a5.measNamePh} className={m.statut !== 'REALISE' ? 'sm:col-span-3' : 'sm:col-span-4'}>
                        <AutocompleteInput id={`m-nom-${m.id}`} field="mesure" lang={locale} value={m.nom} onChange={v => updateMesure(m.id, "nom", v)}
                          aria-label={t.workshop.a5.measNamePh} className="input text-base font-medium" />
                      </Champ>
                      {/* Priorité, responsable, entité et échéance — masqués si la mesure est REALISE */}
                      {m.statut !== 'REALISE' && (
                        <Champ id={`m-prio-${m.id}`} libelle={t.workshop.a5.priorityLabel}>
                          <select id={`m-prio-${m.id}`} value={m.priorite} onChange={e => updateMesure(m.id, 'priorite', parseInt(e.target.value))}
                            aria-label={t.a11y.measurePriority} className="input">
                            {PRIORITES_MESURE.map((p, i) => <option key={p} value={i + 1}>{t.workshop.a3.measPriorites[p]}</option>)}
                          </select>
                        </Champ>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-sm font-medium text-gray-700">{t.workshop.a5.statusLabel}</span>
                      <div className="flex flex-wrap gap-1" role="group" aria-label={t.a11y.measureStatus}>
                        {STATUTS_MESURE.map(s => (
                          <button key={s.value} type="button" onClick={() => updateMesure(m.id, 'statut', s.value)} aria-pressed={m.statut === s.value}
                            className={`min-h-8 rounded-lg border px-2.5 text-sm transition-colors pointer-coarse:min-h-11 ${
                              m.statut === s.value
                                ? 'border-ebios-700 bg-ebios-50 font-semibold text-ebios-700 dark:border-ebios-300'
                                : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                            }`}>
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {/* Lien vers risque */}
                      {risques.length > 0 && (
                        <Champ id={`m-risque-${m.id}`} libelle={t.workshop.a5.measRisqueLabel} className="sm:col-span-2">
                          <select id={`m-risque-${m.id}`} value={m.risqueId || ''} onChange={e => updateMesure(m.id, 'risqueId', e.target.value)}
                            aria-label={t.workshop.a5.measRisqueLabel} className="input">
                            <option value="">{t.workshop.a5.measRisquePh}</option>
                            {risques.map(r => <option key={r.id} value={r.id}>{r.nom}</option>)}
                          </select>
                        </Champ>
                      )}
                      <Champ id={`m-type-${m.id}`} libelle={t.workshop.a5.typeLabel}>
                        <select id={`m-type-${m.id}`} value={m.type} onChange={e => updateMesure(m.id, 'type', e.target.value)}
                          aria-label={t.a11y.measureType} className="input">
                          {TYPES_MESURE.map(tm => <option key={tm.value} value={tm.value}>{tm.label}</option>)}
                        </select>
                      </Champ>
                      {/* Catégorie EBIOS (gouvernance/protection/défense/résilience) — EXI_M5_06 */}
                      <Champ id={`m-cat-${m.id}`} libelle={t.workshop.a5.measureCategoryLabel}>
                        <select id={`m-cat-${m.id}`} value={normalizeCategorieMesure(m.categorieEbios)} onChange={e => updateMesure(m.id, 'categorieEbios', e.target.value)}
                          aria-label={t.workshop.a5.measureCategoryLabel} className="input">
                          {CATEGORIES_MESURE.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                        </select>
                      </Champ>
                      {m.statut !== 'REALISE' && (
                        <>
                          <Champ id={`m-resp-${m.id}`} libelle={t.workshop.a5.responsibleLabel} className="lg:col-span-2">
                            <input id={`m-resp-${m.id}`} value={m.responsable ?? ''} onChange={e => updateMesure(m.id, 'responsable', e.target.value)}
                              aria-label={t.workshop.a5.measResponsablePh} className="input" />
                          </Champ>
                          <Champ id={`m-entite-${m.id}`} libelle={t.workshop.a5.measEntitePh}>
                            <input id={`m-entite-${m.id}`} list={`entites-${m.id}`} value={m.entite ?? ''} onChange={e => updateMesure(m.id, 'entite', e.target.value)}
                              aria-label={t.workshop.a5.measEntitePh} className="input" />
                            <datalist id={`entites-${m.id}`}>
                              {entitesOrg.map(e => <option key={e} value={e} />)}
                            </datalist>
                          </Champ>
                          <Champ id={`m-ech-${m.id}`} libelle={t.workshop.a5.deadlineLabel}>
                            <input id={`m-ech-${m.id}`} type="date" value={m.echeance ?? ''} onChange={e => updateMesure(m.id, 'echeance', e.target.value)}
                              aria-label={t.a11y.measureDueDate} className="input" />
                          </Champ>
                        </>
                      )}
                    </div>
                  </div>
                  <button type="button" aria-label={`${t.delete} — ${m.nom || t.workshop.a5.thMesure}`} onClick={() => setPendingDelete({ msg: t.deleteDialog.mesure, action: () => setMesures(prev => prev.filter(x => x.id !== m.id)) })}
                    className={ICONE_SUPPR}><X size={18} aria-hidden="true" /></button>
                </div>
              ))}
            </div>
          </div>
          </ZoneEdition>

          {(aipdPertinente || regObligations.length > 0 || usageNotes.length > 0 || isJuridique) && (
            <div className="card divide-y divide-gray-200">
            {aipdPertinente && (
              <div className="p-4">
                <p className="text-base font-semibold text-gray-900"><FileText size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a5.aipdTitle}</p>
                <p className="text-sm text-gray-700 mt-1">{t.workshop.a5.aipdText}</p>
              </div>
            )}
            {regObligations.length > 0 && (
              <div className="p-4">
                <p className="text-base font-semibold text-gray-900"><Scale size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a5.reg.title}</p>
                <ul className="mt-1.5 space-y-1 list-disc list-inside">
                  {regObligations.map(id => (
                    <li key={id} className="text-sm text-gray-700">{(t.workshop.a5.reg as Record<string, string>)[id]}</li>
                  ))}
                </ul>
              </div>
            )}
            {usageNotes.length > 0 && (
              <div className="p-4">
                <p className="text-base font-semibold text-gray-900"><Files size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a5.usage.title}</p>
                <ul className="mt-1.5 space-y-1 list-disc list-inside">
                  {usageNotes.map(id => (
                    <li key={id} className="text-sm text-gray-700">{(t.workshop.a5.usage as Record<string, string>)[id]}</li>
                  ))}
                </ul>
              </div>
            )}
            {isJuridique && (
              <div className="p-4">
                <p className="text-base font-semibold text-gray-900"><BookOpen size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a5.resJuridiqueTitle}</p>
                <p className="text-sm text-gray-700 mt-1">{t.workshop.a5.resJuridiqueText}</p>
                <a href="https://cyber.gouv.fr/publications" target="_blank" rel="noopener noreferrer" className="text-sm text-ebios-700 underline font-medium mt-1 inline-block">
                  cyber.gouv.fr/publications ↗
                </a>
              </div>
            )}
            </div>
          )}

          {editable && <SectorMeasuresPanel items={sectorMeasures} existingNames={mesures.map((m: any) => String(m.nom ?? ''))} onAdd={addSectorMeasure} ouvertParDefaut={mesures.length === 0} />}

          {/* Écarts du socle (non-conformités A1) à traiter — importables comme mesures (issue #3) */}
          {nonConformites.length > 0 && (
            <SectionRepliable titre={t.workshop.a5.ecartsTitle} ouvertParDefaut={mesures.length === 0}
              resume={resumeImport(nonConformites.filter(nc => ecartsImportes.has(nc.ref)).length, nonConformites.length)}>
              <ZoneEdition editable={editable}>
              <p className="text-sm text-gray-600">{t.workshop.a5.ecartsIntro}</p>
              <ul className="divide-y divide-gray-200">
                {nonConformites.map(nc => (
                  <li key={nc.ref} className="flex items-center justify-between gap-3 py-1">
                    <span className="flex min-w-0 gap-2 text-sm text-gray-800">
                      <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${nc.statut === 'non_conforme' ? 'bg-red-500' : 'bg-amber-500'}`} />
                      <span className="min-w-0">
                        <span className="mr-1 text-gray-600">{nc.ref}</span><span>{nc.nom}</span>
                        <span className="ml-1 text-gray-600">({(t.conformite.statuts as Record<string, string>)[nc.statut] ?? nc.statut})</span>
                      </span>
                    </span>
                    {ecartsImportes.has(nc.ref) ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-sm text-gray-700"><Check size={16} className="text-green-700" aria-hidden="true" />{t.workshop.a5.ecartImported}</span>
                    ) : (
                      <button type="button" onClick={() => addMesureFromEcart(nc)} aria-label={`${t.workshop.a5.ecartAddBtn} — ${nc.ref} ${nc.nom}`} className={LIEN_ACTION}>+ {t.workshop.a5.ecartAddBtn}</button>
                    )}
                  </li>
                ))}
              </ul>
              </ZoneEdition>
            </SectionRepliable>
          )}

          <SectionRepliable titre={t.workshop.a5.measRecoTitle} ouvertParDefaut={mesures.length === 0}
            resume={activeFramework ? FRAMEWORK_META[activeFramework].nom : undefined}>
            <ZoneEdition editable={editable}>
            <div>
              <p className="mb-2 text-sm text-gray-600">{t.workshop.a5.chooseRef}</p>
              {analyse?.secteur && recommendedFw.length > 0 && (
                <p className="text-sm text-gray-700 mb-2">
                  <Star size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a1.recommendedBadge} ({analyse.secteur}) : {recommendedFw.map(fid => FRAMEWORK_META[fid].nom).join(', ')}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(FRAMEWORK_META) as FrameworkId[])
                  .filter(id => id !== 'CUSTOM')
                  .map(fid => {
                    const meta = FRAMEWORK_META[fid]
                    const isActive = activeFramework === fid
                    const isReco = recommendedFw.includes(fid)
                    return (
                      <BoutonConsultation
                        key={fid}
                        onClick={() => setActiveFramework(isActive ? null : fid)}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${
                          isActive
                            ? 'bg-ebios-700 text-white border-ebios-700'
                            : isReco
                              ? 'bg-white text-ebios-700 border-ebios-400 hover:bg-ebios-50'
                              : 'bg-white text-gray-700 border-gray-300 hover:bg-ebios-50'
                        }`}
                      >
                        {isReco && !isActive && <span title={t.workshop.a1.recommendedBadge}><Star size={16} aria-hidden="true" /></span>}
                        <span>{meta.nom}</span>
                      </BoutonConsultation>
                    )
                  })}
              </div>
            </div>

            {/* Panel référentiel sélectionné (nom, version et nombre de contrôles dans son en-tête) */}
            {activeFramework && (
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-gray-600">{t.workshop.a5.frameworkAddDesc}</p>
                  <BoutonConsultation onClick={() => setActiveFramework(null)} className="text-sm text-ebios-700 underline">
                    {t.workshop.a5.measRefHide}
                  </BoutonConsultation>
                </div>
                <FrameworkControlsPanel
                  frameworkId={activeFramework}
                  customControles={analyse?.cadrage?.customControles}
                  onSelect={addMesureISO27001}
                  actionLabel={t.workshop.addExample}
                />
              </div>
            )}

            {/* Couverture NIS2 Art. 21 — mapping indicatif du référentiel actif */}
            {activeFramework && activeFramework !== 'CUSTOM' && (
              <div className="mt-4 border border-gray-200 rounded-lg p-3">
                <BoutonConsultation
                  onClick={() => setShowNis2(v => !v)}
                  className="flex flex-wrap items-center justify-between gap-2 w-full text-left"
                >
                  <span className="text-sm font-semibold text-gray-900">
                    {t.workshop.a5.nis2Title} — {nis2CoveredCnt}/10
                  </span>
                  <span className="text-sm text-ebios-700 underline">
                    {showNis2 ? t.workshop.hideExamples : t.workshop.showExamples}
                  </span>
                </BoutonConsultation>
                {showNis2 && (
                  <div className="mt-2">
                    <p className="text-sm text-gray-700 mb-2">{activeFramework === 'RECYF' ? t.workshop.a5.nis2IntroRecyf : t.workshop.a5.nis2Intro}</p>
                    <ul className="space-y-1">
                      {nis2Coverage.map(m => (
                        <li key={m.id} className="flex items-start gap-2 text-sm">
                          <span className={m.covered ? 'text-emerald-700' : 'text-gray-600'}>
                            {m.covered ? '✓' : '○'}
                          </span>
                          <span className={m.covered ? 'text-gray-700' : 'text-gray-600'}>
                            <span className="font-semibold uppercase">{m.id})</span> {nis2LabelFor(m, locale)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            </ZoneEdition>
          </SectionRepliable>

          <BoutonConsultation onClick={() => setTab('synthese')} className="btn-primary">{`${t.workshop.a5.planTitle} →`}</BoutonConsultation>
        </div>
      )}

      {/* ── SYNTHÈSE ─────────────────────────────────────────────────────── */}
      {tab === 'synthese' && (
        <div className="space-y-6">
          <dl className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4 sm:p-5">
            {[
              { label: t.workshop.a5.synthStatRisks,    value: risques.length },
              { label: t.workshop.a5.synthStatCritical.replace('{niveau}', nomPalier(niveauxDeRisque(scaleConfig).at(-1)!)), value: risques.filter(r => niveauBrut(r)?.tier === 'critique').length, critique: true },
              { label: t.workshop.a5.synthStatMeas,     value: mesures.length },
              { label: t.workshop.a5.synthStatP1,       value: mesures.filter(m => m.priorite === 1).length },
            ].map(s => (
              <div key={s.label} className="flex flex-col-reverse justify-end">
                <dt className="text-sm text-gray-600">{s.label}</dt>
                <dd className={`text-2xl font-bold ${s.critique && s.value > 0 ? 'text-red-700' : 'text-gray-900'}`}>{s.value}</dd>
              </div>
            ))}
          </dl>

          {/* Réduction des risques */}
          {risques.length > 0 && risques.some(r => r.niveauResiduel) && (
            <div className="card p-4 sm:p-5">
              <h2 className={`${TITRE} mb-2`}>{t.workshop.a5.reductionTitle}</h2>
              <ul className="divide-y divide-gray-200">
                {risques.map(r => {
                  const reduction = r.niveauResiduel ? Math.round(((r.niveauRisque - r.niveauResiduel) / r.niveauRisque) * 100) : 0
                  return (
                    <li key={r.id} className="flex flex-col gap-2 py-3 lg:flex-row lg:items-center lg:gap-4">
                      <span className="flex min-w-0 flex-1 gap-2 text-base text-gray-800">
                        <span className="font-semibold text-gray-600">{refs.get(r.id)}</span>{' '}
                        <span className="min-w-0 wrap-break-word">{r.nom}</span>
                      </span>
                      <LectureNiveaux trad={t.niveauxRisque} brut={niveauBrut(r)} scoreBrut={r.niveauRisque}
                        residuel={niveauApres(r)} scoreResiduel={r.niveauResiduel}
                        titreBrut={t.workshop.a5.initialRiskTitle} titreResiduel={t.workshop.a5.residualRiskTitle}>
                        {r.niveauResiduel
                          ? <span className="text-sm font-semibold text-gray-700">{reduction > 0 ? `-${reduction}%` : '±0%'}</span>
                          : <><span className="text-sm text-gray-600" aria-hidden="true">→</span><span className="text-sm text-gray-600">{t.workshop.a5.notEvaluated}</span></>}
                        <span className={`${PASTILLE} border border-gray-300 text-gray-700`}>{libelleStrategie(r.strategie)}</span>
                      </LectureNiveaux>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {/* Côte à côte seulement si les deux grilles tiennent en entier (largeur du bloc, pas de l'écran). */}
          {risques.length > 0 && (
            <div className="@container">
              <div className={`grid grid-cols-1 gap-6 ${(scaleConfig?.nbNiveaux ?? 4) <= 4 ? '@5xl:grid-cols-2' : ''}`}>
                <div className="card min-w-0 p-3 sm:p-5">
                  <h2 className={`${TITRE} mb-3`}>{t.workshop.a5.matrixInitialTitle}</h2>
                  <RiskMatrix compacteMobile config={scaleConfig} risks={risques.map(r => ({ nom: r.nom, vraisemblance: r.vraisemblance, gravite: r.gravite, ref: refs.get(r.id) }))} />
                </div>
                <div className="card min-w-0 p-3 sm:p-5">
                  <h2 className={`${TITRE} mb-3`}>{t.workshop.a5.matrixResidualTitle}</h2>
                  <RiskMatrix compacteMobile config={scaleConfig} risks={risques.map(r => ({
                    nom: r.nom,
                    vraisemblance: r.vraisemblanceResiduelle || r.vraisemblance,
                    gravite: r.graviteResiduelle || r.gravite,
                    ref: refs.get(r.id),
                  }))} />
                </div>
              </div>
            </div>
          )}

          <div className="card p-4 sm:p-5">
            <h2 className={`${TITRE} mb-4`}>{t.workshop.a5.stratRepartTitle}</h2>
            <div className="flex flex-wrap gap-3">
              {strategies.map(s => {
                const count = risques.filter(r => r.strategie === s.value).length
                return (
                  <div key={s.value} className={`flex items-center gap-2 px-3 py-2 rounded-lg ${s.color}`}>
                    <span className="text-lg font-bold">{count}</span>
                    <span className="text-sm font-medium">
                      {libelleStrategie(s.value)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Plan d'action prioritaire : tableau, ou une fiche par mesure sur mobile (mêmes cellules, libellées). */}
          {mesures.filter(m => m.priorite <= 2).length > 0 && (
            <div className="card p-4 sm:p-5">
              <h2 className={`${TITRE} mb-3`}>{t.workshop.a5.actionPlanTitle}</h2>
              <table role="table" className="w-full text-sm max-md:block">
                <thead role="rowgroup" className="bg-gray-50 text-gray-600 max-md:sr-only">
                  <tr role="row">
                    {colonnesPlan.map(c => <th key={c} role="columnheader" scope="col" className="p-2 text-left font-medium">{c}</th>)}
                  </tr>
                </thead>
                <tbody role="rowgroup" className="divide-y divide-gray-200 max-md:block">
                  {[...mesures].filter(m => m.priorite <= 2).sort((a, b) => a.priorite - b.priorite).map(m => (
                    <tr key={m.id} role="row" className="max-md:block max-md:py-3">
                      {[
                        m.nom,
                        t.workshop.a3.measPriorites[PRIORITES_MESURE[m.priorite - 1]] ?? `P${m.priorite}`,
                        m.responsable || '—',
                        m.entite || '—',
                        dateLisible(m.echeance, locale),
                        STATUTS_MESURE.find(s => s.value === m.statut)?.label ?? '—',
                      ].map((v, i) => (
                        <td key={colonnesPlan[i]} role="cell" className={`p-2 align-top text-gray-700 max-md:flex max-md:gap-2 max-md:px-0 max-md:py-0.5 ${i === 0 ? 'font-medium' : ''}`}>
                          {i > 0 && <span className="w-28 shrink-0 text-gray-600 md:hidden" aria-hidden="true">{colonnesPlan[i]}</span>}
                          <span className="min-w-0 wrap-break-word">{v}</span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <ExportButtons analyseId={analyseId} analyseName={analyse.nom} />
            {editable && (
              <button type="button" onClick={() => save(true)} disabled={saving} className="btn-primary min-h-11 px-6 text-base max-sm:w-full">
                {saving ? t.workshop.saving : t.workshop.saveDone}
              </button>
            )}
          </div>
        </div>
      )}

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
