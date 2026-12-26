'use client'

import SecteursMasquesEditor from '@/components/SecteursMasquesEditor'
import TierIdentityPanel from '@/components/TierIdentityPanel'
import RisquesProjetDefautEditor from '@/components/RisquesProjetDefautEditor'
import SectorSettings from '@/components/SectorSettings'
import PlanificationSettings from '@/components/PlanificationSettings'
import { resolveIsAdmin } from '@/lib/effective-admin'
import { ArrowRight, Calculator, Lock, Palette, TriangleAlert, X } from 'lucide-react'
import { useState, useEffect, type ReactNode } from 'react'
import { sanitizeTaxonomie, type TaxonomieNode } from '@/lib/taxonomie'
import TaxonomieEditor from '@/components/TaxonomieEditor'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Navbar from '@/components/Navbar'
import EnTetePage from '@/components/ui/EnTetePage'
import SectionRepliable from '@/components/ui/SectionRepliable'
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

// ─── Éléments d'affichage ─────────────────────────────────────────────────────

/** Interrupteur à enregistrement immédiat ; zone de contact de 44 px au toucher. */
function Interrupteur({ nom, actif, disabled, verrouId, onChange }: { nom: string; actif: boolean; disabled: boolean; verrouId?: string; onChange: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={actif} aria-label={nom} aria-describedby={verrouId} disabled={disabled} onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-[''] ${actif ? 'bg-ebios-600' : 'bg-gray-500 dark:bg-gray-400'} ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
      <span className={`inline-block h-4 w-4 transform rounded-full bg-[white] transition-transform motion-reduce:transition-none ${actif ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  )
}

/** Raison d'un verrou, en une phrase, toujours avec le cadenas. */
function Verrou({ id, className = '', children }: { id?: string; className?: string; children: ReactNode }) {
  return <p id={id} className={`flex items-start gap-1.5 text-sm font-medium text-gray-700 ${className}`}><Lock size={15} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="min-w-0">{children}</span></p>
}

// ─── Composant principal ──────────────────────────────────────────────────────

type ChampFonctionnalite = 'mcpActive' | 'qualificationActive' | 'qualificationObligatoire' | 'conformiteActive' | 'conseilsAteliersActive' | 'acceptationRisquesActive' | 'gelApresAcceptationActive' | 'interdireAutoApprobation' | 'validationAnalyseSystematique' | 'petiteStructure' | 'derogationsActive' | 'derogationDoubleRegard' | 'derogationSortCatalogue' | 'registreRisquesActive' | 'incidentsActive' | 'controlePermanentActive' | 'auditInterneActive' | 'kriActive' | 'reglementaireActive' | 'secondeLigneActive' | 'auditeurHorsDefinition' | 'profilsOperationnelsActive' | 'projets360Active' | 'homologationsActive' | 'recertificationActive' | 'registreIaActive' | 'campagnesRcsaActive' | 'appetenceActive' | 'rapportsGrcActive' | 'ropaSousTraitantActive' | 'strategieActive' | 'strategieCadreFige' | 'adminValideurRisquesActive' | 'soaLectureSeuleActive' | 'plansPrivesSecondeLigneActive' | 'memeValideurDeuxNiveauxActive' | 'ajustementsAccordPorteurActive'

/** Option de la rubrique « Fonctionnalités optionnelles ». */
interface OptionFonctionnalite {
  field: ChampFonctionnalite
  value: boolean
  title: string
  desc: string
  href: string
  /** Verrou : politique d'instance (`forced`) ou dépendance non satisfaite (`raison`). */
  disabled: boolean
  forced?: string
  raison?: string
  indent?: boolean
  /** Deux boutons radio aux libellés explicites plutôt qu'un interrupteur (arbitrage 1.0.6). */
  choix?: { non: string; oui: string }
}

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
  const [ajustementsAccordPorteurActive, setAjustementsAccordPorteurActive] = useState(false)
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
        setAjustementsAccordPorteurActive(data.ajustementsAccordPorteurActive === true)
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
    ajustementsAccordPorteurActive: setAjustementsAccordPorteurActive,
    memeValideurDeuxNiveauxActive: setMemeValideurDeuxNiveauxActive,
    mcpActive: setMcpActive,
  }
  // Intitulés des groupes d'activation : ceux de la barre de navigation (cf. lib/fonctionnalites-menus).
  const libelleMenu = (menu: MenuFonctionnalite): string => ({
    pilotage: t.nav.grpPilotage, analyses: t.nav.grpAnalyses, registre: t.nav.grpRegistre, controleAudit: t.nav.grpControleAudit,
    conformite: t.nav.grpConformite, reglementaire: t.nav.grpReglementaire, general: t.features.groupeGeneral,
  })[menu]
  async function saveFeature(field: ChampFonctionnalite, value: boolean) {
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

  // ── Fonctionnalités optionnelles : valeur, verrou et raison de chaque option ──
  const requiert = (...options: string[]) => t.features.verrouRequiert.replace('{option}', options.join(` ${t.features.verrouOu} `))
  const options: OptionFonctionnalite[] = [
    { field: 'strategieActive', value: strategieActive, title: t.features.strategieTitle, desc: t.features.strategieDesc, href: '/strategie', disabled: modulesPolicy.strategie === 'FORCE_ON' || modulesPolicy.strategie === 'FORCE_OFF', forced: modulesPolicy.strategie },
    // Option de la stratégie (réglage d'organisation, pas de politique d'instance) : visible si le module est actif.
    ...((modulesPolicy.strategie === 'FORCE_OFF' ? false : modulesPolicy.strategie === 'FORCE_ON' || strategieActive)
      ? [{ field: 'strategieCadreFige' as const, value: strategieCadreFige, title: t.features.strategieCadreFigeTitle, desc: t.features.strategieCadreFigeDesc, href: '/strategie', disabled: false, indent: true }]
      : []),
    { field: 'qualificationActive', value: qualificationActive, title: t.features.qualificationTitle, desc: t.features.qualificationDesc, href: 'https://club-ebios.org/site/', disabled: false },
    { field: 'qualificationObligatoire', value: qualificationObligatoire, title: t.features.qualificationObligTitle, desc: t.features.qualificationObligDesc, href: 'https://club-ebios.org/site/', disabled: !qualificationActive, indent: true, raison: t.features.qualificationObligRequires },
    { field: 'conformiteActive', value: conformiteActive, title: t.features.conformiteTitle, desc: t.features.conformiteDesc, href: 'https://club-ebios.org/site/', disabled: false },
    { field: 'conseilsAteliersActive', value: conseilsAteliersActive, title: t.features.conseilsTitle, desc: t.features.conseilsDesc, href: 'https://club-ebios.org/site/', disabled: false },
    { field: 'acceptationRisquesActive', value: acceptationRisquesActive, title: t.features.acceptationRisquesTitle, desc: t.features.acceptationRisquesDesc, href: 'https://club-ebios.org/site/', disabled: false },
    { field: 'gelApresAcceptationActive', value: gelApresAcceptationActive, title: t.features.gelApresAcceptationTitle, desc: t.features.gelApresAcceptationDesc, href: 'https://club-ebios.org/site/', disabled: !acceptationRisquesActive, indent: true, raison: requiert(t.features.acceptationRisquesTitle) },
    { field: 'interdireAutoApprobation', value: interdireAutoApprobation, title: t.features.interdireAutoApprobationTitle, desc: t.features.interdireAutoApprobationDesc, href: 'https://club-ebios.org/site/', disabled: false },
    { field: 'petiteStructure', value: petiteStructure, title: t.features.petiteStructureTitle, desc: t.features.petiteStructureDesc, href: '/configuration/entites', disabled: false },
    { field: 'registreRisquesActive', value: registreRisquesActive, title: t.features.registreRisquesTitle, desc: t.features.registreRisquesDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.registreRisques === 'FORCE_ON' || modulesPolicy.registreRisques === 'FORCE_OFF', forced: modulesPolicy.registreRisques },
    { field: 'adminValideurRisquesActive', value: adminValideurRisquesActive, title: t.features.adminValideurRisquesTitle, desc: t.features.adminValideurRisquesDesc, href: '/validations', disabled: modulesPolicy.adminValideurRisques === 'FORCE_ON' || modulesPolicy.adminValideurRisques === 'FORCE_OFF', forced: modulesPolicy.adminValideurRisques },
    { field: 'campagnesRcsaActive', value: campagnesRcsaActive, title: t.features.campagnesRcsaTitle, desc: t.features.campagnesRcsaDesc, href: '/campagnes', disabled: modulesPolicy.campagnesRcsa === 'FORCE_ON' || modulesPolicy.campagnesRcsa === 'FORCE_OFF' || !registreRisquesActive, indent: true, forced: modulesPolicy.campagnesRcsa, raison: requiert(t.features.registreRisquesTitle) },
    { field: 'incidentsActive', value: incidentsActive, title: t.features.incidentsTitle, desc: t.features.incidentsDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.incidents === 'FORCE_ON' || modulesPolicy.incidents === 'FORCE_OFF', forced: modulesPolicy.incidents },
    { field: 'controlePermanentActive', value: controlePermanentActive, title: t.features.controlePermanentTitle, desc: t.features.controlePermanentDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.controlePermanent === 'FORCE_ON' || modulesPolicy.controlePermanent === 'FORCE_OFF', forced: modulesPolicy.controlePermanent },
    { field: 'auditInterneActive', value: auditInterneActive, title: t.features.auditInterneTitle, desc: t.features.auditInterneDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.auditInterne === 'FORCE_ON' || modulesPolicy.auditInterne === 'FORCE_OFF', forced: modulesPolicy.auditInterne },
    { field: 'kriActive', value: kriActive, title: t.features.kriTitle, desc: t.features.kriDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.kri === 'FORCE_ON' || modulesPolicy.kri === 'FORCE_OFF', forced: modulesPolicy.kri },
    { field: 'reglementaireActive', value: reglementaireActive, title: t.features.reglementaireTitle, desc: t.features.reglementaireDesc, href: 'https://www.eiopa.europa.eu/digital-operational-resilience-act-dora_en', disabled: modulesPolicy.reglementaire === 'FORCE_ON' || modulesPolicy.reglementaire === 'FORCE_OFF', forced: modulesPolicy.reglementaire },
    { field: 'secondeLigneActive', value: secondeLigneActive, title: t.features.secondeLigneTitle, desc: t.features.secondeLigneDesc, href: 'https://www.acpr.banque-france.fr/', disabled: modulesPolicy.secondeLigne === 'FORCE_ON' || modulesPolicy.secondeLigne === 'FORCE_OFF', forced: modulesPolicy.secondeLigne },
    { field: 'auditeurHorsDefinition', value: auditeurHorsDefinition, title: t.features.auditeurHorsDefinitionTitle, desc: t.features.auditeurHorsDefinitionDesc, href: 'https://www.theiia.org/en/standards/', disabled: secondeLigneActive, indent: true, raison: t.features.verrouIncompatible.replace('{option}', t.features.secondeLigneTitle) },
    { field: 'profilsOperationnelsActive', value: profilsOperationnelsActive, title: t.features.profilsOperationnelsTitle, desc: t.features.profilsOperationnelsDesc, href: '/maturite', disabled: modulesPolicy.profilsOperationnels === 'FORCE_ON' || modulesPolicy.profilsOperationnels === 'FORCE_OFF', forced: modulesPolicy.profilsOperationnels },
    { field: 'appetenceActive', value: appetenceActive, title: t.features.appetenceTitle, desc: t.features.appetenceDesc, href: '/appetence', disabled: modulesPolicy.appetence === 'FORCE_ON' || modulesPolicy.appetence === 'FORCE_OFF' || !(registreRisquesActive || kriActive || profilsOperationnelsActive), forced: modulesPolicy.appetence, raison: requiert(t.features.registreRisquesTitle, t.features.kriTitle, t.features.profilsOperationnelsTitle) },
    { field: 'rapportsGrcActive', value: rapportsGrcActive, title: t.features.rapportsGrcTitle, desc: t.features.rapportsGrcDesc, href: '/rapports', disabled: modulesPolicy.rapportsGrc === 'FORCE_ON' || modulesPolicy.rapportsGrc === 'FORCE_OFF', forced: modulesPolicy.rapportsGrc },
    { field: 'ropaSousTraitantActive', value: ropaSousTraitantActive, title: t.features.ropaSousTraitantTitle, desc: t.features.ropaSousTraitantDesc, href: '/rgpd', disabled: modulesPolicy.ropaSousTraitant === 'FORCE_ON' || modulesPolicy.ropaSousTraitant === 'FORCE_OFF', forced: modulesPolicy.ropaSousTraitant },
    { field: 'projets360Active', value: projets360Active, title: t.features.projets360Title, desc: t.features.projets360Desc, href: '/projets', disabled: modulesPolicy.projets360 === 'FORCE_ON' || modulesPolicy.projets360 === 'FORCE_OFF', forced: modulesPolicy.projets360 },
    { field: 'homologationsActive', value: homologationsActive, title: t.features.homologationsTitle, desc: t.features.homologationsDesc, href: '/homologations', disabled: modulesPolicy.homologations === 'FORCE_ON' || modulesPolicy.homologations === 'FORCE_OFF', forced: modulesPolicy.homologations },
    { field: 'registreIaActive', value: registreIaActive, title: t.features.registreIaTitle, desc: t.features.registreIaDesc, href: '/registre-ia', disabled: modulesPolicy.registreIa === 'FORCE_ON' || modulesPolicy.registreIa === 'FORCE_OFF', forced: modulesPolicy.registreIa },
    { field: 'soaLectureSeuleActive', value: soaLectureSeuleActive, title: t.features.soaLectureSeuleTitle, desc: t.features.soaLectureSeuleDesc, href: '/conformite', disabled: modulesPolicy.soaLectureSeule === 'FORCE_ON' || modulesPolicy.soaLectureSeule === 'FORCE_OFF', forced: modulesPolicy.soaLectureSeule },
    { field: 'plansPrivesSecondeLigneActive', value: plansPrivesSecondeLigneActive, title: t.features.plansPrivesSecondeLigneTitle, desc: t.features.plansPrivesSecondeLigneDesc, href: '/actions', disabled: modulesPolicy.plansPrivesSecondeLigne === 'FORCE_ON' || modulesPolicy.plansPrivesSecondeLigne === 'FORCE_OFF', forced: modulesPolicy.plansPrivesSecondeLigne, choix: { non: t.features.plansPrivesSecondeLigneNon, oui: t.features.plansPrivesSecondeLigneOui } },
    { field: 'ajustementsAccordPorteurActive', value: ajustementsAccordPorteurActive, title: t.plansActions.accord.titre, desc: t.plansActions.accord.desc, href: '/actions', disabled: modulesPolicy.ajustementsAccordPorteur === 'FORCE_ON' || modulesPolicy.ajustementsAccordPorteur === 'FORCE_OFF', forced: modulesPolicy.ajustementsAccordPorteur, choix: { non: t.plansActions.accord.non, oui: t.plansActions.accord.oui } },
    { field: 'memeValideurDeuxNiveauxActive', value: memeValideurDeuxNiveauxActive, title: t.features.memeValideurDeuxNiveauxTitle, desc: t.features.memeValideurDeuxNiveauxDesc, href: '/validations', disabled: modulesPolicy.memeValideurDeuxNiveaux === 'FORCE_ON' || modulesPolicy.memeValideurDeuxNiveaux === 'FORCE_OFF', forced: modulesPolicy.memeValideurDeuxNiveaux },
    { field: 'mcpActive', value: mcpActive, title: t.features.mcpTitle, desc: t.features.mcpDesc, href: '/mcp-activite', disabled: false },
  ]
  const estForcee = (o: OptionFonctionnalite) => o.forced === 'FORCE_ON' || o.forced === 'FORCE_OFF'
  // Une dépendance non satisfaite rend l'option inactive ; une politique d'instance garde sa valeur imposée.
  const valeurEffective = (o: OptionFonctionnalite) => estForcee(o) ? o.value : o.value && !o.disabled
  const raisonVerrou = (o: OptionFonctionnalite) => !o.disabled ? undefined : o.forced === 'FORCE_ON' ? t.features.moduleForcedOn : o.forced === 'FORCE_OFF' ? t.features.moduleForcedOff : o.raison
  const resumeElements = (n: number) => t.features.resumeElements.replace('{n}', String(n))
  const politiqueQuatreYeux = modulesPolicy.quatreYeux
  const niveauQuatreYeux: NiveauQuatreYeux = politiqueQuatreYeux === 'FORCE_ON' ? 'ACTIF' : politiqueQuatreYeux === 'FORCE_OFF' ? 'DESACTIVE' : quatreYeuxNiveau
  const raisonQuatreYeux = politiqueQuatreYeux === 'FORCE_ON' ? t.features.moduleForcedOn : politiqueQuatreYeux === 'FORCE_OFF' ? t.features.moduleForcedOff : undefined
  const verrouQuatreYeux = savingFeatures || !!raisonQuatreYeux
  const nombre = 'mt-1 block w-28 rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-base text-gray-900 sm:text-sm'

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EnTetePage
          titre={t.config.pageTitle}
          sousTitre={t.config.pageSubtitle}
          actions={peutEditerEchelles && section === 'echelles' && (
            <>
              <button onClick={resetToDefault} className="btn-secondary text-sm">
                {t.config.resetBtnLabel}
              </button>
              <button onClick={save} disabled={saving} className="btn-primary text-sm">
                {saving ? t.config.savingLabel : saved ? t.config.savedLabel : t.config.saveShort}
              </button>
            </>
          )}
        />

        {/* Identité de l'application, politique de modules, clés d'API et webhooks
            ont été déplacés dans l'espace Administration (/admin/instance) — la
            configuration ne concerne plus que le métier (échelles, exemples…). */}
        {isAdmin && (
          <p className="mb-6 text-sm text-gray-600">
            {t.config.instanceMoved}{' '}
            <Link href="/admin/instance" className="font-medium text-ebios-700 underline underline-offset-2 hover:no-underline">{t.config.instanceMovedLink}</Link>
          </p>
        )}

        {/* Bannière lecture seule pour non-ADMIN */}
        {!isAdmin && (
          <div className="card mb-6 flex items-start gap-3 p-4">
            <Lock size={20} className="mt-0.5 shrink-0 text-gray-700" aria-hidden="true" />
            <div>
              <p className="font-medium text-gray-900">{t.config.readOnlyTitle}</p>
              {/* Sans organisation active (activeRole null), le motif n'est pas le rôle (audit UX C7). */}
              <p className="mt-0.5 text-sm text-gray-700">{activeRole === null ? t.config.noActiveOrgDesc : t.config.readOnlyDesc}</p>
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
              aria-current={section === key ? 'true' : undefined}
              className={`rounded-lg px-3 py-2 text-left text-base font-medium transition-colors pointer-coarse:min-h-11 sm:-mb-px sm:rounded-none sm:border-b-2 sm:px-4 ${
                section === key
                  ? 'bg-ebios-50 text-ebios-700 sm:border-ebios-600 sm:bg-transparent'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 sm:border-transparent sm:hover:bg-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ═══ Section 1 — Échelles et matrices ═══════════════════════════════ */}
        <div className={section === 'echelles' ? '' : 'hidden'}>

        {echellesErreur && <p role="alert" className="mb-4 text-sm text-red-700">{t.features.featureSaveError}</p>}
        {isAdmin && !echellesModifiables && (
          <div className="card mb-4 px-4 py-3">
            <Verrou><span id="echelle-commune">{t.config.echelleCommuneDesc}</span></Verrou>
          </div>
        )}

        {/* Choix du nombre de niveaux */}
        <div className="card mb-6 p-5">
          <h2 className="text-xl font-semibold text-gray-900">{t.config.levelsSectionTitle}</h2>
          <p className="mb-4 mt-1 text-sm text-gray-600">{t.config.levelsHint}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            {([4, 5] as const).map(n => (
              <button
                key={n}
                onClick={() => peutEditerEchelles && switchNiveaux(n)}
                disabled={!peutEditerEchelles}
                aria-pressed={config.nbNiveaux === n}
                className={`flex-1 rounded-xl border-2 px-4 py-3 text-left transition-colors ${config.nbNiveaux === n ? 'border-ebios-600 bg-ebios-50' : 'border-gray-200'} ${
                  peutEditerEchelles ? 'hover:border-ebios-300' : 'cursor-default'}`}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className={`text-lg font-bold ${config.nbNiveaux === n ? 'text-ebios-700' : 'text-gray-900'}`}>{n === 4 ? t.config.level4label : t.config.level5label}</span>
                  {config.nbNiveaux === n && <span className="text-sm font-medium text-ebios-700">{t.config.selected}</span>}
                </span>
                <span className="block text-sm text-gray-600">
                  {n === 4 ? t.config.level4desc : t.config.level5desc}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-3 flex items-start gap-1.5 text-sm text-gray-700"><TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{t.config.levelWarning}</p>
        </div>

        {/* Sous-sections */}
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1 sm:inline-flex sm:flex-wrap">
          {([
            ['gravite', t.config.tabGravityFull],
            ['vraisemblance', t.config.tabProbFull],
            ['matrice', t.config.tabMatrixFull],
            ['apercu', t.config.tabPreview],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? 'true' : undefined}
              className={`min-w-0 rounded-md px-3 py-1.5 text-sm pointer-coarse:min-h-11 ${
                activeTab === id ? 'bg-ebios-100 font-semibold text-ebios-800 ring-1 ring-inset ring-ebios-600 dark:ring-ebios-300' : 'text-gray-700 hover:text-gray-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* fieldset : désactive tous les champs quand l'échelle n'est pas modifiable (la raison est affichée au-dessus) */}
        <fieldset disabled={!peutEditerEchelles} className={`min-w-0 ${!peutEditerEchelles ? '[&_.input:disabled]:cursor-not-allowed [&_.input:disabled]:bg-gray-50 dark:[&_.input:disabled]:bg-gray-900' : ''}`}>

        {/* ── GRAVITÉ et VRAISEMBLANCE : une ligne par niveau ───────────────── */}
        {([
          { onglet: 'gravite', prefixe: 'G', id: 'grav', aide: t.config.gravityInfo, descLabel: t.config.descGravField, niveaux: config.echelleGravite, modifier: updateGravite },
          { onglet: 'vraisemblance', prefixe: 'V', id: 'vrai', aide: t.config.probInfo, descLabel: t.config.descField, niveaux: config.echelleVraisemblance, modifier: updateVraisemblance },
        ] as const).filter(e => e.onglet === activeTab).map(e => {
          // Titres de colonne visibles sur la première ligne en grand écran, sur chaque niveau ailleurs.
          const titreChamp = (i: number) => `label ${i > 0 ? 'lg:sr-only' : ''}`
          return (
            <div key={e.onglet}>
              <p className="mb-3 max-w-prose text-sm text-gray-600">{e.aide}</p>
              <div className="card divide-y divide-gray-200">
                {e.niveaux.map((n, i) => (
                  <div key={i} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 p-4 lg:grid-cols-[auto_minmax(0,15rem)_minmax(0,1fr)_auto] lg:items-end">
                    <div className="flex size-10 items-center justify-center rounded-lg text-lg font-bold"
                      style={{ backgroundColor: n.couleur, color: readableTextColor(n.couleur) }}>
                      {e.prefixe}{n.niveau}
                    </div>
                    <div>
                      <label htmlFor={`cfg-${e.id}-${i}-label`} className={titreChamp(i)}>{t.config.labelField}</label>
                      <input
                        id={`cfg-${e.id}-${i}-label`}
                        value={n.label}
                        onChange={ev => e.modifier(i, 'label', ev.target.value)}
                        className="input font-semibold"
                        placeholder={`${t.config.levelCol} ${n.niveau}`}
                      />
                    </div>
                    <div className="col-start-2 lg:col-start-auto">
                      <label htmlFor={`cfg-${e.id}-${i}-description`} className={titreChamp(i)}>{e.descLabel}</label>
                      <textarea
                        id={`cfg-${e.id}-${i}-description`}
                        value={n.description}
                        onChange={ev => e.modifier(i, 'description', ev.target.value)}
                        className="input block field-sizing-content min-h-11 resize-y"
                        rows={1}
                        placeholder={t.config.descField}
                      />
                    </div>
                    <div className="col-start-2 lg:col-start-auto">
                      <label htmlFor={`cfg-${e.id}-${i}-couleur`} className={titreChamp(i)}>{t.config.colorField}</label>
                      <div className="flex items-center gap-2">
                        <input
                          id={`cfg-${e.id}-${i}-couleur`}
                          type="color"
                          value={n.couleur}
                          onChange={ev => e.modifier(i, 'couleur', ev.target.value)}
                          className="h-11 w-11 cursor-pointer rounded-lg border border-gray-300 p-0.5 disabled:cursor-not-allowed"
                        />
                        <input
                          value={n.couleur}
                          onChange={ev => e.modifier(i, 'couleur', ev.target.value)}
                          aria-label={`${t.a11y.colorHex} — ${n.label ? trL(n.label) : `${t.config.levelCol} ${n.niveau}`}`}
                          className="input w-28 font-mono"
                          placeholder="#000000"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })}

        {/* ── SEUILS MATRICE ──────────────────────────────────────────────── */}
        {activeTab === 'matrice' && (
          <div className="space-y-4">
            {/* Sélecteur de mode d'évaluation (#2) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([
                ['QUANTITATIVE', Calculator, t.config.modeQuantitativeTitle, t.config.modeQuantitativeDesc],
                ['QUALITATIVE', Palette, t.config.modeQualitativeTitle, t.config.modeQualitativeDesc],
              ] as const).map(([mode, Icone, titre, desc]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => peutEditerEchelles && setMatriceMode(mode)}
                  disabled={!peutEditerEchelles}
                  aria-pressed={config.matriceMode === mode}
                  className={`rounded-xl border-2 px-4 py-3 text-left transition-colors ${config.matriceMode === mode ? 'border-ebios-600 bg-ebios-50' : 'border-gray-200'} ${
                    peutEditerEchelles ? 'hover:border-ebios-300' : 'cursor-not-allowed'}`}
                >
                  <span className="flex items-center gap-2 font-semibold text-gray-900"><Icone size={18} className="shrink-0" aria-hidden="true" />{titre}</span>
                  <span className="mt-1 block text-sm text-gray-600">{desc}</span>
                </button>
              ))}
            </div>

            <p className="max-w-prose text-sm text-gray-600">
              {config.matriceMode === 'QUALITATIVE'
                ? t.config.matrixQualitativeInfo
                : <>{t.config.matrixInfo} {t.config.maxScoreLabel} {config.nbNiveaux * config.nbNiveaux}.</>}
            </p>

            {/* Un seuil par ligne ; sur mobile, chaque champ garde son titre. */}
            <div className="card divide-y divide-gray-200">
              {config.seuilsMatrice.map((s, i) => {
                const titre = `mb-1 block text-sm font-medium text-gray-700 ${i > 0 ? 'sm:hidden' : ''}`
                return (
                  <div key={i} className="grid grid-cols-2 items-end gap-3 p-4 sm:grid-cols-[6rem_6rem_minmax(0,1fr)_minmax(0,14rem)_auto]">
                    <div>
                      <span aria-hidden="true" className={titre}>{t.config.scoreMinCol}</span>
                      <input
                        type="number" min={1} max={config.nbNiveaux * config.nbNiveaux}
                        value={s.scoreMin}
                        onChange={e => updateSeuil(i, 'scoreMin', parseInt(e.target.value))}
                        aria-label={`${t.config.scoreMinCol} (${i + 1})`}
                        className="input"
                      />
                    </div>
                    <div>
                      <span aria-hidden="true" className={titre}>{t.config.scoreMaxCol}</span>
                      <input
                        type="number" min={1} max={config.nbNiveaux * config.nbNiveaux}
                        value={s.scoreMax}
                        onChange={e => updateSeuil(i, 'scoreMax', parseInt(e.target.value))}
                        aria-label={`${t.config.scoreMaxCol} (${i + 1})`}
                        className="input"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <span aria-hidden="true" className={titre}>{t.config.labelCol}</span>
                      <input
                        value={s.label}
                        onChange={e => updateSeuil(i, 'label', e.target.value)}
                        aria-label={`${t.config.labelCol} (${i + 1})`}
                        className="input"
                        placeholder={t.config.thresholdPh}
                      />
                    </div>
                    <div className="min-w-0">
                      <span aria-hidden="true" className={titre}>{t.config.colorCol}</span>
                      <div className="flex min-w-0 items-center gap-2">
                        <input
                          type="color"
                          value={s.couleur}
                          onChange={e => updateSeuil(i, 'couleur', e.target.value)}
                          aria-label={`${t.config.colorCol} (${i + 1})`}
                          className="h-11 w-11 shrink-0 cursor-pointer rounded-lg border border-gray-300 p-0.5 disabled:cursor-not-allowed"
                        />
                        <span className="min-w-0 rounded-sm px-2 py-1 text-sm font-medium wrap-break-word"
                          style={{ backgroundColor: s.couleur, color: readableTextColor(s.couleur) }}>
                          {s.label || '?'}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => removeSeuil(i)}
                      aria-label={`${t.workshop.deleteBtn} (${i + 1})`}
                      title={t.workshop.deleteBtn}
                      className="inline-flex size-11 items-center justify-center justify-self-end rounded-lg text-gray-600 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={config.seuilsMatrice.length <= 2}
                    >
                      <X size={18} aria-hidden="true" />
                    </button>
                  </div>
                )
              })}
              <div className="p-4">
                <button onClick={addSeuil} disabled={!peutEditerEchelles} className="btn-secondary text-sm disabled:cursor-not-allowed disabled:opacity-50">
                  {t.config.addThreshold}
                </button>
              </div>
            </div>

            {/* Éditeur de grille qualitative — chaque case choisit son niveau */}
            {config.matriceMode === 'QUALITATIVE' && (
              <div className="card overflow-x-auto p-4">
                <h3 className="mb-3 text-base font-semibold text-gray-900">{t.config.qualitativeGridTitle}</h3>
                <table className="border-collapse text-sm">
                  <thead>
                    <tr>
                      <th className="p-2 text-left text-gray-600">{t.config.vraiGravLabel}</th>
                      {[...config.echelleGravite].sort((a, b) => a.niveau - b.niveau).map(g => (
                        <th key={g.niveau} scope="col" className="p-2 text-center font-medium text-gray-700">{trL(g.label)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...config.echelleVraisemblance].sort((a, b) => b.niveau - a.niveau).map(v => (
                      <tr key={v.niveau}>
                        <th scope="row" className="p-2 pr-3 text-right font-medium text-gray-700">{trL(v.label)}</th>
                        {[...config.echelleGravite].sort((a, b) => a.niveau - b.niveau).map(g => {
                          const couleur = getCellColor(g.niveau, v.niveau)
                          return (
                            <td key={g.niveau} className="p-1">
                              <select
                                value={getLabelForScore(g.niveau, v.niveau)}
                                onChange={e => setCellLevel(g.niveau, v.niveau, e.target.value)}
                                disabled={!peutEditerEchelles}
                                className="min-h-9 cursor-pointer rounded-md border-2 px-1.5 py-1 text-sm font-medium text-gray-900 disabled:cursor-not-allowed pointer-coarse:min-h-11"
                                style={{ borderColor: couleur, backgroundColor: `${couleur}22` }}
                                aria-label={`${trL(v.label)} / ${trL(g.label)}`}
                              >
                                {config.seuilsMatrice.map((s, si) => (
                                  <option key={si} value={s.label}>{trL(s.label)}</option>
                                ))}
                              </select>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-sm text-gray-600">{t.config.qualitativeGridHint}</p>
              </div>
            )}

            {/* Validation — uniquement en mode quantitatif (les seuils de score s'appliquent) */}
            {config.matriceMode === 'QUANTITATIVE' && (
              <p className="text-sm text-gray-700">
                <strong>{t.config.maxScoreLabel}</strong> {config.nbNiveaux} × {config.nbNiveaux} = <strong>{config.nbNiveaux * config.nbNiveaux}</strong>
                <br />
                <strong>{t.config.coveredLabel}</strong> {config.seuilsMatrice[0]?.scoreMin || '?'} → {config.seuilsMatrice[config.seuilsMatrice.length - 1]?.scoreMax || '?'}
              </p>
            )}

          </div>
        )}

        {/* ── APERÇU MATRICE ──────────────────────────────────────────────── */}
        {activeTab === 'apercu' && (
          <div className="space-y-4">
            <p className="max-w-prose text-sm text-gray-600">{t.config.previewDesc}</p>

            <div className="card grid gap-6 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
              <div className="min-w-0">
                <h3 className="mb-4 text-base font-semibold text-gray-900">{t.config.matrixSizeLabel} {config.nbNiveaux}×{config.nbNiveaux}</h3>
                {/* Largeur partagée entre les colonnes : la matrice tient dans la carte, à 4 comme à 5 niveaux.
                    Sur mobile, les axes portent les codes (G4, V1) ; leurs noms sont dans les rappels au-dessous. */}
                <table className="w-full table-fixed border-separate border-spacing-1">
                  <thead>
                    <tr>
                      <td className="w-9 sm:w-28" />
                      {config.echelleVraisemblance.map(v => (
                        <th key={v.niveau} scope="col" className="pb-1 align-bottom">
                          <span className="block text-sm font-semibold text-gray-700">V{v.niveau}</span>
                          <span className="sr-only text-xs font-medium wrap-break-word sm:not-sr-only sm:block sm:rounded-sm sm:px-1 sm:py-0.5"
                            style={{ backgroundColor: v.couleur, color: readableTextColor(v.couleur) }}>{trL(v.label)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...config.echelleGravite].reverse().map(g => (
                      <tr key={g.niveau}>
                        <th scope="row" className="pr-1 text-right align-middle">
                          <span className="block text-sm font-semibold text-gray-700">G{g.niveau}</span>
                          <span className="sr-only text-xs font-medium wrap-break-word sm:not-sr-only sm:block sm:rounded-sm sm:px-1 sm:py-0.5"
                            style={{ backgroundColor: g.couleur, color: readableTextColor(g.couleur) }}>{trL(g.label)}</span>
                        </th>
                        {config.echelleVraisemblance.map(v => {
                          const color = getCellColor(g.niveau, v.niveau)
                          return (
                            <td key={v.niveau} className="h-16 rounded-lg border-2 px-0.5 py-1 text-center align-middle" style={{ backgroundColor: `${color}22`, borderColor: color }}>
                              <span className="block text-lg font-bold text-gray-900">{g.niveau * v.niveau}</span>
                              <span className="inline-block max-w-full rounded-sm px-1 py-0.5 text-xs font-medium wrap-break-word sm:px-1.5"
                                style={{ backgroundColor: color, color: readableTextColor(color) }}>{trL(getLabelForScore(g.niveau, v.niveau))}</span>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Légende */}
              <div>
                <h3 className="mb-3 text-base font-semibold text-gray-900">{t.config.legendTitle}</h3>
                <ul className="space-y-2">
                  {config.seuilsMatrice.map((s, i) => (
                    <li key={i} className="flex items-center gap-3">
                      <span className="inline-flex h-9 min-w-16 shrink-0 items-center justify-center rounded-lg px-2 font-bold whitespace-nowrap"
                        style={{ backgroundColor: s.couleur, color: readableTextColor(s.couleur) }}>{s.scoreMin}–{s.scoreMax}</span>
                      <span className="min-w-0">
                        <span className="block font-semibold text-gray-900 wrap-break-word">{trL(s.label)}</span>
                        <span className="block text-sm text-gray-600">{t.config.scoreRangeLabel} {s.scoreMin} → {s.scoreMax}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Rappels des deux échelles, descriptions entières */}
            <div className="grid gap-4 lg:grid-cols-2">
              {([['G', t.config.gravityCardTitle, config.echelleGravite], ['V', t.config.probCardTitle, config.echelleVraisemblance]] as const).map(([prefixe, titre, niveaux]) => (
                <div key={prefixe} className="card p-4">
                  <h3 className="mb-3 text-base font-semibold text-gray-900">{titre}</h3>
                  <ul className="space-y-3">
                    {niveaux.map(n => (
                      <li key={n.niveau} className="flex items-start gap-3">
                        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg font-bold" style={{ backgroundColor: n.couleur, color: readableTextColor(n.couleur) }}>{prefixe}{n.niveau}</span>
                        <span className="min-w-0">
                          <span className="block font-semibold text-gray-900">{trL(n.label)}</span>
                          <span className="block text-sm text-gray-600">{n.description}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        </fieldset>

        {/* Délais d'échéance par défaut d'une action selon sa priorité — ADMIN (hors du fieldset : réglage de l'organisation, modifiable même quand l'échelle est commune) */}
        {isAdmin && activeTab === 'matrice' && (
          <div className="card mt-6 p-4">
            <h3 className="mb-1 text-base font-semibold text-gray-900">{t.actionDelais.title}</h3>
            <p className="mb-4 text-sm text-gray-600">{t.actionDelais.subtitle}</p>
            <div className="flex flex-wrap gap-4">
              {(['CRITIQUE', 'MAJEUR', 'MODERE'] as const).map(k => (
                <label key={k} className="text-sm text-gray-700">
                  {(t.riskActions.priorites as Record<string, string>)[k]}
                  <span className="mt-1 flex items-center gap-1.5">
                    <input type="number" min={1} max={600} defaultValue={actionDelais[k]}
                      onBlur={e => saveActionDelai(k, Math.max(1, Math.min(600, Number(e.target.value) || actionDelais[k])))}
                      className="input w-24" />
                    <span className="text-sm text-gray-600">{t.actionDelais.monthsUnit}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        </div>{/* ═══ fin Section 1 — Échelles et matrices ═══ */}

        {/* ═══ Section 2 — Référentiels et options ════════════════════════════
            Sections repliées au contenu monté : le titre et son résumé suffisent à trouver un réglage. */}
        <div className={section === 'options' ? '' : 'hidden'}>

        {/* ── Entités & rôles (ADMIN uniquement) ───────────────────────────── */}
        {isAdmin && (
          <section className="card mb-3 flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-gray-900">{t.entites.navTitle}</h2>
              <p className="text-sm text-gray-600">{t.entites.navDesc}</p>
            </div>
            <Link href="/configuration/entites" className="btn-secondary inline-flex items-center gap-1.5 text-sm">{t.entites.title}<ArrowRight size={16} aria-hidden="true" /></Link>
          </section>
        )}

        {section === 'options' && <SectorSettings ouvertParDefaut={false} />}

        {/* ── Fonctionnalités optionnelles (ADMIN uniquement) ──────────────── */}
        {isAdmin && (
          <section className="mt-8">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold text-gray-900">{t.features.sectionTitle}</h2>
                <p className="mt-1 text-sm text-gray-600">{t.features.sectionDesc}</p>
              </div>
              <Link href="/configuration/personnalisation" className="inline-flex items-center gap-1.5 text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11">{t.personnalisation.configLink}<ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
            {featureErreur && <p role="alert" className="mb-4 text-sm text-red-700">{featureErreur}</p>}
            <div className="space-y-3">
              {grouperParMenu(options, o => menuDuChamp(o.field)).map(g => {
                const interrupteurs = g.items.filter(o => !o.choix)
                return (
                <SectionRepliable key={g.menu} niveau={3} titre={libelleMenu(g.menu)} resume={
                  <div className="flex flex-col gap-x-6 gap-y-0.5 max-lg:sm:pb-2.5 max-lg:sm:pl-10 lg:w-[40rem] lg:max-w-full lg:flex-row lg:justify-between lg:text-left lg:py-2.5">
                    <span className="min-w-0">{g.items.map(o => o.title).join(' · ')}</span>
                    <span className="shrink-0 font-medium text-gray-900">{t.features.resumeActives.replace('{n}', String(interrupteurs.filter(valeurEffective).length)).replace('{total}', String(interrupteurs.length))}</span>
                  </div>
                }>
                  <ul className="-my-4 divide-y divide-gray-200">
                    {g.items.map(o => {
                      const actif = valeurEffective(o)
                      const raison = raisonVerrou(o)
                      const verrouId = raison ? `verrou-${o.field}` : undefined
                      return (
                        <li key={o.field} className={`flex gap-4 py-4 ${o.choix ? 'flex-col md:flex-row md:justify-between' : 'items-start justify-between'} ${o.indent ? 'ml-4 border-l-2 border-l-gray-200 pl-4 sm:ml-6' : ''}`}>
                          <div className="min-w-0 max-w-prose">
                            <p className="font-medium text-gray-900">{o.title}</p>
                            <p className="mt-0.5 text-sm text-gray-600">{o.desc}</p>
                            {raison && <Verrou id={verrouId} className="mt-1">{raison}</Verrou>}
                            <a href={o.href} target="_blank" rel="noopener noreferrer" aria-label={`${t.features.learnMore} — ${o.title}`} className="mt-1 inline-block text-sm text-ebios-700 hover:underline">
                              {t.features.learnMore}
                            </a>
                          </div>
                          {o.choix ? (
                            <div role="radiogroup" aria-label={o.title} aria-describedby={verrouId} className="flex shrink-0 flex-col gap-2 md:max-w-md">
                              {([[false, o.choix.non], [true, o.choix.oui]] as const).map(([v, label]) => (
                                <label key={String(v)} className={`flex items-start gap-2 text-sm text-gray-700 pointer-coarse:min-h-11 ${(savingFeatures || o.disabled) ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}>
                                  <input type="radio" name={o.field} className="mt-0.5" checked={actif === v} disabled={savingFeatures || o.disabled}
                                    onChange={() => { if (o.value !== v) void saveFeature(o.field, v) }} />
                                  <span>{label}</span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <Interrupteur nom={o.title} actif={actif} disabled={savingFeatures || o.disabled} verrouId={verrouId} onChange={() => saveFeature(o.field, !o.value)} />
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </SectionRepliable>
                )
              })}
            </div>
          </section>
        )}

        {/* ── Réglages détaillés (ADMIN uniquement) ────────────────────────── */}
        {isAdmin && (
        <section className="mt-8">
          <h2 className="text-xl font-semibold text-gray-900">{t.features.reglagesTitre}</h2>
          <p className="mb-4 mt-1 text-sm text-gray-600">{t.features.reglagesAide}</p>
          <div className="space-y-3">

          {/* ── Contrôle quatre yeux (D10/D11) ── */}
          <SectionRepliable niveau={3} titre={t.features.quatreYeuxTitle}
            resume={raisonQuatreYeux ? <Verrou>{raisonQuatreYeux}</Verrou> : t.features.quatreYeuxNiveaux[niveauQuatreYeux]}>
            <p className="mb-4 max-w-prose text-sm text-gray-600">{t.features.quatreYeuxDesc}</p>
            <div className="space-y-4">
              <div role="radiogroup" aria-label={t.features.quatreYeuxTitle} className="flex flex-col gap-2">
                {NIVEAUX_QUATRE_YEUX.map(n => (
                  <label key={n} className="flex items-center gap-2 text-sm text-gray-700">
                    <input type="radio" name="quatreYeuxNiveau" checked={niveauQuatreYeux === n} disabled={verrouQuatreYeux}
                      onChange={() => saveQuatreYeux({ quatreYeuxNiveau: n })} />
                    {t.features.quatreYeuxNiveaux[n]}
                  </label>
                ))}
              </div>
              {niveauQuatreYeux === 'LIMITE' && (
                <fieldset className="ml-6 min-w-0">
                  <legend className="mb-1 block text-sm font-medium text-gray-700">{t.features.quatreYeuxActionsLabel}</legend>
                  <div className="flex flex-col gap-2">
                    {ACTIONS_QUATRE_YEUX.map(a => (
                      <label key={a} className="flex items-center gap-2 text-sm text-gray-700">
                        <input type="checkbox" checked={quatreYeuxActions.includes(a)} disabled={verrouQuatreYeux}
                          onChange={e => saveQuatreYeux({ quatreYeuxActions: e.target.checked ? [...quatreYeuxActions, a] : quatreYeuxActions.filter(x => x !== a) })} />
                        {t.features.quatreYeuxActions[a]}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <label className="flex items-start gap-2 text-sm text-gray-700">
                <input type="checkbox" className="mt-1" checked={validationAnalyseSystematique} disabled={savingFeatures}
                  onChange={e => saveFeature('validationAnalyseSystematique', e.target.checked)} />
                <span className="max-w-prose">
                  {t.features.validationAnalyseSystematiqueTitle}
                  <span className="block text-gray-600">{t.features.validationAnalyseSystematiqueDesc}</span>
                </span>
              </label>
            </div>
          </SectionRepliable>

          {/* ── Options de la donnée golden (D14a–D14f) ── */}
          {optionsGolden && <OptionsGoldenEditor initial={optionsGolden} ouvertParDefaut={false} />}

          {/* ── Planification de l'audit et du contrôle (avec l'un des deux modules) ── */}
          {(auditInterneActive || controlePermanentActive) && (
            <SectionRepliable niveau={3} titre={t.planification.titre}>
              <p className="mb-4 max-w-prose text-sm text-gray-600">{t.planification.description}</p>
              <PlanificationSettings />
            </SectionRepliable>
          )}

          {/* ── Dérogations : activation (dans l'en-tête) + paramétrage réunis ── */}
          <SectionRepliable niveau={3} titre={t.features.derogationsTitle} resume={
            <Interrupteur nom={t.features.derogationsTitle} actif={derogationsActive} disabled={savingFeatures} onChange={() => saveFeature('derogationsActive', !derogationsActive)} />
          }>
            <p className="max-w-prose text-sm text-gray-600">{t.features.derogationsDesc}</p>
            {/* Paramétrage fin — visible seulement quand les dérogations sont activées */}
            {derogationsActive && (
              <div className="mt-4 space-y-4">
                {/* Niveau de workflow */}
                <div role="radiogroup" aria-labelledby="derogation-circuit">
                  <span id="derogation-circuit" className="mb-1 block text-sm font-medium text-gray-700">{t.features.derogationWorkflowLabel}</span>
                  <div className="flex flex-col gap-2">
                    {([
                      { v: 'AUTONOME', label: t.features.derogationWfAutonome },
                      { v: 'RSSI', label: t.features.derogationWfRssi },
                      { v: 'RSSI_METIER', label: t.features.derogationWfRssiMetier },
                    ]).map(o => (
                      <label key={o.v} className="flex items-center gap-2 text-sm text-gray-700">
                        <input type="radio" name="derogWf" checked={derogationWorkflow === o.v} disabled={savingFeatures}
                          onChange={() => saveDerogationWorkflow(o.v)} />
                        {o.label}
                      </label>
                    ))}
                  </div>
                </div>
                {/* Double regard (seulement si un RSSI intervient) */}
                {derogationWorkflow !== 'AUTONOME' && (
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input type="checkbox" checked={derogationDoubleRegard} disabled={savingFeatures}
                      onChange={e => saveFeature('derogationDoubleRegard', e.target.checked)} />
                    {t.features.derogationDoubleRegardLabel}
                  </label>
                )}
                {/* Un contrôle dérogé sort-il du catalogue de vulnérabilités ? */}
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={derogationSortCatalogue} disabled={savingFeatures}
                    onChange={e => saveFeature('derogationSortCatalogue', e.target.checked)} />
                  {t.features.derogationSortCatalogueLabel}
                </label>
                {/* Durée / alerte */}
                <div className="flex flex-wrap gap-6">
                  <label className="text-sm font-medium text-gray-700">
                    {t.features.derogationDureeLabel}
                    <input type="number" min={1} max={3650} value={derogationDuree}
                      onChange={e => setDerogationDuree(Number(e.target.value))}
                      onBlur={e => saveDerogationInt('derogationDureeDefautJours', Math.max(1, Math.min(3650, Number(e.target.value) || 180)))}
                      disabled={savingFeatures}
                      className={nombre} />
                  </label>
                  <label className="text-sm font-medium text-gray-700">
                    {t.features.derogationAlerteLabel}
                    <input type="number" min={1} max={365} value={derogationAlerte}
                      onChange={e => setDerogationAlerte(Number(e.target.value))}
                      onBlur={e => saveDerogationInt('derogationAlerteJours', Math.max(1, Math.min(365, Number(e.target.value) || 30)))}
                      disabled={savingFeatures}
                      className={nombre} />
                  </label>
                  <label className="text-sm font-medium text-gray-700">
                    {t.features.derogationDureeMaxLabel}
                    <input type="number" min={1} max={3650} value={derogationDureeMax}
                      onChange={e => setDerogationDureeMax(Number(e.target.value))}
                      onBlur={e => saveDerogationInt('derogationDureeMaxJours', Math.max(1, Math.min(3650, Number(e.target.value) || 365)))}
                      disabled={savingFeatures}
                      className={nombre} />
                  </label>
                </div>
              </div>
            )}
          </SectionRepliable>

          {/* ── Archivage des missions de contrôle/audit ── */}
          <SectionRepliable niveau={3} titre={t.features.archivageTitle}>
            <p className="mb-4 max-w-prose text-sm text-gray-600">{t.features.archivageDesc}</p>
            <label className="text-sm font-medium text-gray-700">
              {t.features.archivageAnneesLabel}
              <input type="number" min={1} max={30} value={archivageAnnees}
                onChange={e => setArchivageAnnees(Number(e.target.value))}
                onBlur={e => saveArchivageAnnees(Math.max(1, Math.min(30, Number(e.target.value) || 5)))}
                disabled={savingFeatures}
                className={nombre} />
            </label>
          </SectionRepliable>

          {/* ── Secteurs d'activité proposés à la saisie (les autres sont masqués) ── */}
          {secteursMasques !== null && (
            <SectionRepliable niveau={3} titre={t.secteursMasques.title}>
              <SecteursMasquesEditor initial={secteursMasques} />
            </SectionRepliable>
          )}

          {/* ── Patterns d'architecture de SI : plafond de sélection par analyse ── */}
          <SectionRepliable niveau={3} titre={t.patternsArchi.title}>
            <p className="mb-4 max-w-prose text-sm text-gray-600">{t.patternsArchi.maxHelp}</p>
            <label className="text-sm font-medium text-gray-700">
              {t.patternsArchi.maxLabel}
              <input type="number" min={1} max={PATTERNS_MAX_MAX} value={patternsMax}
                onChange={e => setPatternsMax(Number(e.target.value))}
                onBlur={e => savePatternsMax(Math.max(1, Math.min(24, Math.floor(Number(e.target.value)) || 12)))}
                disabled={savingFeatures}
                className={nombre} />
            </label>
            <fieldset className="mt-5 min-w-0">
              <legend className="text-sm font-medium text-gray-700">{t.patternsArchi.hiddenLabel}</legend>
              <p className="mt-1 text-sm text-gray-600">{t.patternsArchi.hiddenHelp}</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {ARCHI_PATTERNS.map(pattern => <label key={pattern.code} className="flex min-w-0 items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={hiddenPatterns.includes(pattern.code)} disabled={savingFeatures}
                    onChange={() => { const next = hiddenPatterns.includes(pattern.code) ? hiddenPatterns.filter(code => code !== pattern.code) : [...hiddenPatterns, pattern.code]; void saveHiddenPatterns(next) }} />
                  <span className="min-w-0 break-words">{patternLabel(pattern.code, locale)}</span>
                </label>)}
              </div>
            </fieldset>
          </SectionRepliable>

          {/* ── Socle GRC : taxonomie de risques (si le registre est activé) ── */}
          {registreRisquesActive && taxonomieRisques !== null && (
            <SectionRepliable niveau={3} titre={t.taxonomie.sectionTitle}>
              <p className="mb-4 max-w-prose text-sm text-gray-600">{t.taxonomie.sectionDesc}</p>
              <TaxonomieEditor initial={taxonomieRisques} />
            </SectionRepliable>
          )}

          {/* ── Options de conformité (Palier 2 — si conformité active) ── */}
          {conformiteActive && (
            <SectionRepliable niveau={3} id="conformite-config" titre={t.confOptions.sectionTitle}
              resume={conformiteNiveau === 'ORGANISATION' ? t.confOptions.niveauOrganisation : t.confOptions.niveauAnalyse}>
              <p className="mb-4 max-w-prose text-sm text-gray-600">{t.confOptions.sectionDesc}</p>
              <div className="space-y-5">
                {/* Niveau de portage */}
                <div>
                  <label htmlFor="cfg-conformite-niveau" className="mb-1 block text-sm font-medium text-gray-900">{t.confOptions.niveauLabel}</label>
                  <p className="mb-2 max-w-prose text-sm text-gray-600">{t.confOptions.niveauDesc}</p>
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
                <div>
                  <label htmlFor="cfg-conformite-snapshot" className="mb-1 block text-sm font-medium text-gray-900">{t.confOptions.snapshotLabel}</label>
                  <p className="mb-2 max-w-prose text-sm text-gray-600">{t.confOptions.snapshotDesc}</p>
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
                </div>
                {/* Périodicité — seulement en mode AUTO */}
                {conformiteSnapshotMode === 'AUTO' && (
                  <div>
                    <label htmlFor="cfg-conformite-periode" className="mb-1 block text-sm font-medium text-gray-900">{t.confOptions.periodeLabel}</label>
                    <p className="mb-2 max-w-prose text-sm text-gray-600">{t.confOptions.periodeDesc}</p>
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
            </SectionRepliable>
          )}

          {/* ── Personnalisation du questionnaire de qualification (si actif) ── */}
          {qualificationActive && (
            <SectionRepliable niveau={3} titre={t.qualifEditor.sectionTitle}>
              <p className="mb-4 max-w-prose text-sm text-gray-600">{t.qualifEditor.sectionDesc}</p>
              <QualificationQuestionnaireEditor
                initial={qualifQuestionnaire}
                builtins={QUALIFICATION_QUESTIONS.map(q => ({ id: q.id, label: (t.qualification.questions as Record<string, string>)[q.id] ?? q.id }))}
              />
            </SectionRepliable>
          )}

          {/* ── Services responsables des mesures ─────────────── */}
          <SectionRepliable niveau={3} titre={t.config.entitesTitle} resume={resumeElements(entites.length)}>
            <p className="mb-4 max-w-prose text-sm text-gray-600">{t.config.entitesSubtitle}</p>

            {/* Liste des services existants */}
            {entites.length === 0 ? (
              <p className="mb-4 text-sm text-gray-600">{t.config.entitesEmpty}</p>
            ) : (
              <ul className="mb-4 flex flex-wrap gap-2">
                {entites.map((e, idx) => (
                  <li key={idx} className="inline-flex max-w-full items-center gap-1 rounded-full bg-ebios-50 pl-3 text-sm font-medium text-ebios-800">
                    <span className="min-w-0 py-1 wrap-break-word">{e}</span>
                    <button
                      type="button"
                      onClick={() => removeEntite(idx)}
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full hover:text-red-700 pointer-coarse:size-11"
                      aria-label={`${t.delete} ${e}`}
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Champ ajout */}
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newEntite}
                onChange={e => setNewEntite(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addEntite() } }}
                placeholder={t.config.entitesPh}
                aria-label={t.config.entitesPh}
                className="input min-w-40 flex-1"
              />
              <button type="button" onClick={addEntite} disabled={!newEntite.trim()} className="btn-secondary text-sm disabled:opacity-50">
                {t.config.entitesAdd}
              </button>
            </div>

            <div className="mt-4 flex items-center gap-3">
              <button type="button" onClick={saveEntites} disabled={savingEntites} className="btn-primary text-sm">
                {savingEntites ? t.config.entitesSaving : t.config.entitesSave}
              </button>
              {savedEntites && <span role="status" className="text-sm font-medium text-green-700">{t.config.entitesSaved}</span>}
            </div>
          </SectionRepliable>

          {/* ── Types d'impacts configurables (#8) ───────────────────── */}
          <SectionRepliable niveau={3} titre={t.config.impactsTitle} resume={resumeElements(typesImpacts.length)}>
            <p className="mb-4 max-w-prose text-sm text-gray-600">{t.config.impactsSubtitle}</p>

            <div className="mb-4 space-y-2">
              {typesImpacts.map((it, idx) => (
                <div key={it.id} className="flex items-center gap-2">
                  <input
                    value={it.icon}
                    onChange={e => updateImpact(idx, 'icon', e.target.value)}
                    className="input w-14 shrink-0 text-center text-lg"
                    maxLength={4}
                    aria-label={t.a11y.icon}
                  />
                  <input
                    value={it.label}
                    onChange={e => updateImpact(idx, 'label', e.target.value)}
                    placeholder={t.config.impactsLabelPh}
                    aria-label={`${it.icon} ${t.config.impactsLabelPh}`.trim()}
                    className="input min-w-0 flex-1"
                  />
                  <button type="button" onClick={() => removeImpact(idx)} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-red-50 hover:text-red-700 pointer-coarse:size-11" aria-label={`${t.delete} ${it.label}`.trim()}><X size={16} aria-hidden="true" /></button>
                </div>
              ))}
            </div>
            <button type="button" onClick={addImpact} className="btn-secondary text-sm">{t.config.impactsAdd}</button>

            <div className="mt-4 flex items-center gap-3">
              <button type="button" onClick={saveImpacts} disabled={savingImpacts} className="btn-primary text-sm">
                {savingImpacts ? t.config.entitesSaving : t.config.sectionSave}
              </button>
              {savedImpacts && <span role="status" className="text-sm font-medium text-green-700">{t.config.sectionSaved}</span>}
            </div>
          </SectionRepliable>

          {/* ── Référentiels par défaut configurables (#8) ───────────── */}
          <SectionRepliable niveau={3} titre={t.config.refsTitle}
            resume={t.features.resumeActives.replace('{n}', String(referentiels.filter(r => r.actif).length)).replace('{total}', String(referentiels.length))}>
            <p className="mb-4 max-w-prose text-sm text-gray-600">{t.config.refsSubtitle}</p>

            <ul className="mb-4 divide-y divide-gray-200 border-y border-gray-200">
              {referentiels.map((r, idx) => (
                <li key={idx} className="flex items-center gap-3 py-2">
                  <button
                    type="button"
                    onClick={() => toggleRef(idx)}
                    className={`relative h-6 w-10 shrink-0 rounded-full transition-colors pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-[''] ${r.actif ? 'bg-ebios-600' : 'bg-gray-500 dark:bg-gray-400'}`}
                    aria-label={`${r.actif ? t.config.refsDisable : t.config.refsEnable} ${r.nom}`}
                  >
                    <span className={`absolute left-1 top-1 h-4 w-4 rounded-full bg-[white] shadow-sm transition-transform motion-reduce:transition-none ${r.actif ? 'translate-x-4' : 'translate-x-0'}`} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className={`text-sm font-medium ${r.actif ? 'text-gray-900' : 'text-gray-600'}`}>{r.nom}</div>
                    {r.description && <div className="text-sm text-gray-600">{r.description}</div>}
                  </div>
                  <button type="button" onClick={() => removeRef(idx)} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-red-50 hover:text-red-700 pointer-coarse:size-11" aria-label={`${t.delete} ${r.nom}`}><X size={16} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap gap-2">
              <input
                value={newRef}
                onChange={e => setNewRef(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addRef() } }}
                placeholder={t.config.refsPh}
                aria-label={t.config.refsPh}
                className="input min-w-40 flex-1"
              />
              <button type="button" onClick={addRef} disabled={!newRef.trim()} className="btn-secondary text-sm disabled:opacity-50">{t.config.entitesAdd}</button>
            </div>

            <div className="mt-4 flex items-center gap-3">
              <button type="button" onClick={saveReferentiels} disabled={savingRef} className="btn-primary text-sm">
                {savingRef ? t.config.entitesSaving : t.config.sectionSave}
              </button>
              {savedRef && <span role="status" className="text-sm font-medium text-green-700">{t.config.sectionSaved}</span>}
            </div>
          </SectionRepliable>

          {/* ── Options de traitement du risque configurables ───────── */}
          <SectionRepliable niveau={3} titre={t.config.strategiesTitle} resume={resumeElements(strategies.length)}>
            <p className="mb-4 max-w-prose text-sm text-gray-600">{t.config.strategiesSubtitle}</p>
            <div className="mb-4 divide-y divide-gray-200 border-y border-gray-200">
              {strategies.map((s, idx) => (
                <div key={s.value} className="grid gap-2 py-4 md:grid-cols-[9rem_minmax(0,1fr)]">
                  <div><span className={`inline-block rounded-full px-2 py-0.5 text-sm font-medium ${s.color}`}>{trStrat(s.value)}</span></div>
                  <div className="space-y-2">
                    <input
                      value={s.label}
                      onChange={e => updateStrat(idx, 'label', e.target.value)}
                      className="input font-medium"
                      placeholder={t.config.strategiesLabelPh}
                      aria-label={`${trStrat(s.value)} — ${t.config.strategiesLabelPh}`}
                    />
                    <input
                      value={s.description}
                      onChange={e => updateStrat(idx, 'description', e.target.value)}
                      className="input"
                      placeholder={t.config.strategiesDescPh}
                      aria-label={`${trStrat(s.value)} — ${t.config.strategiesDescPh}`}
                    />
                    <input
                      value={s.conseil}
                      onChange={e => updateStrat(idx, 'conseil', e.target.value)}
                      className="input"
                      placeholder={t.config.strategiesAdvicePh}
                      aria-label={`${trStrat(s.value)} — ${t.config.strategiesAdvicePh}`}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={saveStrategies} disabled={savingStrat} className="btn-primary text-sm">
                {savingStrat ? t.config.strategiesSaving : t.config.strategiesSave}
              </button>
              {savedStrat && <span role="status" className="text-sm font-medium text-green-700">{t.config.strategiesSaved}</span>}
            </div>
          </SectionRepliable>

          </div>
        </section>
        )}

        </div>{/* ═══ fin Section 2 — Référentiels et options ═══ */}

        {/* ═══ Section 3 — Exemples des ateliers ══════════════════════════════ */}
        <div className={section === 'exemples' ? '' : 'hidden'}>
          <div className="mb-2">
            <h2 className="text-xl font-semibold text-gray-900 mb-1">{t.config.examplesTitle}</h2>
            <p className="text-sm text-gray-600">{t.config.examplesIntro}</p>
          </div>

          {selectedEx === null ? (
            /* ── Damier des catégories (groupées par atelier) ── */
            <>
              {[1, 2, 3, 4, 5].map(atelier => {
                const cats = EXEMPLES_CATEGORIES.filter(c => c.atelier === atelier)
                if (!cats.length) return null
                return (
                  <div key={atelier} className="mt-5">
                    <h3 className="text-base font-semibold text-gray-900 mb-2">
                      {t.config.exEditor.atelier} {atelier}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {cats.map(def => {
                        const rows = exRows[def.key] ?? []
                        const catLabel = (t.config.exEditor.cats as Record<string, string>)[def.key] ?? def.labelDefault
                        return (
                          <button key={def.key} type="button"
                            onClick={() => { setSelectedEx(def.key); setSavedEx(null) }}
                            className="card p-4 text-left transition-colors hover:border-ebios-300 dark:hover:border-ebios-600">
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <h4 className="font-semibold text-gray-800 dark:text-gray-100">{catLabel}</h4>
                              <ArrowRight size={18} className="shrink-0 text-ebios-700" aria-hidden="true" />
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm text-gray-600">{rows.length} {t.config.exEditor.count}</span>
                              {exOverride[def.key] && (
                                <span className="text-sm px-2 py-0.5 rounded-full bg-ebios-100 text-ebios-700 dark:bg-ebios-900/40 dark:text-ebios-200 font-medium">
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
                      <span className="text-sm text-gray-600">{rows.length} {t.config.exEditor.count}</span>
                      {exOverride[def.key] && (
                        <span className="text-sm px-2 py-0.5 rounded-full bg-ebios-100 text-ebios-700 dark:bg-ebios-900/40 dark:text-ebios-200 font-medium">
                          {t.config.exEditor.customized}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {rows.map((row, idx) => (
                      <div key={idx} className="relative border border-gray-200 dark:border-gray-700 rounded-xl p-3 pr-10 bg-gray-50/50 dark:bg-gray-800/40">
                        <button type="button" onClick={() => removeEx(def.key, idx)} title={t.config.exEditor.remove} aria-label={`${t.config.exEditor.remove} ${idx + 1}`}
                          className="absolute top-1 right-1 flex size-8 items-center justify-center rounded-lg text-gray-600 pointer-coarse:size-11 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30">
                          <X size={16} aria-hidden="true" />
                        </button>
                        <div className="flex flex-wrap gap-3">
                          {def.fields.map(f => (
                            <div key={f.key} className={exFieldWidth(f)}>
                              <label htmlFor={exFieldId(def.key, idx, f.key)} className="block text-sm font-medium text-gray-700 mb-1">{fieldLabel(f.key)}</label>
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
                        className="text-sm text-gray-600 hover:text-gray-900">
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

        {/* Bouton sauvegarde bas de page (échelles) : inactif, avec la raison, quand l'échelle est commune à l'instance. */}
        {isAdmin && section === 'echelles' && (
          <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
            {saved && <span role="status" className="text-sm font-medium text-green-700">{t.config.savedFull}</span>}
            <button onClick={save} disabled={saving || !peutEditerEchelles} aria-describedby={peutEditerEchelles ? undefined : 'echelle-commune'} className="btn-primary">
              {saving ? t.config.savingLabel : t.config.saveLong}
            </button>
          </div>
        )}

        {/* Échelle de maturité CMMI (module Maturité) — modifiable par l'ADMIN. */}
        {section === 'echelles' && <div className="mt-8"><MaturityScaleEditor isAdmin={isAdmin} ouvertParDefaut={false} /></div>}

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
