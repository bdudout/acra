'use client'

import SecteursMasquesEditor from '@/components/SecteursMasquesEditor'
import TierIdentityPanel from '@/components/TierIdentityPanel'
import RisquesProjetDefautEditor from '@/components/RisquesProjetDefautEditor'
import SectorSettings from '@/components/SectorSettings'
import PlanificationSettings from '@/components/PlanificationSettings'
import { resolveIsAdmin } from '@/lib/effective-admin'
import { Lock, Palette, X } from 'lucide-react'
import { useState, useEffect } from 'react'
import { sanitizeTaxonomie, type TaxonomieNode } from '@/lib/taxonomie'
import TaxonomieEditor from '@/components/TaxonomieEditor'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Navbar from '@/components/Navbar'
import { useTranslation } from '@/lib/i18n/context'
import { readableTextColor } from '@/lib/contrast-color'
import {
  getRiskLevel,
  buildDefaultQualitativeMatrix,
  type MatriceMode,
  type QualitativeCell,
} from '@/lib/risk-scale'
import type { TypeImpact, ReferentielActif, StrategieTraitement } from '@/lib/org-config-defaults'
import { EXEMPLES_CATEGORIES, getCategoryDef, type CategoryDef, type FieldSchema } from '@/lib/exemples-ateliers'
import { defaultExemplesFor, type ExemplesTranslations } from '@/lib/exemples-defaults'
import { useEbiosData } from '@/lib/i18n/use-ebios-data'
import ConfirmDialog from '@/components/ConfirmDialog'
import EchellesEcosystemeEditor from '@/components/config/EchellesEcosystemeEditor'
import MaturityScaleEditor from '@/components/config/MaturityScaleEditor'
import QualificationQuestionnaireEditor from '@/components/QualificationQuestionnaireEditor'
import { QUALIFICATION_QUESTIONS, type QualificationConfig } from '@/lib/qualification'
import Link from 'next/link'
import { ARCHI_PATTERNS, normalizePatterns, PATTERNS_MAX_MAX, patternLabel } from '@/lib/patterns-archi'
import { grouperParMenu, menuDuChamp, type MenuFonctionnalite } from '@/lib/fonctionnalites-menus'
import { NIVEAUX_QUATRE_YEUX, ACTIONS_QUATRE_YEUX, estNiveauQuatreYeux, nettoyerActionsQuatreYeux, type NiveauQuatreYeux, type ActionQuatreYeux } from '@/lib/quatre-yeux-config'
import OptionsGoldenEditor from '@/components/config/OptionsGoldenEditor'
import { resoudreOptionsGolden, type OptionsGolden } from '@/lib/options-golden'

// ─── Types ───────────────────────────────────────────────────────────────────

interface NiveauEchelle {
  niveau: number
  label: string
  description: string
  couleur: string
}

interface SeuilMatrice {
  scoreMin: number
  scoreMax: number
  label: string
  couleur: string
}

interface Config {
  nbNiveaux: number
  echelleGravite: NiveauEchelle[]
  echelleVraisemblance: NiveauEchelle[]
  seuilsMatrice: SeuilMatrice[]
  matriceMode: MatriceMode
  matriceQualitative: QualitativeCell[] | null
}

// ─── Défauts ─────────────────────────────────────────────────────────────────

const DEFAUT_4: Config = {
  nbNiveaux: 4,
  echelleGravite: [
    { niveau: 1, label: 'Mineure',    description: 'Conséquences négligeables. Aucun impact opérationnel.',                couleur: '#22c55e' },
    { niveau: 2, label: 'Limitée',    description: 'Conséquences significatives mais limitées. Mode dégradé.',             couleur: '#f59e0b' },
    { niveau: 3, label: 'Importante', description: 'Conséquences importantes. Forte dégradation, mode très dégradé.',      couleur: '#f97316' },
    { niveau: 4, label: 'Critique',   description: 'Conséquences désastreuses, survie de l\'organisation menacée.',         couleur: '#ef4444' },
  ],
  echelleVraisemblance: [
    { niveau: 1, label: 'Minime',       description: 'L\'événement ne devrait pas se produire. Précédents rares.',         couleur: '#22c55e' },
    { niveau: 2, label: 'Significative',description: 'L\'événement pourrait se produire. Quelques précédents.',            couleur: '#f59e0b' },
    { niveau: 3, label: 'Forte',        description: 'L\'événement devrait se produire. Précédents fréquents.',            couleur: '#f97316' },
    { niveau: 4, label: 'Maximale',     description: 'L\'événement se produira certainement. Attaques en cours.',          couleur: '#ef4444' },
  ],
  seuilsMatrice: [
    { scoreMin: 1,  scoreMax: 4,  label: 'Faible',   couleur: '#22c55e' },
    { scoreMin: 5,  scoreMax: 8,  label: 'Modéré',   couleur: '#f59e0b' },
    { scoreMin: 9,  scoreMax: 12, label: 'Élevé',    couleur: '#f97316' },
    { scoreMin: 13, scoreMax: 25, label: 'Critique',  couleur: '#ef4444' },
  ],
  matriceMode: 'QUANTITATIVE',
  matriceQualitative: null,
}

const DEFAUT_5: Config = {
  nbNiveaux: 5,
  echelleGravite: [
    { niveau: 1, label: 'Mineure',         description: 'Conséquences négligeables. Aucun impact opérationnel.',                        couleur: '#22c55e' },
    { niveau: 2, label: 'Significative',   description: 'Conséquences significatives mais limitées. Mode dégradé.',                    couleur: '#84cc16' },
    { niveau: 3, label: 'Grave',           description: 'Conséquences importantes. Forte dégradation, mode très dégradé.',              couleur: '#f59e0b' },
    { niveau: 4, label: 'Critique',        description: 'Conséquences désastreuses, survie de l\'organisation menacée.',                 couleur: '#ef4444' },
    { niveau: 5, label: 'Catastrophique',  description: 'Conséquences sectorielles ou régaliennes au-delà de l\'organisation.',         couleur: '#7f1d1d' },
  ],
  echelleVraisemblance: [
    { niveau: 1, label: 'Très improbable', description: 'L\'événement ne devrait pas se produire. Aucun précédent.',                   couleur: '#22c55e' },
    { niveau: 2, label: 'Minime',          description: 'L\'événement ne devrait pas se produire. Précédents rares.',                  couleur: '#84cc16' },
    { niveau: 3, label: 'Significative',   description: 'L\'événement pourrait se produire. Quelques précédents.',                     couleur: '#f59e0b' },
    { niveau: 4, label: 'Forte',           description: 'L\'événement devrait se produire. Précédents fréquents.',                     couleur: '#ef4444' },
    { niveau: 5, label: 'Maximale',        description: 'L\'événement se produira certainement. Attaques en cours.',                   couleur: '#7f1d1d' },
  ],
  seuilsMatrice: [
    { scoreMin: 1,  scoreMax: 4,  label: 'Faible',    couleur: '#22c55e' },
    { scoreMin: 5,  scoreMax: 9,  label: 'Modéré',    couleur: '#f59e0b' },
    { scoreMin: 10, scoreMax: 16, label: 'Élevé',     couleur: '#f97316' },
    { scoreMin: 17, scoreMax: 25, label: 'Critique',  couleur: '#ef4444' },
  ],
  matriceMode: 'QUANTITATIVE',
  matriceQualitative: null,
}

// ─── Composant principal ──────────────────────────────────────────────────────

const SECTIONS_CONFIG = ['echelles', 'options', 'exemples', 'ecosysteme', 'tiers', 'projets'] as const
type SectionConfig = (typeof SECTIONS_CONFIG)[number]

export default function ConfigurationPage() {
  const router = useRouter()
  const { t, locale } = useTranslation()
  // Libellés d'échelle par défaut (« Limitée »…) et codes de traitement (REDUIRE…)
  // traduits dans les noms accessibles ; un libellé personnalisé reste tel quel.
  const trL = (l: string) => (t.scaleDefaults as Record<string, string>)[l] ?? l
  const trStrat = (code: string) => (t.strategyLabels as Record<string, string>)[code] ?? code
  const { CATEGORIES_BIENS_SUPPORTS, TYPES_ACTION_ELEMENTAIRE } = useEbiosData()
  const { data: session } = useSession()
  // Rôle effectif dans l'organisation active (celui des API) ; repli sur le rôle de session le temps du chargement.
  const [activeRole, setActiveRole] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    fetch('/api/org/active', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(d => { if (d && 'activeRole' in d) setActiveRole(d.activeRole) }).catch(() => {})
  }, [])
  const isAdmin = resolveIsAdmin((session?.user as any)?.role, activeRole)
  const isSuperAdmin = (session?.user as any)?.role === 'SUPER_ADMIN'
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  // Identité de l'application (instance, SUPER_ADMIN) — vide = défaut « ACRA ».
  const [brandName, setBrandName] = useState('')
  const [brandBaseline, setBrandBaseline] = useState('')
  const [brandSaved, setBrandSaved] = useState(false)
  const [saved, setSaved] = useState(false)
  const [activeTab, setActiveTab] = useState<'gravite' | 'vraisemblance' | 'matrice' | 'apercu'>('gravite')
  // Onglet principal de la configuration (4 sections)
  const [sectionChoisie, setSection] = useState<SectionConfig>('echelles')
  // Onglet « options » réservé à l'administrateur : pour les autres, un lien direct ouvre « Échelles ».
  const section: SectionConfig = sectionChoisie === 'options' && !isAdmin ? 'echelles' : sectionChoisie
  // Lien direct vers un onglet (ex. /configuration?section=tiers depuis la page Tiers), lu après le montage.
  useEffect(() => { { const sec = new URLSearchParams(window.location.search).get('section'); const cible = SECTIONS_CONFIG.find(s => s === sec); if (cible) setSection(cible) } }, [])

  const [config, setConfig] = useState<Config>(DEFAUT_4)
  // Échelle commune à l'instance : seul le SUPER_ADMIN la modifie dès qu'il y a plusieurs organisations (`modifiable`, renvoyé par l'API).
  const [echellesModifiables, setEchellesModifiables] = useState(true)
  const peutEditerEchelles = isAdmin && echellesModifiables
  const [echellesErreur, setEchellesErreur] = useState(false)

  // ── Entités responsables de mesures ──────────────────────────────────────
  const [entites, setEntites] = useState<string[]>([])
  const [newEntite, setNewEntite] = useState('')
  const [savingEntites, setSavingEntites] = useState(false)
  const [savedEntites, setSavedEntites] = useState(false)

  // ── Types d'impacts & référentiels (#8) ──────────────────────────────────
  const [typesImpacts, setTypesImpacts] = useState<TypeImpact[]>([])
  const [savingImpacts, setSavingImpacts] = useState(false)
  const [savedImpacts, setSavedImpacts] = useState(false)
  const [referentiels, setReferentiels] = useState<ReferentielActif[]>([])
  const [newRef, setNewRef] = useState('')
  const [savingRef, setSavingRef] = useState(false)
  const [savedRef, setSavedRef] = useState(false)
  // ── Options de traitement (stratégies) ───────────────────────────────────
  const [strategies, setStrategies] = useState<StrategieTraitement[]>([])
  const [savingStrat, setSavingStrat] = useState(false)
  const [savedStrat, setSavedStrat] = useState(false)

  // Fonctionnalités optionnelles (toggles)
  const [qualificationActive, setQualificationActive] = useState(false)
  const [qualifQuestionnaire, setQualifQuestionnaire] = useState<QualificationConfig>({ overrides: {}, custom: [] })
  const [qualificationObligatoire, setQualificationObligatoire] = useState(false)
  const [conformiteActive, setConformiteActive] = useState(true)
  const [conformiteNiveau, setConformiteNiveau] = useState('ANALYSE')
  const [conformiteSnapshotMode, setConformiteSnapshotMode] = useState('MANUEL')
  const [conformiteSnapshotPeriode, setConformiteSnapshotPeriode] = useState('MENSUEL')
  const [savingConfOpt, setSavingConfOpt] = useState(false)
  const [conseilsAteliersActive, setConseilsAteliersActive] = useState(true)
  const [acceptationRisquesActive, setAcceptationRisquesActive] = useState(false)
  const [gelApresAcceptationActive, setGelApresAcceptationActive] = useState(false)
  const [interdireAutoApprobation, setInterdireAutoApprobation] = useState(true)
  // Contrôle quatre yeux (D10/D11) : niveau, actions couvertes en mode LIMITE, validation RM/RSSI systématique.
  const [quatreYeuxNiveau, setQuatreYeuxNiveau] = useState<NiveauQuatreYeux>('DESACTIVE')
  const [quatreYeuxActions, setQuatreYeuxActions] = useState<ActionQuatreYeux[]>([])
  const [validationAnalyseSystematique, setValidationAnalyseSystematique] = useState(false)
  // Options de la donnée golden (D14a–D14f) : null tant que la configuration n'est pas chargée.
  const [optionsGolden, setOptionsGolden] = useState<OptionsGolden | null>(null)
  const [petiteStructure, setPetiteStructure] = useState(false)
  const [derogationsActive, setDerogationsActive] = useState(false)
  const [derogationDuree, setDerogationDuree] = useState(180)
  const [derogationAlerte, setDerogationAlerte] = useState(30)
  const [derogationDureeMax, setDerogationDureeMax] = useState(365)
  const [archivageAnnees, setArchivageAnnees] = useState(5)
  const [patternsMax, setPatternsMax] = useState(12)
  const [hiddenPatterns, setHiddenPatterns] = useState<string[]>([])
  const [secteursMasques, setSecteursMasques] = useState<string[] | null>(null)
  const [actionDelais, setActionDelais] = useState({ CRITIQUE: 6, MAJEUR: 12, MODERE: 24 })
  const [derogationWorkflow, setDerogationWorkflow] = useState('RSSI')
  const [derogationDoubleRegard, setDerogationDoubleRegard] = useState(true)
  // Socle GRC
  const [registreRisquesActive, setRegistreRisquesActive] = useState(false)
  const [incidentsActive, setIncidentsActive] = useState(false)
  const [controlePermanentActive, setControlePermanentActive] = useState(false)
  const [auditInterneActive, setAuditInterneActive] = useState(false)
  const [kriActive, setKriActive] = useState(false)
  const [reglementaireActive, setReglementaireActive] = useState(false)
  const [secondeLigneActive, setSecondeLigneActive] = useState(true) // défaut true = mode réglementé
  const [auditeurHorsDefinition, setAuditeurHorsDefinition] = useState(false) // n° 64, défaut false
  const [profilsOperationnelsActive, setProfilsOperationnelsActive] = useState(false)
  const [projets360Active, setProjets360Active] = useState(true)
  const [homologationsActive, setHomologationsActive] = useState(false)
  const [recertificationActive, setRecertificationActive] = useState(false)
  const [registreIaActive, setRegistreIaActive] = useState(false)
  const [campagnesRcsaActive, setCampagnesRcsaActive] = useState(false)
  const [appetenceActive, setAppetenceActive] = useState(false)
  const [rapportsGrcActive, setRapportsGrcActive] = useState(false)
  const [ropaSousTraitantActive, setRopaSousTraitantActive] = useState(false)
  const [strategieActive, setStrategieActive] = useState(true)
  const [strategieCadreFige, setStrategieCadreFige] = useState(true)
  const [adminValideurRisquesActive, setAdminValideurRisquesActive] = useState(false)
  const [soaLectureSeuleActive, setSoaLectureSeuleActive] = useState(false)
  const [plansPrivesSecondeLigneActive, setPlansPrivesSecondeLigneActive] = useState(false)
  const [memeValideurDeuxNiveauxActive, setMemeValideurDeuxNiveauxActive] = useState(false)
  // Écriture refusée (toggle imposé ou interdit par la politique d'instance, 409 module_impose_instance).
  const [featureErreur, setFeatureErreur] = useState<string | null>(null)
  const [mcpActive, setMcpActive] = useState(false)
  // Politique d'instance (SUPER_ADMIN) : { <module>: 'PER_ORG'|'FORCE_ON'|'FORCE_OFF' }.
  const [modulesPolicy, setModulesPolicy] = useState<Record<string, string>>({})
  const [taxonomieRisques, setTaxonomieRisques] = useState<TaxonomieNode[] | null>(null) // null = pas encore chargé
  const [derogationSortCatalogue, setDerogationSortCatalogue] = useState(true)
  const [savingFeatures, setSavingFeatures] = useState(false)
  // ── Exemples des ateliers ────────────────────────────────────────────────
  const [exRows, setExRows] = useState<Record<string, Record<string, unknown>[]>>({})
  const [exOverride, setExOverride] = useState<Record<string, boolean>>({})
  const [savingEx, setSavingEx] = useState<string | null>(null)
  const [savedEx, setSavedEx] = useState<string | null>(null)
  const [selectedEx, setSelectedEx] = useState<string | null>(null) // catégorie ouverte (null = damier)
  const [pendingConfirm, setPendingConfirm] = useState<{ message: string; action: () => void } | null>(null)

  useEffect(() => {
    fetch('/api/configuration')
      .then(r => r.json())
      .then(data => {
        setEchellesModifiables(data?.modifiable !== false)
        if (data && data.echelleGravite) {
          setConfig({
            nbNiveaux: data.nbNiveaux ?? 4,
            echelleGravite: data.echelleGravite,
            echelleVraisemblance: data.echelleVraisemblance,
            seuilsMatrice: data.seuilsMatrice ?? DEFAUT_4.seuilsMatrice,
            matriceMode: data.matriceMode === 'QUALITATIVE' ? 'QUALITATIVE' : 'QUANTITATIVE',
            matriceQualitative: data.matriceQualitative ?? null,
          })
        }
      })
      .finally(() => setLoading(false))
    fetch('/api/admin/organization-config')
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data.entitesMesures)) setEntites(data.entitesMesures)
        if (Array.isArray(data.typesImpacts)) setTypesImpacts(data.typesImpacts)
        if (Array.isArray(data.referentielsActifs)) setReferentiels(data.referentielsActifs)
        if (Array.isArray(data.strategiesTraitement)) setStrategies(data.strategiesTraitement)
        setQualificationActive(Boolean(data.qualificationActive))
        if (data.qualificationQuestionnaire && typeof data.qualificationQuestionnaire === 'object') setQualifQuestionnaire({ overrides: data.qualificationQuestionnaire.overrides ?? {}, custom: data.qualificationQuestionnaire.custom ?? [], riskRules: data.qualificationQuestionnaire.riskRules })
        setQualificationObligatoire(Boolean(data.qualificationObligatoire))
        setConformiteActive(Boolean(data.conformiteActive))
        setConformiteNiveau(data.conformiteNiveau === 'ORGANISATION' ? 'ORGANISATION' : 'ANALYSE')
        setConformiteSnapshotMode(['MANUEL', 'AUTO', 'CHANGEMENT'].includes(data.conformiteSnapshotMode) ? data.conformiteSnapshotMode : 'MANUEL')
        if (['MENSUEL', 'TRIMESTRIEL', 'SEMESTRIEL', 'ANNUEL'].includes(data.conformiteSnapshotPeriode)) setConformiteSnapshotPeriode(data.conformiteSnapshotPeriode)
        setConseilsAteliersActive(data.conseilsAteliersActive !== false)
        setAcceptationRisquesActive(Boolean(data.acceptationRisquesActive))
        setGelApresAcceptationActive(Boolean(data.gelApresAcceptationActive))
        setInterdireAutoApprobation(data.interdireAutoApprobation !== false)
        setQuatreYeuxNiveau(estNiveauQuatreYeux(data.quatreYeuxNiveau) ? data.quatreYeuxNiveau : 'DESACTIVE')
        setQuatreYeuxActions(nettoyerActionsQuatreYeux(data.quatreYeuxActions))
        setValidationAnalyseSystematique(data.validationAnalyseSystematique === true)
        setOptionsGolden(resoudreOptionsGolden(data.optionsGolden))
        setPetiteStructure(Boolean(data.petiteStructure))
        setDerogationsActive(Boolean(data.derogationsActive))
        if (data.actionDelaisMois && typeof data.actionDelaisMois === 'object') setActionDelais({ CRITIQUE: 6, MAJEUR: 12, MODERE: 24, ...data.actionDelaisMois })
        if (typeof data.derogationDureeDefautJours === 'number') setDerogationDuree(data.derogationDureeDefautJours)
        if (typeof data.derogationAlerteJours === 'number') setDerogationAlerte(data.derogationAlerteJours)
        if (typeof data.derogationDureeMaxJours === 'number') setDerogationDureeMax(data.derogationDureeMaxJours)
        if (typeof data.archivageMissionsAnnees === 'number') setArchivageAnnees(data.archivageMissionsAnnees)
        if (typeof data.patternsArchiMax === 'number') setPatternsMax(data.patternsArchiMax)
        if (Array.isArray(data.patternsArchiMasques)) setHiddenPatterns(normalizePatterns(data.patternsArchiMasques, { max: PATTERNS_MAX_MAX }))
        setSecteursMasques(Array.isArray(data.secteursMasques) ? data.secteursMasques : [])
        if (['AUTONOME', 'RSSI', 'RSSI_METIER'].includes(data.derogationWorkflow)) setDerogationWorkflow(data.derogationWorkflow)
        setDerogationDoubleRegard(data.derogationDoubleRegard !== false)
        setRegistreRisquesActive(Boolean(data.registreRisquesActive))
        setIncidentsActive(Boolean(data.incidentsActive))
        setControlePermanentActive(Boolean(data.controlePermanentActive))
        setAuditInterneActive(Boolean(data.auditInterneActive))
        setKriActive(Boolean(data.kriActive))
        setReglementaireActive(Boolean(data.reglementaireActive))
        setSecondeLigneActive(data.secondeLigneActive !== false) // défaut true
        setAuditeurHorsDefinition(data.auditeurHorsDefinition === true)
        setProfilsOperationnelsActive(Boolean(data.profilsOperationnelsActive))
        setProjets360Active(data.projets360Active !== false)
        setHomologationsActive(data.homologationsActive === true)
        setRecertificationActive(data.recertificationActive === true)
        setRegistreIaActive(data.registreIaActive === true)
        setCampagnesRcsaActive(data.campagnesRcsaActive === true)
        setAppetenceActive(data.appetenceActive === true)
        setRapportsGrcActive(data.rapportsGrcActive === true)
        setRopaSousTraitantActive(data.ropaSousTraitantActive === true)
        setStrategieActive(data.strategieActive !== false)
        setStrategieCadreFige(data.strategieCadreFige !== false)
        setAdminValideurRisquesActive(data.adminValideurRisquesActive === true)
        setSoaLectureSeuleActive(data.soaLectureSeuleActive === true)
        setPlansPrivesSecondeLigneActive(data.plansPrivesSecondeLigneActive === true)
        setMemeValideurDeuxNiveauxActive(data.memeValideurDeuxNiveauxActive === true)
        setMcpActive(data.mcpActive === true)
        if (data.modulesPolicy && typeof data.modulesPolicy === 'object') setModulesPolicy(data.modulesPolicy)
        setTaxonomieRisques(sanitizeTaxonomie(data.taxonomieRisques))
        setDerogationSortCatalogue(data.derogationSortCatalogue !== false)
        const ov = (data.exemplesAteliers && typeof data.exemplesAteliers === 'object' && !Array.isArray(data.exemplesAteliers)) ? data.exemplesAteliers : {}
        const rows: Record<string, Record<string, unknown>[]> = {}
        const hasOv: Record<string, boolean> = {}
        for (const c of EXEMPLES_CATEGORIES) {
          const o = Array.isArray(ov[c.key]) ? ov[c.key] : null
          hasOv[c.key] = !!(o && o.length)
          rows[c.key] = (o && o.length) ? o : defaultExemplesFor(c.key, t as unknown as ExemplesTranslations, locale)
        }
        setExRows(rows); setExOverride(hasOv)
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Helpers options de traitement ────────────────────────────────────────
  function updateStrat(idx: number, field: 'label' | 'description' | 'conseil', value: string) {
    setStrategies(prev => prev.map((s, i) => i === idx ? { ...s, [field]: value } : s)); setSavedStrat(false)
  }
  async function saveStrategies() {
    setSavingStrat(true); setSavedStrat(false)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strategiesTraitement: strategies }),
    })
    setSavingStrat(false)
    if (res.ok) { const d = await res.json(); if (Array.isArray(d.strategiesTraitement)) setStrategies(d.strategiesTraitement); setSavedStrat(true) }
  }

  // ── Fonctionnalités optionnelles (toggles) ───────────────────────────────
  const FEATURE_SETTERS: Record<string, (v: boolean) => void> = {
    qualificationActive: setQualificationActive,
    qualificationObligatoire: setQualificationObligatoire,
    conformiteActive: setConformiteActive,
    conseilsAteliersActive: setConseilsAteliersActive,
    acceptationRisquesActive: setAcceptationRisquesActive,
    gelApresAcceptationActive: setGelApresAcceptationActive,
    interdireAutoApprobation: setInterdireAutoApprobation,
    validationAnalyseSystematique: setValidationAnalyseSystematique,
    petiteStructure: setPetiteStructure,
    derogationsActive: setDerogationsActive,
    derogationDoubleRegard: setDerogationDoubleRegard,
    derogationSortCatalogue: setDerogationSortCatalogue,
    registreRisquesActive: setRegistreRisquesActive,
    incidentsActive: setIncidentsActive,
    controlePermanentActive: setControlePermanentActive,
    auditInterneActive: setAuditInterneActive,
    kriActive: setKriActive,
    reglementaireActive: setReglementaireActive,
    secondeLigneActive: setSecondeLigneActive,
    auditeurHorsDefinition: setAuditeurHorsDefinition,
    profilsOperationnelsActive: setProfilsOperationnelsActive,
    projets360Active: setProjets360Active,
    homologationsActive: setHomologationsActive,
    recertificationActive: setRecertificationActive,
    registreIaActive: setRegistreIaActive,
    campagnesRcsaActive: setCampagnesRcsaActive,
    appetenceActive: setAppetenceActive,
    rapportsGrcActive: setRapportsGrcActive,
    ropaSousTraitantActive: setRopaSousTraitantActive,
    strategieActive: setStrategieActive,
    strategieCadreFige: setStrategieCadreFige,
    adminValideurRisquesActive: setAdminValideurRisquesActive,
    soaLectureSeuleActive: setSoaLectureSeuleActive,
    plansPrivesSecondeLigneActive: setPlansPrivesSecondeLigneActive,
    memeValideurDeuxNiveauxActive: setMemeValideurDeuxNiveauxActive,
    mcpActive: setMcpActive,
  }
  // Intitulés des groupes d'activation : ceux de la barre de navigation (cf. lib/fonctionnalites-menus).
  const libelleMenu = (menu: MenuFonctionnalite): string => ({
    pilotage: t.nav.grpPilotage, analyses: t.nav.grpAnalyses, registre: t.nav.grpRegistre, controleAudit: t.nav.grpControleAudit,
    conformite: t.nav.grpConformite, reglementaire: t.nav.grpReglementaire, general: t.features.groupeGeneral,
  })[menu]
  async function saveFeature(field: 'mcpActive' | 'qualificationActive' | 'qualificationObligatoire' | 'conformiteActive' | 'conseilsAteliersActive' | 'acceptationRisquesActive' | 'gelApresAcceptationActive' | 'interdireAutoApprobation' | 'validationAnalyseSystematique' | 'petiteStructure' | 'derogationsActive' | 'derogationDoubleRegard' | 'derogationSortCatalogue' | 'registreRisquesActive' | 'incidentsActive' | 'controlePermanentActive' | 'auditInterneActive' | 'kriActive' | 'reglementaireActive' | 'secondeLigneActive' | 'auditeurHorsDefinition' | 'profilsOperationnelsActive' | 'projets360Active' | 'homologationsActive' | 'recertificationActive' | 'registreIaActive' | 'campagnesRcsaActive' | 'appetenceActive' | 'rapportsGrcActive' | 'ropaSousTraitantActive' | 'strategieActive' | 'strategieCadreFige' | 'adminValideurRisquesActive' | 'soaLectureSeuleActive' | 'plansPrivesSecondeLigneActive' | 'memeValideurDeuxNiveauxActive', value: boolean) {
    FEATURE_SETTERS[field]?.(value) // mise à jour optimiste
    setSavingFeatures(true)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: value }),
    })
    setSavingFeatures(false)
    if (!res.ok) {
      FEATURE_SETTERS[field]?.(!value) // rollback
      const err = await res.json().catch(() => null) as { error?: string } | null
      setFeatureErreur(err?.error === 'module_impose_instance' ? t.features.moduleImposeInstance : t.features.featureSaveError)
    } else setFeatureErreur(null)
  }

  // Contrôle quatre yeux : niveau ou actions couvertes (mise à jour optimiste, rollback en cas d'échec).
  async function saveQuatreYeux(patch: { quatreYeuxNiveau?: NiveauQuatreYeux; quatreYeuxActions?: ActionQuatreYeux[] }) {
    const prev = { niveau: quatreYeuxNiveau, actions: quatreYeuxActions }
    if (patch.quatreYeuxNiveau) setQuatreYeuxNiveau(patch.quatreYeuxNiveau)
    if (patch.quatreYeuxActions) setQuatreYeuxActions(patch.quatreYeuxActions)
    setSavingFeatures(true)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    setSavingFeatures(false)
    if (!res.ok) { setQuatreYeuxNiveau(prev.niveau); setQuatreYeuxActions(prev.actions) }
  }

  // Options conformité (Palier 2) — champs chaîne (niveau / mode de snapshot).
  async function saveConformiteOption(field: 'conformiteNiveau' | 'conformiteSnapshotMode' | 'conformiteSnapshotPeriode', value: string) {
    const prev = field === 'conformiteNiveau' ? conformiteNiveau : field === 'conformiteSnapshotPeriode' ? conformiteSnapshotPeriode : conformiteSnapshotMode
    const setter = field === 'conformiteNiveau' ? setConformiteNiveau : field === 'conformiteSnapshotPeriode' ? setConformiteSnapshotPeriode : setConformiteSnapshotMode
    setter(value) // optimiste
    setSavingConfOpt(true)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: value }),
    })
    setSavingConfOpt(false)
    if (!res.ok) setter(prev) // rollback
  }

  // Niveau de workflow de dérogation (chaîne).
  async function saveDerogationWorkflow(value: string) {
    const prev = derogationWorkflow
    setDerogationWorkflow(value) // optimiste
    setSavingFeatures(true)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ derogationWorkflow: value }),
    })
    setSavingFeatures(false)
    if (!res.ok) setDerogationWorkflow(prev)
  }

  // Paramètres numériques des dérogations (durée par défaut, fenêtre d'alerte).
  async function saveDerogationInt(field: 'derogationDureeDefautJours' | 'derogationAlerteJours' | 'derogationDureeMaxJours', value: number) {
    const setter = field === 'derogationDureeDefautJours' ? setDerogationDuree : field === 'derogationDureeMaxJours' ? setDerogationDureeMax : setDerogationAlerte
    setter(value) // optimiste
    setSavingFeatures(true)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: value }),
    })
    setSavingFeatures(false)
    return res.ok
  }

  // Durée de conservation avant archivage des missions de contrôle/audit (années).
  async function saveArchivageAnnees(value: number) {
    setArchivageAnnees(value)
    setSavingFeatures(true)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archivageMissionsAnnees: value }),
    })
    setSavingFeatures(false)
    return res.ok
  }

  // Plafond de patterns d'architecture de SI cochés par analyse (1 à 25, défaut 12).
  async function savePatternsMax(value: number) {
    setPatternsMax(value)
    setSavingFeatures(true)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patternsArchiMax: value }),
    })
    setSavingFeatures(false)
    return res.ok
  }

  async function saveHiddenPatterns(next: string[]) {
    const clean = normalizePatterns(next, { max: PATTERNS_MAX_MAX })
    setHiddenPatterns(clean)
    setSavingFeatures(true)
    const res = await fetch('/api/admin/organization-config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ patternsArchiMasques: clean }) })
    setSavingFeatures(false)
    if (!res.ok) setHiddenPatterns(hiddenPatterns)
  }

  // Délais d'échéance par défaut d'une action selon sa priorité (mois).
  async function saveActionDelai(key: 'CRITIQUE' | 'MAJEUR' | 'MODERE', value: number) {
    const next = { ...actionDelais, [key]: value }
    setActionDelais(next) // optimiste
    setSavingFeatures(true)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionDelaisMois: next }),
    })
    setSavingFeatures(false)
    return res.ok
  }

  // ── Helpers exemples des ateliers ────────────────────────────────────────
  function blankRow(def: CategoryDef): Record<string, unknown> {
    const r: Record<string, unknown> = {}
    for (const f of def.fields) {
      if (f.kind === 'enum') r[f.key] = f.options?.[0] ?? ''
      else if (f.kind === 'score') r[f.key] = 3
      else if (f.kind === 'stringList') r[f.key] = []
      else r[f.key] = ''
    }
    return r
  }
  function updateEx(cat: string, idx: number, key: string, value: unknown) {
    setExRows(prev => ({ ...prev, [cat]: (prev[cat] ?? []).map((row, i) => i === idx ? { ...row, [key]: value } : row) }))
    setSavedEx(null)
  }
  function addEx(cat: string) {
    const def = getCategoryDef(cat as never); if (!def) return
    setExRows(prev => ({ ...prev, [cat]: [...(prev[cat] ?? []), blankRow(def)] })); setSavedEx(null)
  }
  function removeEx(cat: string, idx: number) {
    setExRows(prev => ({ ...prev, [cat]: (prev[cat] ?? []).filter((_, i) => i !== idx) })); setSavedEx(null)
  }
  async function saveEx(cat: string) {
    setSavingEx(cat); setSavedEx(null)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exemplesAteliers: { [cat]: exRows[cat] ?? [] } }),
    })
    setSavingEx(null)
    if (res.ok) {
      const d = await res.json(); const ov = d.exemplesAteliers ?? {}
      const saved = Array.isArray(ov[cat]) ? ov[cat] : []
      setExOverride(p => ({ ...p, [cat]: saved.length > 0 }))
      if (saved.length > 0) setExRows(p => ({ ...p, [cat]: saved }))
      setSavedEx(cat)
    }
  }
  function resetEx(cat: string) {
    setPendingConfirm({
      message: t.config.exEditor.resetConfirm,
      action: async () => {
        await fetch('/api/admin/organization-config', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ exemplesAteliers: { [cat]: [] } }),
        })
        setExRows(p => ({ ...p, [cat]: defaultExemplesFor(cat as never, t as unknown as ExemplesTranslations, locale) }))
        setExOverride(p => ({ ...p, [cat]: false })); setSavedEx(null)
      },
    })
  }
  // Libellés des valeurs enum des ateliers 2 à 5 (menus de l'éditeur d'exemples), issus de l'i18n :
  // catégories de sources de risque, types de parties prenantes, critères DICT, phases d'attaque, types de mesure.
  const ENUM_LABELS: Record<string, string> = {
    ...(t.workshop.a3.ppTypes as Record<string, string>),
    ...Object.fromEntries(Object.entries(t.workshop.a2.cats as Record<string, { label: string }>).map(([k, v]) => [k, v.label])),
    D: `${t.workshop.a1.vmDictD} (D)`, I: `${t.workshop.a1.vmDictI} (I)`, C: `${t.workshop.a1.vmDictC} (C)`, T: `${t.workshop.a1.vmDictT} (T)`,
    ...Object.fromEntries(TYPES_ACTION_ELEMENTAIRE.map(x => [x.value, x.label])),
    ...(t.actions.type as Record<string, string>),
  }
  const enumLabel = (cat: string, key: string, value: string): string => {
    if (cat === 'biensSupports' && key === 'type') {
      const c = CATEGORIES_BIENS_SUPPORTS.find(x => x.value === value); return c ? `${c.emoji} ${c.label}` : value
    }
    if (cat === 'valeursMetier' && key === 'type') {
      if (value === 'PROCESSUS') return t.workshop.a1.vmTypeProcess
      if (value === 'INFORMATION') return t.workshop.a1.vmTypeInfo
    }
    return ENUM_LABELS[value] ?? value
  }
  const fieldLabel = (key: string): string => (t.config.exEditor.fields as Record<string, string>)[key] ?? key
  const exInputCls = 'w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-ebios-500 focus:border-ebios-500'
  function exFieldWidth(f: FieldSchema): string {
    if (f.kind === 'longtext' || f.kind === 'stringList') return 'basis-full'
    if (f.kind === 'enum') return 'basis-48 grow'
    if (f.kind === 'score') return 'basis-24'
    return 'basis-52 grow'
  }
  /** Identifiant commun du champ d'exemple : relie le <label> visible au contrôle (FIN-KO-4). */
  const exFieldId = (cat: string, idx: number, key: string) => `cfg-ex-${cat}-${idx}-${key}`
  function renderExField(cat: string, idx: number, row: Record<string, unknown>, f: FieldSchema) {
    const v = row[f.key]
    const id = exFieldId(cat, idx, f.key)
    if (f.kind === 'enum') {
      const opts = f.options ?? []
      const cur = String(v ?? '')
      return (
        <select id={id} value={cur} onChange={e => updateEx(cat, idx, f.key, e.target.value)} className={exInputCls}>
          {!opts.includes(cur) && cur && <option value={cur}>{cur}</option>}
          {opts.map(o => <option key={o} value={o}>{enumLabel(cat, f.key, o)}</option>)}
        </select>
      )
    }
    if (f.kind === 'score') {
      return (
        <input id={id} type="number" min={1} max={5} value={Number(v ?? 3)}
          onChange={e => updateEx(cat, idx, f.key, Math.max(1, Math.min(5, parseInt(e.target.value) || 1)))}
          className={exInputCls} />
      )
    }
    if (f.kind === 'stringList') {
      const arr = Array.isArray(v) ? (v as string[]) : []
      return (
        <textarea id={id} rows={3} value={arr.join('\n')} placeholder={t.config.exEditor.impactsHint}
          onChange={e => updateEx(cat, idx, f.key, e.target.value.split('\n'))}
          className={exInputCls} />
      )
    }
    if (f.kind === 'longtext') {
      return <textarea id={id} rows={2} value={String(v ?? '')} onChange={e => updateEx(cat, idx, f.key, e.target.value)} className={exInputCls} />
    }
    return <input id={id} type="text" value={String(v ?? '')} onChange={e => updateEx(cat, idx, f.key, e.target.value)} className={exInputCls} />
  }

  // ── Helpers types d'impacts ──────────────────────────────────────────────
  function updateImpact(idx: number, field: 'label' | 'icon', value: string) {
    setTypesImpacts(prev => prev.map((it, i) => i === idx ? { ...it, [field]: value } : it)); setSavedImpacts(false)
  }
  function addImpact() {
    setTypesImpacts(prev => [...prev, { id: `impact-${Date.now()}`, label: '', icon: '🎯' }]); setSavedImpacts(false)
  }
  function removeImpact(idx: number) {
    setTypesImpacts(prev => prev.filter((_, i) => i !== idx)); setSavedImpacts(false)
  }
  async function saveImpacts() {
    setSavingImpacts(true); setSavedImpacts(false)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ typesImpacts: typesImpacts.filter(t => t.label.trim()) }),
    })
    setSavingImpacts(false)
    if (res.ok) { const d = await res.json(); if (Array.isArray(d.typesImpacts)) setTypesImpacts(d.typesImpacts); setSavedImpacts(true) }
  }

  // ── Helpers référentiels ─────────────────────────────────────────────────
  function toggleRef(idx: number) {
    setReferentiels(prev => prev.map((r, i) => i === idx ? { ...r, actif: !r.actif } : r)); setSavedRef(false)
  }
  function removeRef(idx: number) {
    setReferentiels(prev => prev.filter((_, i) => i !== idx)); setSavedRef(false)
  }
  function addRef() {
    const nom = newRef.trim()
    if (!nom || referentiels.some(r => r.nom === nom)) return
    setReferentiels(prev => [...prev, { nom, description: '', actif: true }]); setNewRef(''); setSavedRef(false)
  }
  async function saveReferentiels() {
    setSavingRef(true); setSavedRef(false)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referentielsActifs: referentiels }),
    })
    setSavingRef(false)
    if (res.ok) { const d = await res.json(); if (Array.isArray(d.referentielsActifs)) setReferentiels(d.referentielsActifs); setSavedRef(true) }
  }

  function addEntite() {
    const v = newEntite.trim()
    if (!v || entites.includes(v)) return
    setEntites(prev => [...prev, v])
    setNewEntite('')
    setSavedEntites(false)
  }

  function removeEntite(idx: number) {
    setEntites(prev => prev.filter((_, i) => i !== idx))
    setSavedEntites(false)
  }

  async function saveEntites() {
    setSavingEntites(true)
    setSavedEntites(false)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entitesMesures: entites }),
    })
    setSavingEntites(false)
    if (res.ok) setSavedEntites(true)
  }

  function switchNiveaux(n: 4 | 5) {
    setConfig(n === 5 ? { ...DEFAUT_5 } : { ...DEFAUT_4 })
  }

  function updateGravite(idx: number, field: keyof NiveauEchelle, value: string) {
    setConfig(prev => ({
      ...prev,
      echelleGravite: prev.echelleGravite.map((n, i) =>
        i === idx ? { ...n, [field]: value } : n
      ),
    }))
  }

  function updateVraisemblance(idx: number, field: keyof NiveauEchelle, value: string) {
    setConfig(prev => ({
      ...prev,
      echelleVraisemblance: prev.echelleVraisemblance.map((n, i) =>
        i === idx ? { ...n, [field]: value } : n
      ),
    }))
  }

  function updateSeuil(idx: number, field: keyof SeuilMatrice, value: string | number) {
    setConfig(prev => ({
      ...prev,
      seuilsMatrice: prev.seuilsMatrice.map((s, i) =>
        i === idx ? { ...s, [field]: value } : s
      ),
    }))
  }

  function addSeuil() {
    setConfig(prev => ({
      ...prev,
      seuilsMatrice: [
        ...prev.seuilsMatrice,
        { scoreMin: 0, scoreMax: 0, label: t.config.newThreshold, couleur: '#94a3b8' },
      ],
    }))
  }

  function removeSeuil(idx: number) {
    setConfig(prev => ({
      ...prev,
      seuilsMatrice: prev.seuilsMatrice.filter((_, i) => i !== idx),
    }))
  }

  async function save() {
    setSaving(true)
    setSaved(false)
    const res = await fetch('/api/configuration', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    })
    setSaving(false)
    setEchellesErreur(!res.ok)
    if (res.ok) setSaved(true)
  }

  async function doResetToDefault() {
    const res = await fetch('/api/configuration', { method: 'DELETE' })
    setEchellesErreur(!res.ok)
    if (!res.ok) return
    setConfig({ ...DEFAUT_4 })
    setSaved(true)
  }
  // Confirmation accessible (#1) au lieu de confirm() natif
  function resetToDefault() {
    setPendingConfirm({ message: t.config.resetConfirmLong, action: doResetToDefault })
  }

  // ── Mode d'évaluation de la matrice (quantitatif/qualitatif) ──────────────
  function setMatriceMode(mode: MatriceMode) {
    setConfig(prev => ({
      ...prev,
      matriceMode: mode,
      // À l'activation du qualitatif : initialiser la grille sur les valeurs quantitatives
      matriceQualitative:
        mode === 'QUALITATIVE'
          ? (prev.matriceQualitative?.length ? prev.matriceQualitative : buildDefaultQualitativeMatrix(prev as any))
          : prev.matriceQualitative,
    }))
    setSaved(false)
  }

  function setCellLevel(g: number, v: number, seuilLabel: string) {
    setConfig(prev => {
      const base = prev.matriceQualitative?.length ? prev.matriceQualitative : buildDefaultQualitativeMatrix(prev as any)
      const next = base.map(c => (c.gravite === g && c.vraisemblance === v ? { ...c, seuilLabel } : c))
      return { ...prev, matriceQualitative: next }
    })
    setSaved(false)
  }

  // Couleur/label d'une cellule — respecte le mode (qualitatif ou quantitatif),
  // via la source unique risk-scale.
  function getCellColor(g: number, v: number) {
    return getRiskLevel(g, v, config as any).couleur || '#94a3b8'
  }

  function getLabelForScore(g: number, v: number) {
    return getRiskLevel(g, v, config as any).label || '?'
  }

  // Charge l'identité configurée (SUPER_ADMIN uniquement).
  // ⚠️ Ce hook DOIT rester AVANT tout return conditionnel (Rules of Hooks) :
  // placé après `if (loading) return`, il n'était appelé que sur certains rendus
  // → « Rendered more hooks than during the previous render » (crash).
  useEffect(() => {
    if (!isSuperAdmin) return
    fetch('/api/admin/branding')
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) { setBrandName(d.appName ?? ''); setBrandBaseline(d.appBaseline ?? '') } })
      .catch(() => {})
  }, [isSuperAdmin])

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="flex items-center justify-center h-64 text-gray-500">{t.loading}</div>
      </div>
    )
  }

  async function saveBranding() {
    setBrandSaved(false)
    const res = await fetch('/api/admin/branding', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appName: brandName, appBaseline: brandBaseline }),
    })
    if (res.ok) { setBrandSaved(true); setTimeout(() => setBrandSaved(false), 2500) }
  }

  // Politique d'instance d'un module (SUPER_ADMIN) — mise à jour optimiste.
  async function saveModulesPolicy(moduleKey: string, etat: string) {
    const prev = modulesPolicy
    const next = { ...modulesPolicy, [moduleKey]: etat }
    setModulesPolicy(next)
    // Reflète immédiatement l'effet sur le toggle de l'org active.
    if (moduleKey === 'registreRisques') {
      if (etat === 'FORCE_ON') setRegistreRisquesActive(true)
      else if (etat === 'FORCE_OFF') setRegistreRisquesActive(false)
    }
    if (moduleKey === 'incidents') {
      if (etat === 'FORCE_ON') setIncidentsActive(true)
      else if (etat === 'FORCE_OFF') setIncidentsActive(false)
    }
    if (moduleKey === 'controlePermanent') {
      if (etat === 'FORCE_ON') setControlePermanentActive(true)
      else if (etat === 'FORCE_OFF') setControlePermanentActive(false)
    }
    if (moduleKey === 'auditInterne') {
      if (etat === 'FORCE_ON') setAuditInterneActive(true)
      else if (etat === 'FORCE_OFF') setAuditInterneActive(false)
    }
    if (moduleKey === 'kri') {
      if (etat === 'FORCE_ON') setKriActive(true)
      else if (etat === 'FORCE_OFF') setKriActive(false)
    }
    if (moduleKey === 'reglementaire') {
      if (etat === 'FORCE_ON') setReglementaireActive(true)
      else if (etat === 'FORCE_OFF') setReglementaireActive(false)
    }
    if (moduleKey === 'profilsOperationnels') {
      if (etat === 'FORCE_ON') setProfilsOperationnelsActive(true)
      else if (etat === 'FORCE_OFF') setProfilsOperationnelsActive(false)
    }
    if (moduleKey === 'projets360') {
      if (etat === 'FORCE_ON') setProjets360Active(true)
      else if (etat === 'FORCE_OFF') setProjets360Active(false)
    }
    const res = await fetch('/api/admin/modules-policy', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modulesPolicy: next }),
    })
    if (!res.ok) setModulesPolicy(prev)
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-gray-900">{t.config.pageTitle}</h1>
            <p className="text-gray-500 mt-1">{t.config.pageSubtitle}</p>
          </div>
          {peutEditerEchelles && section === 'echelles' && (
            <div className="flex flex-wrap gap-2">
              <button onClick={resetToDefault} className="btn-secondary text-sm">
                {t.config.resetBtnLabel}
              </button>
              <button onClick={save} disabled={saving} className="btn-primary text-sm">
                {saving ? t.config.savingLabel : saved ? t.config.savedLabel : t.config.saveShort}
              </button>
            </div>
          )}
        </div>

        {/* Identité de l'application, politique de modules, clés d'API et webhooks
            ont été déplacés dans l'espace Administration (/admin/instance) — la
            configuration ne concerne plus que le métier (échelles, exemples…). */}
        {isAdmin && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-4 py-3">
            <p className="text-sm text-gray-600 dark:text-gray-300">{t.config.instanceMoved}</p>
            <Link href="/admin/instance" className="text-sm font-medium text-ebios-600 hover:text-ebios-700 whitespace-nowrap">{t.config.instanceMovedLink} →</Link>
          </div>
        )}

        {/* Bannière lecture seule pour non-ADMIN */}
        {!isAdmin && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
            <span className="text-amber-500 text-xl shrink-0"><Lock size={20} aria-hidden="true" /></span>
            <div>
              <p className="text-sm font-medium text-amber-800">{t.config.readOnlyTitle}</p>
              {/* Sans organisation active (activeRole null), le motif n'est pas le rôle (audit UX C7). */}
              <p className="text-xs text-amber-700 mt-0.5">{activeRole === null ? t.config.noActiveOrgDesc : t.config.readOnlyDesc}</p>
            </div>
          </div>
        )}

        {/* Les réglages de référentiels sont réservés aux administrateurs : un
            utilisateur en lecture ne doit pas arriver sur une section vide. */}
        <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-gray-200 bg-white p-1 sm:flex sm:flex-wrap sm:rounded-none sm:border-x-0 sm:border-t-0 sm:bg-transparent sm:p-0">
          {([
            ['echelles', t.config.tabScales],
            ['exemples', t.config.tabExamples],
            ['ecosysteme', t.config.tabEcosysteme],
            ['tiers', t.config.tabTiers],
            ['projets', t.config.tabProjets],
            ...(isAdmin ? [['options', t.config.tabOptions] as const] : []),
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setSection(key)}
              className={`rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors sm:rounded-none sm:border-b-2 sm:-mb-px sm:px-4 ${
                section === key
                  ? 'bg-ebios-50 text-ebios-700 sm:border-ebios-500 sm:bg-transparent'
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800 sm:border-transparent sm:hover:bg-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ═══ Section 1 — Échelles et matrices ═══════════════════════════════ */}
        <div className={section === 'echelles' ? '' : 'hidden'}>

        {echellesErreur && <p role="alert" className="mb-4 text-sm text-red-700">{t.features.featureSaveError}</p>}
        {isAdmin && !echellesModifiables && <p className="mb-4 text-sm font-medium text-amber-800">{t.config.echelleCommuneDesc}</p>}

        {/* Choix du nombre de niveaux */}
        <div className="card p-5 mb-6">
          <h2 className="font-semibold text-gray-800 mb-3">{t.config.levelsSectionTitle}</h2>
          <p className="text-sm text-gray-500 mb-4">{t.config.levelsHint}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            {([4, 5] as const).map(n => (
              <button
                key={n}
                onClick={() => peutEditerEchelles && switchNiveaux(n)}
                disabled={!peutEditerEchelles}
                aria-pressed={config.nbNiveaux === n}
                className={`flex-1 p-4 rounded-xl border-2 transition-colors text-center ${
                  !peutEditerEchelles ? 'cursor-default opacity-80' :
                  config.nbNiveaux === n
                    ? 'border-ebios-500 bg-ebios-50'
                    : 'border-gray-200 hover:border-gray-300'
                } ${config.nbNiveaux === n ? 'border-ebios-500 bg-ebios-50' : 'border-gray-200'}`}
              >
                <div className={`text-2xl font-bold mb-1 ${config.nbNiveaux === n ? 'text-ebios-700' : 'text-gray-700'}`}>
                  {n === 4 ? t.config.level4label : t.config.level5label}
                </div>
                <div className="text-xs text-gray-600">
                  {n === 4 ? t.config.level4desc : t.config.level5desc}
                </div>
                {config.nbNiveaux === n && (
                  <div className="mt-2 text-xs font-medium text-ebios-600">{t.config.selected}</div>
                )}
              </button>
            ))}
          </div>
          <p className="text-xs text-orange-700 mt-3">{t.config.levelWarning}</p>
        </div>

        {/* Onglets */}
        <div className="grid grid-cols-2 gap-1 bg-gray-100 rounded-xl p-1 mb-6 sm:flex">
          {[
            { id: 'gravite',       label: t.config.tabGravityFull },
            { id: 'vraisemblance', label: t.config.tabProbFull },
            { id: 'matrice',       label: t.config.tabMatrixFull },
            { id: 'apercu',        label: t.config.tabPreview },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`min-w-0 py-2 rounded-lg text-xs font-medium transition-colors sm:flex-1 ${
                activeTab === tab.id ? 'bg-white shadow-xs text-ebios-700' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* fieldset disable tous les inputs quand non-ADMIN */}
        <fieldset disabled={!peutEditerEchelles} className={`min-w-0 ${!peutEditerEchelles ? 'opacity-70' : ''}`}>

        {/* ── GRAVITÉ ─────────────────────────────────────────────────────── */}
        {activeTab === 'gravite' && (
          <div className="space-y-3">
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800">
              {t.config.gravityInfo}
            </div>
            {config.echelleGravite.map((n, i) => (
              <div key={i} className="card p-4">
                <div className="flex items-start gap-4">
                  <div className="shrink-0 text-center w-12">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-lg mx-auto"
                      style={{ backgroundColor: n.couleur, color: readableTextColor(n.couleur) }}
                    >
                      G{n.niveau}
                    </div>
                  </div>
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor={`cfg-grav-${i}-label`} className="label">{t.config.labelField}</label>
                      <input
                        id={`cfg-grav-${i}-label`}
                        value={n.label}
                        onChange={e => updateGravite(i, 'label', e.target.value)}
                        className="input text-sm font-semibold"
                        placeholder={`${t.config.levelCol} ${n.niveau}`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor={`cfg-grav-${i}-description`} className="label">{t.config.descGravField}</label>
                      <textarea
                        id={`cfg-grav-${i}-description`}
                        value={n.description}
                        onChange={e => updateGravite(i, 'description', e.target.value)}
                        className="input text-sm resize-none"
                        rows={2}
                        placeholder={t.config.descField}
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <div>
                        <label htmlFor={`cfg-grav-${i}-couleur`} className="label">{t.config.colorField}</label>
                        <div className="flex items-center gap-2">
                          <input
                            id={`cfg-grav-${i}-couleur`}
                            type="color"
                            value={n.couleur}
                            onChange={e => updateGravite(i, 'couleur', e.target.value)}
                            className="w-10 h-9 rounded-sm border border-gray-200 cursor-pointer p-0.5"
                          />
                          <input
                            value={n.couleur}
                            onChange={e => updateGravite(i, 'couleur', e.target.value)}
                            aria-label={`${t.a11y.colorHex} — ${n.label ? trL(n.label) : `${t.config.levelCol} ${n.niveau}`}`}
                            className="input text-xs w-24 font-mono"
                            placeholder="#000000"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── VRAISEMBLANCE ───────────────────────────────────────────────── */}
        {activeTab === 'vraisemblance' && (
          <div className="space-y-3">
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800">
              {t.config.probInfo}
            </div>
            {config.echelleVraisemblance.map((n, i) => (
              <div key={i} className="card p-4">
                <div className="flex items-start gap-4">
                  <div className="shrink-0 text-center w-12">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-lg mx-auto"
                      style={{ backgroundColor: n.couleur, color: readableTextColor(n.couleur) }}
                    >
                      V{n.niveau}
                    </div>
                  </div>
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor={`cfg-vrai-${i}-label`} className="label">{t.config.labelField}</label>
                      <input
                        id={`cfg-vrai-${i}-label`}
                        value={n.label}
                        onChange={e => updateVraisemblance(i, 'label', e.target.value)}
                        className="input text-sm font-semibold"
                        placeholder={`${t.config.levelCol} ${n.niveau}`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor={`cfg-vrai-${i}-description`} className="label">{t.config.descField}</label>
                      <textarea
                        id={`cfg-vrai-${i}-description`}
                        value={n.description}
                        onChange={e => updateVraisemblance(i, 'description', e.target.value)}
                        className="input text-sm resize-none"
                        rows={2}
                        placeholder={t.config.descField}
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <div>
                        <label htmlFor={`cfg-vrai-${i}-couleur`} className="label">{t.config.colorField}</label>
                        <div className="flex items-center gap-2">
                          <input
                            id={`cfg-vrai-${i}-couleur`}
                            type="color"
                            value={n.couleur}
                            onChange={e => updateVraisemblance(i, 'couleur', e.target.value)}
                            className="w-10 h-9 rounded-sm border border-gray-200 cursor-pointer p-0.5"
                          />
                          <input
                            value={n.couleur}
                            onChange={e => updateVraisemblance(i, 'couleur', e.target.value)}
                            aria-label={`${t.a11y.colorHex} — ${n.label ? trL(n.label) : `${t.config.levelCol} ${n.niveau}`}`}
                            className="input text-xs w-24 font-mono"
                            placeholder="#000000"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── SEUILS MATRICE ──────────────────────────────────────────────── */}
        {activeTab === 'matrice' && (
          <div className="space-y-4">
            {/* Sélecteur de mode d'évaluation (#2) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => peutEditerEchelles && setMatriceMode('QUANTITATIVE')}
                disabled={!peutEditerEchelles}
                className={`text-left p-4 rounded-xl border-2 transition-colors ${
                  config.matriceMode === 'QUANTITATIVE'
                    ? 'border-ebios-500 bg-ebios-50'
                    : 'border-gray-200 hover:border-gray-300'
                } ${!peutEditerEchelles ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <div className="font-semibold text-gray-800 flex items-center gap-2">
                  <X size={15} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{t.config.modeQuantitativeTitle}
                </div>
                <p className="text-xs text-gray-500 mt-1">{t.config.modeQuantitativeDesc}</p>
              </button>
              <button
                type="button"
                onClick={() => peutEditerEchelles && setMatriceMode('QUALITATIVE')}
                disabled={!peutEditerEchelles}
                className={`text-left p-4 rounded-xl border-2 transition-colors ${
                  config.matriceMode === 'QUALITATIVE'
                    ? 'border-ebios-500 bg-ebios-50'
                    : 'border-gray-200 hover:border-gray-300'
                } ${!peutEditerEchelles ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <div className="font-semibold text-gray-800 flex items-center gap-2">
                  <span><Palette size={18} aria-hidden="true" /></span> {t.config.modeQualitativeTitle}
                </div>
                <p className="text-xs text-gray-500 mt-1">{t.config.modeQualitativeDesc}</p>
              </button>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800">
              {config.matriceMode === 'QUALITATIVE'
                ? t.config.matrixQualitativeInfo
                : <>{t.config.matrixInfo} {t.config.maxScoreLabel} {config.nbNiveaux * config.nbNiveaux}.</>}
            </div>

            <div className="card divide-y divide-gray-100">
              <div className="grid grid-cols-5 gap-2 p-3 bg-gray-50 text-xs font-semibold text-gray-600 uppercase">
                <div>{t.config.scoreMinCol}</div>
                <div>{t.config.scoreMaxCol}</div>
                <div>{t.config.labelCol}</div>
                <div>{t.config.colorCol}</div>
                <div></div>
              </div>
              {config.seuilsMatrice.map((s, i) => (
                <div key={i} className="grid grid-cols-5 gap-2 p-3 items-center">
                  <input
                    type="number" min={1} max={config.nbNiveaux * config.nbNiveaux}
                    value={s.scoreMin}
                    onChange={e => updateSeuil(i, 'scoreMin', parseInt(e.target.value))}
                    aria-label={`${t.config.scoreMinCol} (${i + 1})`}
                    className="input text-sm"
                  />
                  <input
                    type="number" min={1} max={config.nbNiveaux * config.nbNiveaux}
                    value={s.scoreMax}
                    onChange={e => updateSeuil(i, 'scoreMax', parseInt(e.target.value))}
                    aria-label={`${t.config.scoreMaxCol} (${i + 1})`}
                    className="input text-sm"
                  />
                  <input
                    value={s.label}
                    onChange={e => updateSeuil(i, 'label', e.target.value)}
                    aria-label={`${t.config.labelCol} (${i + 1})`}
                    className="input text-sm"
                    placeholder={t.config.thresholdPh}
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={s.couleur}
                      onChange={e => updateSeuil(i, 'couleur', e.target.value)}
                      aria-label={`${t.config.colorCol} (${i + 1})`}
                      className="w-9 h-9 rounded-sm border border-gray-200 cursor-pointer p-0.5"
                    />
                    <span
                      className="text-xs px-2 py-1 rounded-sm font-medium"
                      style={{ backgroundColor: s.couleur, color: readableTextColor(s.couleur) }}
                    >
                      {s.label || '?'}
                    </span>
                  </div>
                  <button
                    onClick={() => removeSeuil(i)}
                    aria-label={t.workshop.deleteBtn}
                    className="text-gray-500 hover:text-red-500 text-sm"
                    disabled={config.seuilsMatrice.length <= 2}
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div className="p-3">
                <button onClick={addSeuil} className="btn-secondary text-sm py-1.5">
                  {t.config.addThreshold}
                </button>
              </div>
            </div>

            {/* Éditeur de grille qualitative — chaque case choisit son niveau */}
            {config.matriceMode === 'QUALITATIVE' && (
              <div className="card p-4 overflow-x-auto">
                <h3 className="font-semibold text-gray-800 mb-3 text-sm">{t.config.qualitativeGridTitle}</h3>
                <table className="text-xs border-collapse">
                  <thead>
                    <tr>
                      <th className="p-2 text-gray-500 text-left">{t.config.vraiGravLabel}</th>
                      {[...config.echelleGravite].sort((a, b) => a.niveau - b.niveau).map(g => (
                        <th key={g.niveau} className="p-2 text-center text-gray-600 font-medium">{g.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...config.echelleVraisemblance].sort((a, b) => b.niveau - a.niveau).map(v => (
                      <tr key={v.niveau}>
                        <th className="p-2 text-right text-gray-600 font-medium pr-3 whitespace-nowrap">{v.label}</th>
                        {[...config.echelleGravite].sort((a, b) => a.niveau - b.niveau).map(g => {
                          const couleur = getCellColor(g.niveau, v.niveau)
                          return (
                            <td key={g.niveau} className="p-1">
                              <select
                                value={getLabelForScore(g.niveau, v.niveau)}
                                onChange={e => setCellLevel(g.niveau, v.niveau, e.target.value)}
                                disabled={!peutEditerEchelles}
                                className="text-xs rounded-md border-2 px-1.5 py-1 font-medium cursor-pointer disabled:cursor-not-allowed"
                                style={{ borderColor: couleur, backgroundColor: `${couleur}22`, color: couleur }}
                                aria-label={`${trL(v.label)} / ${trL(g.label)}`}
                              >
                                {config.seuilsMatrice.map((s, si) => (
                                  <option key={si} value={s.label}>{s.label}</option>
                                ))}
                              </select>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-gray-500 mt-3">{t.config.qualitativeGridHint}</p>
              </div>
            )}

            {/* Validation — uniquement en mode quantitatif (les seuils de score s'appliquent) */}
            {config.matriceMode === 'QUANTITATIVE' && (
              <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 text-sm text-gray-600">
                <strong>{t.config.maxScoreLabel}</strong> {config.nbNiveaux} × {config.nbNiveaux} = <strong>{config.nbNiveaux * config.nbNiveaux}</strong>
                <br />
                <strong>{t.config.coveredLabel}</strong> {config.seuilsMatrice[0]?.scoreMin || '?'} → {config.seuilsMatrice[config.seuilsMatrice.length - 1]?.scoreMax || '?'}
              </div>
            )}

          </div>
        )}

        {/* ── APERÇU MATRICE ──────────────────────────────────────────────── */}
        {activeTab === 'apercu' && (
          <div className="space-y-4">
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-sm text-gray-600">
              {t.config.previewDesc}
            </div>

            <div className="card p-5 overflow-x-auto">
              <h3 className="font-semibold text-gray-800 mb-4">{t.config.matrixSizeLabel} {config.nbNiveaux}×{config.nbNiveaux}</h3>
              <table className="border-collapse mx-auto">
                <thead>
                  <tr>
                    <th className="w-16 h-12" />
                    {config.echelleVraisemblance.map(v => (
                      <th key={v.niveau} className="w-24 h-12 text-center">
                        <div className="text-xs font-semibold text-gray-600">V{v.niveau}</div>
                        <div
                          className="text-xs font-medium px-1 py-0.5 rounded-sm mt-0.5"
                          style={{ backgroundColor: v.couleur, color: readableTextColor(v.couleur) }}
                        >
                          {v.label}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...config.echelleGravite].reverse().map(g => (
                    <tr key={g.niveau}>
                      <td className="pr-2 text-right">
                        <div className="text-xs font-semibold text-gray-600">G{g.niveau}</div>
                        <div
                          className="text-xs font-medium px-1 py-0.5 rounded-sm text-right"
                          style={{ backgroundColor: g.couleur, color: readableTextColor(g.couleur) }}
                        >
                          {g.label}
                        </div>
                      </td>
                      {config.echelleVraisemblance.map(v => {
                        const score = g.niveau * v.niveau
                        const color = getCellColor(g.niveau, v.niveau)
                        const label = getLabelForScore(g.niveau, v.niveau)
                        return (
                          <td key={v.niveau} className="p-1">
                            <div
                              className="w-24 h-16 rounded-lg flex flex-col items-center justify-center border border-white/30"
                              style={{ backgroundColor: color + '22', borderColor: color }}
                            >
                              <div
                                className="text-lg font-bold"
                                style={{ color }}
                              >
                                {score}
                              </div>
                              <div
                                className="text-xs font-medium px-1.5 py-0.5 rounded-sm mt-0.5"
                                style={{ backgroundColor: color, color: readableTextColor(color) }}
                              >
                                {label}
                              </div>
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Légende */}
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">{t.config.legendTitle}</h3>
              <div className="grid grid-cols-2 gap-3">
                {config.seuilsMatrice.map((s, i) => (
                  <div key={i} className="flex items-center gap-3 p-3 rounded-lg" style={{ backgroundColor: s.couleur + '15' }}>
                    <div className="w-10 h-10 rounded-lg flex items-center justify-center font-bold shrink-0"
                      style={{ backgroundColor: s.couleur, color: readableTextColor(s.couleur) }}>
                      {s.scoreMin}–{s.scoreMax}
                    </div>
                    <div>
                      <div className="font-semibold text-sm" style={{ color: s.couleur }}>{s.label}</div>
                      <div className="text-xs text-gray-500">{t.config.scoreRangeLabel} {s.scoreMin} → {s.scoreMax}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Cartes échelle gravité */}
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">{t.config.gravityCardTitle}</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {config.echelleGravite.map(n => (
                  <div key={n.niveau} className="p-3 rounded-lg border text-center"
                    style={{ borderColor: n.couleur, backgroundColor: n.couleur + '15' }}>
                    <div className="text-xl font-bold" style={{ color: n.couleur }}>G{n.niveau}</div>
                    <div className="text-xs font-semibold" style={{ color: n.couleur }}>{n.label}</div>
                    <div className="text-xs text-gray-500 mt-1 leading-relaxed line-clamp-2">{n.description}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Cartes échelle vraisemblance */}
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">{t.config.probCardTitle}</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {config.echelleVraisemblance.map(n => (
                  <div key={n.niveau} className="p-3 rounded-lg border text-center"
                    style={{ borderColor: n.couleur, backgroundColor: n.couleur + '15' }}>
                    <div className="text-xl font-bold" style={{ color: n.couleur }}>V{n.niveau}</div>
                    <div className="text-xs font-semibold" style={{ color: n.couleur }}>{n.label}</div>
                    <div className="text-xs text-gray-500 mt-1 leading-relaxed line-clamp-2">{n.description}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        </fieldset>

        {/* Délais d'échéance par défaut d'une action selon sa priorité — ADMIN (hors du fieldset : réglage de l'organisation, modifiable même quand l'échelle est commune) */}
        {isAdmin && activeTab === 'matrice' && (
          <div className="pt-6 mt-2 border-t border-gray-200 dark:border-gray-700">
            <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100 mb-1">{t.actionDelais.title}</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{t.actionDelais.subtitle}</p>
            <div className="flex flex-wrap gap-4">
              {(['CRITIQUE', 'MAJEUR', 'MODERE'] as const).map(k => (
                <label key={k} className="text-xs text-gray-500 dark:text-gray-400">
                  {(t.riskActions.priorites as Record<string, string>)[k]}
                  <span className="flex items-center gap-1.5 mt-1">
                    <input type="number" min={1} max={600} defaultValue={actionDelais[k]}
                      onBlur={e => saveActionDelai(k, Math.max(1, Math.min(600, Number(e.target.value) || actionDelais[k])))}
                      className="px-2 py-1.5 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm w-20" />
                    <span className="text-xs text-gray-500">{t.actionDelais.monthsUnit}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        </div>{/* ═══ fin Section 1 — Échelles et matrices ═══ */}

        {/* ═══ Section 2 — Référentiels et options ════════════════════════════ */}
        <div className={section === 'options' ? '' : 'hidden'}>

        {/* ── Entités & rôles (ADMIN uniquement) ───────────────────────────── */}
        {isAdmin && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.entites.navTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.entites.navDesc}</p>
            <a href="/configuration/entites" className="btn-primary text-sm inline-flex items-center gap-1.5">{t.entites.title} →</a>
          </section>
        )}

        {section === 'options' && <SectorSettings />}
        {/* ── Fonctionnalités optionnelles (ADMIN uniquement) ──────────────── */}
        {isAdmin && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.features.sectionTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.features.sectionDesc}</p>
            {featureErreur && <p role="alert" className="mb-4 text-sm text-red-700">{featureErreur}</p>}
            {isAdmin && <p className="mb-4"><a href="/configuration/personnalisation" className="text-sm text-ebios-700 hover:underline">{t.personnalisation.configLink} →</a></p>}
            <div className="space-y-6">
              {grouperParMenu([
                { field: 'strategieActive' as const, value: strategieActive, title: t.features.strategieTitle, desc: t.features.strategieDesc, href: '/strategie', disabled: modulesPolicy.strategie === 'FORCE_ON' || modulesPolicy.strategie === 'FORCE_OFF', indent: false, forced: modulesPolicy.strategie },
                // Option de la stratégie (réglage d'organisation, pas de politique d'instance) : visible si le module est actif.
                ...((modulesPolicy.strategie === 'FORCE_OFF' ? false : modulesPolicy.strategie === 'FORCE_ON' || strategieActive)
                  ? [{ field: 'strategieCadreFige' as const, value: strategieCadreFige, title: t.features.strategieCadreFigeTitle, desc: t.features.strategieCadreFigeDesc, href: '/strategie', disabled: false, indent: true }]
                  : []),
                { field: 'qualificationActive' as const, value: qualificationActive, title: t.features.qualificationTitle, desc: t.features.qualificationDesc, href: 'https://club-ebios.org/site/', disabled: false, indent: false },
                { field: 'qualificationObligatoire' as const, value: qualificationObligatoire, title: t.features.qualificationObligTitle, desc: t.features.qualificationObligDesc, href: 'https://club-ebios.org/site/', disabled: !qualificationActive, indent: true },
                { field: 'conformiteActive' as const, value: conformiteActive, title: t.features.conformiteTitle, desc: t.features.conformiteDesc, href: 'https://club-ebios.org/site/', disabled: false, indent: false },
                { field: 'conseilsAteliersActive' as const, value: conseilsAteliersActive, title: t.features.conseilsTitle, desc: t.features.conseilsDesc, href: 'https://club-ebios.org/site/', disabled: false, indent: false },
                { field: 'acceptationRisquesActive' as const, value: acceptationRisquesActive, title: t.features.acceptationRisquesTitle, desc: t.features.acceptationRisquesDesc, href: 'https://club-ebios.org/site/', disabled: false, indent: false },
                { field: 'gelApresAcceptationActive' as const, value: gelApresAcceptationActive, title: t.features.gelApresAcceptationTitle, desc: t.features.gelApresAcceptationDesc, href: 'https://club-ebios.org/site/', disabled: !acceptationRisquesActive, indent: true },
                { field: 'interdireAutoApprobation' as const, value: interdireAutoApprobation, title: t.features.interdireAutoApprobationTitle, desc: t.features.interdireAutoApprobationDesc, href: 'https://club-ebios.org/site/', disabled: false, indent: false },
                { field: 'petiteStructure' as const, value: petiteStructure, title: t.features.petiteStructureTitle, desc: t.features.petiteStructureDesc, href: '/configuration/entites', disabled: false, indent: false },
                { field: 'registreRisquesActive' as const, value: registreRisquesActive, title: t.features.registreRisquesTitle, desc: t.features.registreRisquesDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.registreRisques === 'FORCE_ON' || modulesPolicy.registreRisques === 'FORCE_OFF', indent: false, forced: modulesPolicy.registreRisques },
                { field: 'adminValideurRisquesActive' as const, value: adminValideurRisquesActive, title: t.features.adminValideurRisquesTitle, desc: t.features.adminValideurRisquesDesc, href: '/validations', disabled: modulesPolicy.adminValideurRisques === 'FORCE_ON' || modulesPolicy.adminValideurRisques === 'FORCE_OFF', indent: false, forced: modulesPolicy.adminValideurRisques },
                { field: 'campagnesRcsaActive' as const, value: campagnesRcsaActive, title: t.features.campagnesRcsaTitle, desc: t.features.campagnesRcsaDesc, href: '/campagnes', disabled: modulesPolicy.campagnesRcsa === 'FORCE_ON' || modulesPolicy.campagnesRcsa === 'FORCE_OFF' || !registreRisquesActive, indent: true, forced: modulesPolicy.campagnesRcsa },
                { field: 'incidentsActive' as const, value: incidentsActive, title: t.features.incidentsTitle, desc: t.features.incidentsDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.incidents === 'FORCE_ON' || modulesPolicy.incidents === 'FORCE_OFF', indent: false, forced: modulesPolicy.incidents },
                { field: 'controlePermanentActive' as const, value: controlePermanentActive, title: t.features.controlePermanentTitle, desc: t.features.controlePermanentDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.controlePermanent === 'FORCE_ON' || modulesPolicy.controlePermanent === 'FORCE_OFF', indent: false, forced: modulesPolicy.controlePermanent },
                { field: 'auditInterneActive' as const, value: auditInterneActive, title: t.features.auditInterneTitle, desc: t.features.auditInterneDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.auditInterne === 'FORCE_ON' || modulesPolicy.auditInterne === 'FORCE_OFF', indent: false, forced: modulesPolicy.auditInterne },
                { field: 'kriActive' as const, value: kriActive, title: t.features.kriTitle, desc: t.features.kriDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.kri === 'FORCE_ON' || modulesPolicy.kri === 'FORCE_OFF', indent: false, forced: modulesPolicy.kri },
                { field: 'reglementaireActive' as const, value: reglementaireActive, title: t.features.reglementaireTitle, desc: t.features.reglementaireDesc, href: 'https://www.eiopa.europa.eu/digital-operational-resilience-act-dora_en', disabled: modulesPolicy.reglementaire === 'FORCE_ON' || modulesPolicy.reglementaire === 'FORCE_OFF', indent: false, forced: modulesPolicy.reglementaire },
                { field: 'secondeLigneActive' as const, value: secondeLigneActive, title: t.features.secondeLigneTitle, desc: t.features.secondeLigneDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.secondeLigne === 'FORCE_ON' || modulesPolicy.secondeLigne === 'FORCE_OFF', indent: false, forced: modulesPolicy.secondeLigne },
                { field: 'auditeurHorsDefinition' as const, value: auditeurHorsDefinition, title: t.features.auditeurHorsDefinitionTitle, desc: t.features.auditeurHorsDefinitionDesc, href: 'https://www.theiia.org/en/standards/', disabled: secondeLigneActive, indent: true },
                { field: 'profilsOperationnelsActive' as const, value: profilsOperationnelsActive, title: t.features.profilsOperationnelsTitle, desc: t.features.profilsOperationnelsDesc, href: '/maturite', disabled: modulesPolicy.profilsOperationnels === 'FORCE_ON' || modulesPolicy.profilsOperationnels === 'FORCE_OFF', indent: false, forced: modulesPolicy.profilsOperationnels },
                { field: 'appetenceActive' as const, value: appetenceActive, title: t.features.appetenceTitle, desc: t.features.appetenceDesc, href: '/appetence', disabled: modulesPolicy.appetence === 'FORCE_ON' || modulesPolicy.appetence === 'FORCE_OFF' || !(registreRisquesActive || kriActive || profilsOperationnelsActive), indent: false, forced: modulesPolicy.appetence },
                { field: 'rapportsGrcActive' as const, value: rapportsGrcActive, title: t.features.rapportsGrcTitle, desc: t.features.rapportsGrcDesc, href: '/rapports', disabled: modulesPolicy.rapportsGrc === 'FORCE_ON' || modulesPolicy.rapportsGrc === 'FORCE_OFF', indent: false, forced: modulesPolicy.rapportsGrc },
                { field: 'ropaSousTraitantActive' as const, value: ropaSousTraitantActive, title: t.features.ropaSousTraitantTitle, desc: t.features.ropaSousTraitantDesc, href: '/rgpd', disabled: modulesPolicy.ropaSousTraitant === 'FORCE_ON' || modulesPolicy.ropaSousTraitant === 'FORCE_OFF', indent: false, forced: modulesPolicy.ropaSousTraitant },
                { field: 'projets360Active' as const, value: projets360Active, title: t.features.projets360Title, desc: t.features.projets360Desc, href: '/projets', disabled: modulesPolicy.projets360 === 'FORCE_ON' || modulesPolicy.projets360 === 'FORCE_OFF', indent: false, forced: modulesPolicy.projets360 },
                { field: 'homologationsActive' as const, value: homologationsActive, title: t.features.homologationsTitle, desc: t.features.homologationsDesc, href: '/homologations', disabled: modulesPolicy.homologations === 'FORCE_ON' || modulesPolicy.homologations === 'FORCE_OFF', indent: false, forced: modulesPolicy.homologations },
                { field: 'registreIaActive' as const, value: registreIaActive, title: t.features.registreIaTitle, desc: t.features.registreIaDesc, href: '/registre-ia', disabled: modulesPolicy.registreIa === 'FORCE_ON' || modulesPolicy.registreIa === 'FORCE_OFF', indent: false, forced: modulesPolicy.registreIa },
                { field: 'soaLectureSeuleActive' as const, value: soaLectureSeuleActive, title: t.features.soaLectureSeuleTitle, desc: t.features.soaLectureSeuleDesc, href: '/conformite', disabled: modulesPolicy.soaLectureSeule === 'FORCE_ON' || modulesPolicy.soaLectureSeule === 'FORCE_OFF', indent: false, forced: modulesPolicy.soaLectureSeule },
                { field: 'plansPrivesSecondeLigneActive' as const, value: plansPrivesSecondeLigneActive, title: t.features.plansPrivesSecondeLigneTitle, desc: t.features.plansPrivesSecondeLigneDesc, href: '/actions', disabled: modulesPolicy.plansPrivesSecondeLigne === 'FORCE_ON' || modulesPolicy.plansPrivesSecondeLigne === 'FORCE_OFF', indent: false, forced: modulesPolicy.plansPrivesSecondeLigne, choix: { non: t.features.plansPrivesSecondeLigneNon, oui: t.features.plansPrivesSecondeLigneOui } },
                { field: 'memeValideurDeuxNiveauxActive' as const, value: memeValideurDeuxNiveauxActive, title: t.features.memeValideurDeuxNiveauxTitle, desc: t.features.memeValideurDeuxNiveauxDesc, href: '/validations', disabled: modulesPolicy.memeValideurDeuxNiveaux === 'FORCE_ON' || modulesPolicy.memeValideurDeuxNiveaux === 'FORCE_OFF', indent: false, forced: modulesPolicy.memeValideurDeuxNiveaux },
                { field: 'mcpActive' as const, value: mcpActive, title: t.features.mcpTitle, desc: t.features.mcpDesc, href: '/mcp-activite', disabled: false },
              ], f => menuDuChamp(f.field)).map(g => (
                <div key={g.menu}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">{libelleMenu(g.menu)}</h3>
                  <div className="space-y-3">
              {g.items.map(f => {
                const forced = (f as { forced?: string }).forced // 'FORCE_ON' | 'FORCE_OFF' | undefined
                const isForced = forced === 'FORCE_ON' || forced === 'FORCE_OFF'
                const off = f.disabled && !isForced // « off » = dépendance non satisfaite (hors forçage)
                const locked = f.disabled           // toggle non actionnable (dépendance OU forçage instance)
                const effValue = isForced ? f.value : (f.value && !off)
                return (
                <div key={f.field} className={`flex items-start justify-between gap-4 p-4 rounded-lg border border-gray-200 bg-gray-50 ${f.indent ? 'ml-6' : ''}`}>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-800">{f.title}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{f.desc}</p>
                    {/* Prérequis explicite seulement pour la qualification obligatoire : les autres options dépendantes
                        (appétence, RCSA, gel…) l'énoncent déjà dans leur description (audit UX C7). */}
                    {off && f.field === 'qualificationObligatoire' && <p className="text-xs text-amber-700 mt-0.5">{t.features.qualificationObligRequires}</p>}
                    {isForced && <p className="text-xs text-ebios-700 mt-0.5"><Lock size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {forced === 'FORCE_ON' ? t.features.moduleForcedOn : t.features.moduleForcedOff}</p>}
                    <a href={f.href} target="_blank" rel="noopener noreferrer" className="text-xs text-ebios-600 hover:text-ebios-800 hover:underline mt-1 inline-block">
                      {t.features.learnMore}
                    </a>
                  </div>
                  {/* Option à deux choix (arbitrage 1.0.6) : deux boutons radio aux libellés explicites plutôt qu'un interrupteur. */}
                  {(f as { choix?: { non: string; oui: string } }).choix ? (() => {
                    const choix = (f as { choix: { non: string; oui: string } }).choix
                    return (
                      <div role="radiogroup" aria-label={f.title} className="flex flex-col gap-1.5 shrink-0 max-w-md">
                        {([[false, choix.non], [true, choix.oui]] as const).map(([v, label]) => (
                          <label key={String(v)} className={`flex items-start gap-2 text-sm text-gray-700 ${(savingFeatures || locked) ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                            <input type="radio" name={f.field} className="mt-0.5" checked={effValue === v} disabled={savingFeatures || locked}
                              onChange={() => { if (f.value !== v) void saveFeature(f.field, v) }} />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                    )
                  })() : (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={effValue}
                    aria-label={f.title}
                    disabled={savingFeatures || locked}
                    onClick={() => saveFeature(f.field, !f.value)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${effValue ? 'bg-ebios-600' : 'bg-gray-500 dark:bg-gray-400'} ${(savingFeatures || locked) ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${effValue ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                  )}
                </div>
                )
              })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── Contrôle quatre yeux (ADMIN uniquement, D10/D11) ── */}
        {isAdmin && (() => {
          const forced = modulesPolicy.quatreYeux
          const isForced = forced === 'FORCE_ON' || forced === 'FORCE_OFF'
          const niveauEffectif: NiveauQuatreYeux = forced === 'FORCE_ON' ? 'ACTIF' : forced === 'FORCE_OFF' ? 'DESACTIVE' : quatreYeuxNiveau
          const verrou = savingFeatures || isForced
          return (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.features.quatreYeuxTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.features.quatreYeuxDesc}</p>
            {isForced && <p className="text-xs text-ebios-700 mb-3"><Lock size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {forced === 'FORCE_ON' ? t.features.moduleForcedOn : t.features.moduleForcedOff}</p>}
            <div className="space-y-4 p-4 rounded-lg border border-gray-200 bg-gray-50">
              <div role="radiogroup" aria-label={t.features.quatreYeuxTitle} className="flex flex-col gap-1.5">
                {NIVEAUX_QUATRE_YEUX.map(n => (
                  <label key={n} className="text-sm text-gray-700 flex items-center gap-2">
                    <input type="radio" name="quatreYeuxNiveau" checked={niveauEffectif === n} disabled={verrou}
                      onChange={() => saveQuatreYeux({ quatreYeuxNiveau: n })} />
                    {t.features.quatreYeuxNiveaux[n]}
                  </label>
                ))}
              </div>
              {niveauEffectif === 'LIMITE' && (
                <fieldset className="ml-6">
                  <legend className="block text-xs font-medium text-gray-600 mb-1">{t.features.quatreYeuxActionsLabel}</legend>
                  <div className="flex flex-col gap-1.5">
                    {ACTIONS_QUATRE_YEUX.map(a => (
                      <label key={a} className="text-sm text-gray-700 flex items-center gap-2">
                        <input type="checkbox" checked={quatreYeuxActions.includes(a)} disabled={verrou}
                          onChange={e => saveQuatreYeux({ quatreYeuxActions: e.target.checked ? [...quatreYeuxActions, a] : quatreYeuxActions.filter(x => x !== a) })} />
                        {t.features.quatreYeuxActions[a]}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <label className="text-sm text-gray-700 flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={validationAnalyseSystematique} disabled={savingFeatures}
                  onChange={e => saveFeature('validationAnalyseSystematique', e.target.checked)} />
                <span>
                  {t.features.validationAnalyseSystematiqueTitle}
                  <span className="block text-xs text-gray-500">{t.features.validationAnalyseSystematiqueDesc}</span>
                </span>
              </label>
            </div>
          </section>
          )
        })()}

        {/* ── Options de la donnée golden (ADMIN uniquement, D14a–D14f) ── */}
        {isAdmin && optionsGolden && <OptionsGoldenEditor initial={optionsGolden} />}

        {/* ── Planification de l'audit et du contrôle (ADMIN, avec l'un des deux modules) ── */}
        {isAdmin && (auditInterneActive || controlePermanentActive) && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.planification.titre}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.planification.description}</p>
            <PlanificationSettings />
          </section>
        )}

        {/* ── Dérogations : activation + paramétrage réunis (ADMIN uniquement) ── */}
        {isAdmin && (
          <section className="mt-8 card p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-gray-800 mb-1">{t.features.derogationsTitle}</h2>
                <p className="text-sm text-gray-500">{t.features.derogationsDesc}</p>
              </div>
              <button
                type="button" role="switch" aria-checked={derogationsActive} aria-label={t.features.derogationsTitle}
                disabled={savingFeatures}
                onClick={() => saveFeature('derogationsActive', !derogationsActive)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${derogationsActive ? 'bg-ebios-600' : 'bg-gray-500 dark:bg-gray-400'} ${savingFeatures ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${derogationsActive ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>
            {/* Paramétrage fin — visible seulement quand les dérogations sont activées */}
            {derogationsActive && (
              <div className="mt-4 space-y-4 p-4 rounded-lg border border-gray-200 bg-gray-50">
                {/* Niveau de workflow */}
                <div>
                  <span className="block text-xs font-medium text-gray-600 mb-1">{t.features.derogationWorkflowLabel}</span>
                  <div className="flex flex-col gap-1.5">
                    {([
                      { v: 'AUTONOME', label: t.features.derogationWfAutonome },
                      { v: 'RSSI', label: t.features.derogationWfRssi },
                      { v: 'RSSI_METIER', label: t.features.derogationWfRssiMetier },
                    ]).map(o => (
                      <label key={o.v} className="text-sm text-gray-700 flex items-center gap-2">
                        <input type="radio" name="derogWf" checked={derogationWorkflow === o.v} disabled={savingFeatures}
                          onChange={() => saveDerogationWorkflow(o.v)} />
                        {o.label}
                      </label>
                    ))}
                  </div>
                </div>
                {/* Double regard (seulement si un RSSI intervient) */}
                {derogationWorkflow !== 'AUTONOME' && (
                  <label className="text-sm text-gray-700 flex items-center gap-2">
                    <input type="checkbox" checked={derogationDoubleRegard} disabled={savingFeatures}
                      onChange={e => saveFeature('derogationDoubleRegard', e.target.checked)} />
                    {t.features.derogationDoubleRegardLabel}
                  </label>
                )}
                {/* Un contrôle dérogé sort-il du catalogue de vulnérabilités ? */}
                <label className="text-sm text-gray-700 flex items-center gap-2">
                  <input type="checkbox" checked={derogationSortCatalogue} disabled={savingFeatures}
                    onChange={e => saveFeature('derogationSortCatalogue', e.target.checked)} />
                  {t.features.derogationSortCatalogueLabel}
                </label>
                {/* Durée / alerte */}
                <div className="flex flex-wrap gap-6">
                  <label className="text-sm text-gray-700">
                    <span className="block text-xs font-medium text-gray-600 mb-1">{t.features.derogationDureeLabel}</span>
                    <input type="number" min={1} max={3650} value={derogationDuree}
                      onChange={e => setDerogationDuree(Number(e.target.value))}
                      onBlur={e => saveDerogationInt('derogationDureeDefautJours', Math.max(1, Math.min(3650, Number(e.target.value) || 180)))}
                      disabled={savingFeatures}
                      className="w-28 px-2 py-1 rounded-sm border border-gray-300 text-sm" />
                  </label>
                  <label className="text-sm text-gray-700">
                    <span className="block text-xs font-medium text-gray-600 mb-1">{t.features.derogationAlerteLabel}</span>
                    <input type="number" min={1} max={365} value={derogationAlerte}
                      onChange={e => setDerogationAlerte(Number(e.target.value))}
                      onBlur={e => saveDerogationInt('derogationAlerteJours', Math.max(1, Math.min(365, Number(e.target.value) || 30)))}
                      disabled={savingFeatures}
                      className="w-28 px-2 py-1 rounded-sm border border-gray-300 text-sm" />
                  </label>
                  <label className="text-sm text-gray-700">
                    <span className="block text-xs font-medium text-gray-600 mb-1">{t.features.derogationDureeMaxLabel}</span>
                    <input type="number" min={1} max={3650} value={derogationDureeMax}
                      onChange={e => setDerogationDureeMax(Number(e.target.value))}
                      onBlur={e => saveDerogationInt('derogationDureeMaxJours', Math.max(1, Math.min(3650, Number(e.target.value) || 365)))}
                      disabled={savingFeatures}
                      className="w-28 px-2 py-1 rounded-sm border border-gray-300 text-sm" />
                  </label>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ── Archivage des missions de contrôle/audit ── */}
        {isAdmin && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.features.archivageTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.features.archivageDesc}</p>
            <label className="text-sm text-gray-700">
              <span className="block text-xs font-medium text-gray-600 mb-1">{t.features.archivageAnneesLabel}</span>
              <input type="number" min={1} max={30} value={archivageAnnees}
                onChange={e => setArchivageAnnees(Number(e.target.value))}
                onBlur={e => saveArchivageAnnees(Math.max(1, Math.min(30, Number(e.target.value) || 5)))}
                disabled={savingFeatures}
                className="w-28 px-2 py-1 rounded-sm border border-gray-300 text-sm" />
            </label>
          </section>
        )}

        {/* ── Secteurs d'activité proposés à la saisie (les autres sont masqués) ── */}
        {isAdmin && secteursMasques !== null && (
          <section className="mt-8 card p-6">
            <SecteursMasquesEditor initial={secteursMasques} />
          </section>
        )}

        {/* ── Patterns d'architecture de SI : plafond de sélection par analyse ── */}
        {isAdmin && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.patternsArchi.title}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.patternsArchi.maxHelp}</p>
            <label className="text-sm text-gray-700">
              <span className="block text-xs font-medium text-gray-600 mb-1">{t.patternsArchi.maxLabel}</span>
              <input type="number" min={1} max={PATTERNS_MAX_MAX} value={patternsMax}
                onChange={e => setPatternsMax(Number(e.target.value))}
                onBlur={e => savePatternsMax(Math.max(1, Math.min(24, Math.floor(Number(e.target.value)) || 12)))}
                disabled={savingFeatures}
                className="w-28 px-2 py-1 rounded-sm border border-gray-300 text-sm" />
            </label>
            <fieldset className="mt-5 min-w-0">
              <legend className="text-sm font-medium text-gray-700 dark:text-gray-300">{t.patternsArchi.hiddenLabel}</legend>
              <p className="mt-1 text-xs text-gray-500">{t.patternsArchi.hiddenHelp}</p>
              <div className="mt-2 grid gap-1 sm:grid-cols-2">
                {ARCHI_PATTERNS.map(pattern => <label key={pattern.code} className="flex min-w-0 items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                  <input type="checkbox" checked={hiddenPatterns.includes(pattern.code)} disabled={savingFeatures}
                    onChange={() => { const next = hiddenPatterns.includes(pattern.code) ? hiddenPatterns.filter(code => code !== pattern.code) : [...hiddenPatterns, pattern.code]; void saveHiddenPatterns(next) }} />
                  <span className="min-w-0 break-words">{patternLabel(pattern.code, locale)}</span>
                </label>)}
              </div>
            </fieldset>
          </section>
        )}

        {/* ── Socle GRC : taxonomie de risques (si le registre est activé) ── */}
        {isAdmin && registreRisquesActive && taxonomieRisques !== null && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.taxonomie.sectionTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.taxonomie.sectionDesc}</p>
            <TaxonomieEditor initial={taxonomieRisques} />
          </section>
        )}

        {/* ── Options de conformité (Palier 2 — ADMIN, si conformité active) ── */}
        {isAdmin && conformiteActive && (
          <section id="conformite-config" className="mt-8 card p-6 scroll-mt-24">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.confOptions.sectionTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.confOptions.sectionDesc}</p>
            <div className="space-y-4">
              {/* Niveau de portage */}
              <div className="p-4 rounded-lg border border-gray-200 bg-gray-50">
                <label htmlFor="cfg-conformite-niveau" className="block text-sm font-medium text-gray-800 mb-1">{t.confOptions.niveauLabel}</label>
                <p className="text-xs text-gray-500 mb-2">{t.confOptions.niveauDesc}</p>
                <select
                  id="cfg-conformite-niveau"
                  value={conformiteNiveau}
                  disabled={savingConfOpt}
                  onChange={e => saveConformiteOption('conformiteNiveau', e.target.value)}
                  className="input max-w-md"
                >
                  <option value="ANALYSE">{t.confOptions.niveauAnalyse}</option>
                  <option value="ORGANISATION">{t.confOptions.niveauOrganisation}</option>
                </select>
              </div>
              {/* Mode de snapshot */}
              <div className="p-4 rounded-lg border border-gray-200 bg-gray-50">
                <label htmlFor="cfg-conformite-snapshot" className="block text-sm font-medium text-gray-800 mb-1">{t.confOptions.snapshotLabel}</label>
                <p className="text-xs text-gray-500 mb-2">{t.confOptions.snapshotDesc}</p>
                <select
                  id="cfg-conformite-snapshot"
                  value={conformiteSnapshotMode}
                  disabled={savingConfOpt}
                  onChange={e => saveConformiteOption('conformiteSnapshotMode', e.target.value)}
                  className="input max-w-md"
                >
                  <option value="MANUEL">{t.confOptions.snapshotManuel}</option>
                  <option value="AUTO">{t.confOptions.snapshotAuto}</option>
                  <option value="CHANGEMENT">{t.confOptions.snapshotChangement}</option>
                </select>
                {/* Périodicité — seulement en mode AUTO */}
                {conformiteSnapshotMode === 'AUTO' && (
                  <div className="mt-3">
                    <label htmlFor="cfg-conformite-periode" className="block text-sm font-medium text-gray-800 mb-1">{t.confOptions.periodeLabel}</label>
                    <p className="text-xs text-gray-500 mb-2">{t.confOptions.periodeDesc}</p>
                    <select id="cfg-conformite-periode" value={conformiteSnapshotPeriode} disabled={savingConfOpt}
                      onChange={e => saveConformiteOption('conformiteSnapshotPeriode', e.target.value)} className="input max-w-md">
                      <option value="MENSUEL">{t.confOptions.periodeMensuel}</option>
                      <option value="TRIMESTRIEL">{t.confOptions.periodeTrimestriel}</option>
                      <option value="SEMESTRIEL">{t.confOptions.periodeSemestriel}</option>
                      <option value="ANNUEL">{t.confOptions.periodeAnnuel}</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ── Personnalisation du questionnaire de qualification (ADMIN, si actif) ── */}
        {isAdmin && qualificationActive && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.qualifEditor.sectionTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.qualifEditor.sectionDesc}</p>
            <QualificationQuestionnaireEditor
              initial={qualifQuestionnaire}
              builtins={QUALIFICATION_QUESTIONS.map(q => ({ id: q.id, label: (t.qualification.questions as Record<string, string>)[q.id] ?? q.id }))}
            />
          </section>
        )}

        {/* ── Section entités responsables (ADMIN uniquement) ─────────────── */}
        {isAdmin && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.config.entitesTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.config.entitesSubtitle}</p>

            {/* Liste des entités existantes */}
            {entites.length === 0 ? (
              <p className="text-sm text-gray-500 italic mb-4">{t.config.entitesEmpty}</p>
            ) : (
              <div className="flex flex-wrap gap-2 mb-4">
                {entites.map((e, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 text-sm font-medium"
                  >
                    {e}
                    <button
                      type="button"
                      onClick={() => removeEntite(idx)}
                      className="text-indigo-500 hover:text-red-600 transition-colors font-bold leading-none"
                      aria-label={`${t.delete} ${e}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Champ ajout */}
            <div className="flex gap-2">
              <input
                type="text"
                value={newEntite}
                onChange={e => setNewEntite(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addEntite() } }}
                placeholder={t.config.entitesPh}
                aria-label={t.config.entitesPh}
                className="input flex-1 text-sm"
              />
              <button
                type="button"
                onClick={addEntite}
                disabled={!newEntite.trim()}
                className="btn-secondary text-sm px-4"
              >
                {t.config.entitesAdd}
              </button>
            </div>

            {/* Bouton sauvegarde entités */}
            <div className="flex items-center gap-3 mt-4">
              {savedEntites && (
                <span className="text-sm text-green-700 font-medium">{t.config.entitesSaved}</span>
              )}
              <button
                type="button"
                onClick={saveEntites}
                disabled={savingEntites}
                className="btn-primary text-sm"
              >
                {savingEntites ? t.config.entitesSaving : t.config.entitesSave}
              </button>
            </div>
          </section>
        )}

        {/* ── Types d'impacts configurables (#8, ADMIN) ───────────────────── */}
        {isAdmin && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.config.impactsTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.config.impactsSubtitle}</p>

            <div className="space-y-2 mb-4">
              {typesImpacts.map((it, idx) => (
                <div key={it.id} className="flex items-center gap-2">
                  <input
                    value={it.icon}
                    onChange={e => updateImpact(idx, 'icon', e.target.value)}
                    className="input w-14 text-center text-lg"
                    maxLength={4}
                    aria-label={t.a11y.icon}
                  />
                  <input
                    value={it.label}
                    onChange={e => updateImpact(idx, 'label', e.target.value)}
                    placeholder={t.config.impactsLabelPh}
                    aria-label={`${it.icon} ${t.config.impactsLabelPh}`.trim()}
                    className="input flex-1 text-sm"
                  />
                  <button type="button" onClick={() => removeImpact(idx)} className="text-gray-400 hover:text-red-600 px-2" aria-label={t.delete}>✕</button>
                </div>
              ))}
            </div>
            <button type="button" onClick={addImpact} className="btn-secondary text-sm">{t.config.impactsAdd}</button>

            <div className="flex items-center gap-3 mt-4">
              {savedImpacts && <span className="text-sm text-green-700 font-medium">{t.config.sectionSaved}</span>}
              <button type="button" onClick={saveImpacts} disabled={savingImpacts} className="btn-primary text-sm">
                {savingImpacts ? t.config.entitesSaving : t.config.sectionSave}
              </button>
            </div>
          </section>
        )}

        {/* ── Référentiels par défaut configurables (#8, ADMIN) ───────────── */}
        {isAdmin && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.config.refsTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.config.refsSubtitle}</p>

            <div className="space-y-1.5 mb-4">
              {referentiels.map((r, idx) => (
                <div key={idx} className={`flex items-center gap-3 p-2 rounded-lg border ${r.actif ? 'border-ebios-200 dark:border-ebios-700 bg-ebios-50/40 dark:bg-ebios-900/20' : 'border-gray-200 bg-gray-50 opacity-60'}`}>
                  <button
                    type="button"
                    onClick={() => toggleRef(idx)}
                    className={`relative w-10 h-6 rounded-full transition-colors shrink-0 ${r.actif ? 'bg-ebios-500' : 'bg-gray-500 dark:bg-gray-400'}`}
                    aria-label={r.actif ? t.config.refsDisable : t.config.refsEnable}
                  >
                    <span className={`absolute top-1 left-1 w-4 h-4 bg-[white] rounded-full shadow-sm transition-transform ${r.actif ? 'translate-x-4' : 'translate-x-0'}`} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-gray-800">{r.nom}</div>
                    {r.description && <div className="text-xs text-gray-500 truncate">{r.description}</div>}
                  </div>
                  <button type="button" onClick={() => removeRef(idx)} className="text-gray-400 hover:text-red-600 px-1" aria-label={t.delete}>✕</button>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                value={newRef}
                onChange={e => setNewRef(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addRef() } }}
                placeholder={t.config.refsPh}
                aria-label={t.config.refsPh}
                className="input flex-1 text-sm"
              />
              <button type="button" onClick={addRef} disabled={!newRef.trim()} className="btn-secondary text-sm px-4">{t.config.entitesAdd}</button>
            </div>

            <div className="flex items-center gap-3 mt-4">
              {savedRef && <span className="text-sm text-green-700 font-medium">{t.config.sectionSaved}</span>}
              <button type="button" onClick={saveReferentiels} disabled={savingRef} className="btn-primary text-sm">
                {savingRef ? t.config.entitesSaving : t.config.sectionSave}
              </button>
            </div>
          </section>
        )}

        {/* ── Options de traitement du risque configurables (ADMIN) ───────── */}
        {isAdmin && (
          <section className="mt-8 card p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-1">{t.config.strategiesTitle}</h2>
            <p className="text-sm text-gray-500 mb-4">{t.config.strategiesSubtitle}</p>
            <div className="space-y-3 mb-4">
              {strategies.map((s, idx) => (
                <div key={s.value} className="p-3 rounded-lg border border-gray-200 bg-gray-50/50">
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${s.color}`}>{trStrat(s.value)}</span>
                    <input
                      value={s.label}
                      onChange={e => updateStrat(idx, 'label', e.target.value)}
                      className="input flex-1 text-sm font-medium"
                      placeholder={t.config.strategiesLabelPh}
                      aria-label={`${trStrat(s.value)} — ${t.config.strategiesLabelPh}`}
                    />
                  </div>
                  <input
                    value={s.description}
                    onChange={e => updateStrat(idx, 'description', e.target.value)}
                    className="input w-full text-sm mb-2"
                    placeholder={t.config.strategiesDescPh}
                    aria-label={`${trStrat(s.value)} — ${t.config.strategiesDescPh}`}
                  />
                  <input
                    value={s.conseil}
                    onChange={e => updateStrat(idx, 'conseil', e.target.value)}
                    className="input w-full text-xs"
                    placeholder={t.config.strategiesAdvicePh}
                    aria-label={`${trStrat(s.value)} — ${t.config.strategiesAdvicePh}`}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center gap-3">
              {savedStrat && <span className="text-sm text-green-700 font-medium">{t.config.strategiesSaved}</span>}
              <button type="button" onClick={saveStrategies} disabled={savingStrat} className="btn-primary text-sm">
                {savingStrat ? t.config.strategiesSaving : t.config.strategiesSave}
              </button>
            </div>
          </section>
        )}

        </div>{/* ═══ fin Section 2 — Référentiels et options ═══ */}

        {/* ═══ Section 3 — Exemples des ateliers ══════════════════════════════ */}
        <div className={section === 'exemples' ? '' : 'hidden'}>
          <div className="mt-8 mb-2">
            <h2 className="text-base font-semibold text-gray-800 dark:text-gray-100 mb-1">{t.config.examplesTitle}</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">{t.config.examplesIntro}</p>
          </div>

          {selectedEx === null ? (
            /* ── Damier des catégories (groupées par atelier) ── */
            <>
              {[1, 2, 3, 4, 5].map(atelier => {
                const cats = EXEMPLES_CATEGORIES.filter(c => c.atelier === atelier)
                if (!cats.length) return null
                return (
                  <div key={atelier} className="mt-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ebios-700 dark:text-ebios-300 mb-2">
                      {t.config.exEditor.atelier} {atelier}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {cats.map(def => {
                        const rows = exRows[def.key] ?? []
                        const catLabel = (t.config.exEditor.cats as Record<string, string>)[def.key] ?? def.labelDefault
                        return (
                          <button key={def.key} type="button"
                            onClick={() => { setSelectedEx(def.key); setSavedEx(null) }}
                            className="text-left card p-4 hover:shadow-md hover:border-ebios-300 dark:hover:border-ebios-600 transition-all group">
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <h4 className="font-semibold text-gray-800 dark:text-gray-100">{catLabel}</h4>
                              <span className="text-ebios-500 group-hover:translate-x-0.5 transition-transform" aria-hidden="true">→</span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs text-gray-500">{rows.length} {t.config.exEditor.count}</span>
                              {exOverride[def.key] && (
                                <span className="text-xs px-2 py-0.5 rounded-full bg-ebios-100 text-ebios-700 dark:bg-ebios-900/40 dark:text-ebios-200 font-medium">
                                  {t.config.exEditor.customized}
                                </span>
                              )}
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </>
          ) : (() => {
            /* ── Vue dédiée : édition d'une seule catégorie ── */
            const def = getCategoryDef(selectedEx as never)
            if (!def) return null
            const rows = exRows[def.key] ?? []
            const catLabel = (t.config.exEditor.cats as Record<string, string>)[def.key] ?? def.labelDefault
            return (
              <div className="mt-6">
                <button type="button" onClick={() => setSelectedEx(null)}
                  className="text-sm text-ebios-600 hover:text-ebios-800 dark:text-ebios-300 font-medium mb-3 inline-flex items-center gap-1">
                  ← {t.config.exEditor.backToCategories}
                </button>
                <section className="card p-5">
                  <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <h4 className="font-semibold text-gray-800 dark:text-gray-100">{catLabel}</h4>
                      <span className="text-xs text-gray-500">{rows.length} {t.config.exEditor.count}</span>
                      {exOverride[def.key] && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-ebios-100 text-ebios-700 dark:bg-ebios-900/40 dark:text-ebios-200 font-medium">
                          {t.config.exEditor.customized}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {rows.map((row, idx) => (
                      <div key={idx} className="relative border border-gray-200 dark:border-gray-700 rounded-xl p-3 pr-10 bg-gray-50/50 dark:bg-gray-800/40">
                        <button type="button" onClick={() => removeEx(def.key, idx)} title={t.config.exEditor.remove}
                          className="absolute top-2 right-2 w-7 h-7 flex items-center justify-center rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30">
                          ✕
                        </button>
                        <div className="flex flex-wrap gap-3">
                          {def.fields.map(f => (
                            <div key={f.key} className={exFieldWidth(f)}>
                              <label htmlFor={exFieldId(def.key, idx, f.key)} className="block text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1">{fieldLabel(f.key)}</label>
                              {renderExField(def.key, idx, row, f)}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-3 mt-3 flex-wrap">
                    <button type="button" onClick={() => addEx(def.key)}
                      className="text-sm text-ebios-600 hover:text-ebios-800 dark:text-ebios-300 font-medium">
                      {t.config.exEditor.add}
                    </button>
                    <div className="flex items-center gap-3">
                      {savedEx === def.key && <span className="text-sm text-green-700 font-medium">{t.config.exEditor.saved}</span>}
                      <button type="button" onClick={() => resetEx(def.key)}
                        className="text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400">
                        {t.config.exEditor.reset}
                      </button>
                      <button type="button" onClick={() => saveEx(def.key)} disabled={savingEx === def.key} className="btn-primary text-sm">
                        {savingEx === def.key ? t.config.exEditor.saving : t.config.exEditor.save}
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            )
          })()}
        </div>

        {/* Bouton sauvegarde bas de page (échelles) */}
        {isAdmin && section === 'echelles' && (
          <div className="flex items-center justify-end gap-3 mt-8 pt-6 border-t border-gray-200">
            {saved && <span className="text-sm text-green-700 font-medium">{t.config.savedFull}</span>}
            <button onClick={save} disabled={saving} className="btn-primary">
              {saving ? t.config.savingLabel : t.config.saveLong}
            </button>
          </div>
        )}{/* ═══ fin Section 3 — Exemples des ateliers ═══ */}

        {/* Échelle de maturité CMMI (module Maturité) — modifiable par l'ADMIN. */}
        {section === 'echelles' && <MaturityScaleEditor isAdmin={isAdmin} />}

        {/* ═══ Section 4 — Écosystème (échelles de dangerosité des PP) ═════════ */}
        <div className={section === 'ecosysteme' ? '' : 'hidden'}>
          <EchellesEcosystemeEditor isAdmin={isAdmin} />
        </div>

        {/* ═══ Section 5 — Tiers (identités de tiers : référentiel des personnes morales) ═══ */}
        {section === 'tiers' && <TierIdentityPanel />}

        {/* ═══ Section 6 — Projets (risques présents par défaut dans chaque projet 360) ═══ */}
        {section === 'projets' && <RisquesProjetDefautEditor isAdmin={isAdmin} />}
      </main>

      {pendingConfirm && (
        <ConfirmDialog
          message={pendingConfirm.message}
          onConfirm={() => { pendingConfirm.action(); setPendingConfirm(null) }}
          onCancel={() => setPendingConfirm(null)}
        />
      )}
    </div>
  )
}
