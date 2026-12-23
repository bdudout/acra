'use client'

/**
 * Atelier1 — Cadrage et socle de sécurité (EBIOS RM Workshop 1)
 *
 * Covers the scoping and security baseline phase of EBIOS RM:
 *  - Périmètre : organisation missions and scope description
 *  - Valeurs métier : business values with DICT criteria
 *    (Disponibilité / Intégrité / Confidentialité / Traçabilité, scored 0–4)
 *  - Biens supports : supporting assets linked to business values, categorised
 *    (applications, servers, network, people, premises…)
 *  - Événements redoutés : dreaded events with feared impacts (gravité 1–4)
 *  - Socle de sécurité : applicable security standards and compliance references
 *
 * Auto-saves via `useAutoSave` on every state change (1.5 s debounce).
 * Navigates to Atelier 2 (or Atelier 2 with `?mode=flash`) on validate.
 *
 * Props:
 *  - analyseId   : Prisma cuid of the parent Analyse
 *  - initialData : Cadrage record from the DB (may be null on first visit)
 *  - analyse     : parent Analyse object (used for referentielMesures)
 *  - flashMode   : mode « Flash » (Club EBIOS) — parcours rapide guidé, conserve le flag dans l'URL
 */

import { AlertTriangle, BookOpen, Briefcase, Building2, Factory, Lightbulb, Link2, Lock, Monitor, Scale, ShieldCheck, Star, Target, Zap, type LucideIcon } from 'lucide-react'
import { useMemo, useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { uid } from '@/lib/uid'
import ConfirmDialog from '@/components/ConfirmDialog'
import BrouillonAtelier from '@/components/BrouillonAtelier'
import ZoneEdition, { BoutonConsultation } from '@/components/workshops/ZoneEdition'
import AutoSaveBadge from '@/components/AutoSaveBadge'
import { enregistrerAtelier } from '@/lib/atelier-save'
import { useAutoSave } from '@/lib/useAutoSave'
import { useEbiosData } from '@/lib/i18n/use-ebios-data'
import { resolveExemples } from '@/lib/exemples-ateliers'
import { defaultExemplesFor, type ExemplesTranslations } from '@/lib/exemples-defaults'
import { rankExemples, keywordsFromAnswers } from '@/lib/exemples-context'
import { sousSecteursOf } from '@/lib/sous-secteurs'
import { patternsOf } from '@/lib/patterns-archi'
import { withSectorExemples } from '@/lib/exemples-sectoriels'
import PertinenceBadge from '@/components/workshops/PertinenceBadge'
import { detectRgpdArt9 } from '@/lib/rgpd-sensitive'
import { CLASSIFICATIONS, isClassified } from '@/lib/classification'
import { bienValeurMetierIds, normalizeBienVmLinks } from '@/lib/biens-supports'
import { FRAMEWORK_IDS, FRAMEWORK_META, getFrameworkControles, recommendedFrameworksForSector, TAILLES_ANALYSE, type TailleAnalyse, type FrameworkId, type FrameworkControl } from '@/lib/frameworks-data'
import ConformiteGrid from '@/components/ConformiteGrid'
import type { ConformiteEntry } from '@/lib/conformite'
import Link from 'next/link'
import { suggestsComplianceModule, nis2Classification, doraPrevailsOverNis2 } from '@/lib/regulatory-guidance'
import { showsHdsCaveat } from '@/lib/sous-secteurs'
import { ETATS_SOCLE, etatSocleFromEntry, type EtatSocle } from '@/lib/socle-etat'
import AutocompleteInput from '@/components/AutocompleteInput'
import { precheckReferentiels } from '@/lib/referentiels-precoche'
import { resolveReferentielCode } from '@/lib/referentiel-catalogue'

// Styles statiques de l'indicateur d'état d'application du socle (EXI_M1_20).
const ETAT_SOCLE_STYLE: Record<EtatSocle, { dot: string; active: string; idle: string }> = {
  APPLIQUE:     { dot: 'bg-green-500',  active: 'bg-green-100 text-green-800 border-green-300',   idle: 'text-gray-500 border-gray-200 hover:bg-green-50' },
  PARTIEL:      { dot: 'bg-amber-500',  active: 'bg-amber-100 text-amber-800 border-amber-300',   idle: 'text-gray-500 border-gray-200 hover:bg-amber-50' },
  NON_APPLIQUE: { dot: 'bg-red-500',    active: 'bg-red-100 text-red-800 border-red-300',         idle: 'text-gray-500 border-gray-200 hover:bg-red-50' },
}

interface Props {
  analyseId: string
  initialData?: any
  analyse: any
  flashMode?: boolean
  /** Édition autorisée (faux = analyse gelée → lecture seule). */
  editable?: boolean
  /** La conformité est héritée (du socle ou de l'organisation) → lecture seule ici. */
  conformiteInherited?: boolean
  conformiteLevel?: 'ANALYSE' | 'SOCLE' | 'ORGANISATION' | 'ENTITE'
  conformiteSourceId?: string | null
  conformiteSourceNom?: string | null
  /** Override de portée de conformité propre à l'analyse ('' | 'ANALYSE' | 'ORGANISATION'). */
  conformitePortee?: string
  /** La config org porte la conformité au niveau organisation/entité (→ choix possible). */
  orgConformiteOrgScoped?: boolean
  /** Codes de référentiels désactivés pour l'org → exclus du choix de référentiel. */
  referentielsDesactives?: string[]
}

// uid() centralisé dans @/lib/uid (audit R05)

// Couleur selon niveau DICT (0–4)
function getDictColor(v: number) {
  if (v === 0) return 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-200'
  if (v === 1) return 'bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-300'
  if (v === 2) return 'bg-yellow-100 text-yellow-700 dark:bg-yellow-500/20 dark:text-yellow-200'
  if (v === 3) return 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-200'
  return 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200'
}

export default function Atelier1({ analyseId, initialData, analyse, flashMode, editable = true, conformiteInherited = false, conformiteLevel = 'ANALYSE', conformiteSourceId = null, conformiteSourceNom = null, conformitePortee = '', orgConformiteOrgScoped = false, referentielsDesactives = [] }: Props) {
  const router = useRouter()
  const { t, locale } = useTranslation()
  // Choix de portée de conformité propre à l'analyse (reprendre le socle org vs propre).
  const [savingPortee, setSavingPortee] = useState(false)
  async function saveConformitePortee(value: string) {
    setSavingPortee(true)
    await fetch(`/api/analyses/${analyseId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conformitePortee: value }),
    }).catch(() => {})
    setSavingPortee(false)
    router.refresh()
  }
  const {
    CATEGORIES_BIENS_SUPPORTS, NIVEAUX_GRAVITE, REFERENTIELS_SECURITE,
    TYPES_BIEN_SUPPORT, NIVEAUX_DICT, SOUS_SECTEURS,
  } = useEbiosData()
  // Libellé localisé du sous-secteur (issue #25) — alimente la guidance contextuelle.
  const sousSecteurLabel = SOUS_SECTEURS.find((s: { id: string }) => s.id === analyse?.sousSecteur)?.label ?? null

  // Translated arrays (derived from t so they re-render on locale change)
  // Config organisation (#8) — types d'impacts + référentiels actifs ; null tant que non chargé
  const [orgImpacts, setOrgImpacts] = useState<{ id: string; label: string; icon: string }[] | null>(null)
  const [orgReferentiels, setOrgReferentiels] = useState<{ nom: string; description: string; code: string | null }[] | null>(null)
  // Exemples personnalisés par l'organisation (override par catégorie) ; vide = défauts
  const [exOverride, setExOverride] = useState<Record<string, any[]>>({})
  useEffect(() => {
    fetch('/api/admin/organization-config')
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!d) return
        if (Array.isArray(d.typesImpacts)) setOrgImpacts(d.typesImpacts)
        if (Array.isArray(d.referentielsActifs)) {
          setOrgReferentiels(d.referentielsActifs.filter((r: any) => r.actif !== false).map((r: any) => ({ nom: r.nom, description: r.description, code: resolveReferentielCode(r) })))
        }
        if (d.exemplesAteliers && typeof d.exemplesAteliers === 'object' && !Array.isArray(d.exemplesAteliers)) {
          setExOverride(d.exemplesAteliers)
        }
        setConformiteActive(Boolean(d.conformiteActive))
        setQualificationActive(Boolean(d.qualificationActive))
      })
      .catch(() => {})
  }, [])

  // Types d'impacts par défaut (i18n) — utilisés si l'organisation n'en a pas configuré (#8)
  const BUILTIN_IMPACTS = [
    { id: 'missions',    label: t.workshop.a1.impactCats.missions.label,    icon: '🏢', description: t.workshop.a1.impactCats.missions.desc },
    { id: 'humain',      label: t.workshop.a1.impactCats.humain.label,      icon: '👥', description: t.workshop.a1.impactCats.humain.desc },
    { id: 'gouvernance', label: t.workshop.a1.impactCats.gouvernance.label, icon: '⚖️', description: t.workshop.a1.impactCats.gouvernance.desc },
    { id: 'financier',   label: t.workshop.a1.impactCats.financier.label,   icon: '💰', description: t.workshop.a1.impactCats.financier.desc },
    { id: 'juridique',   label: t.workshop.a1.impactCats.juridique.label,   icon: '📋', description: t.workshop.a1.impactCats.juridique.desc },
    { id: 'image',       label: t.workshop.a1.impactCats.image.label,       icon: '📣', description: t.workshop.a1.impactCats.image.desc },
  ]
  // Types d'impacts configurés par l'organisation (chargés depuis l'API), sinon défauts
  const CATEGORIES_IMPACTS: { id: string; label: string; icon: string; description?: string }[] =
    orgImpacts && orgImpacts.length ? orgImpacts : BUILTIN_IMPACTS
  const TYPES_VALEUR_METIER = [
    { value: 'PROCESSUS',   label: t.workshop.a1.vmTypeProcess.replace('⚙️ ', '') },
    { value: 'INFORMATION', label: t.workshop.a1.vmTypeInfo.replace('📊 ', '') },
  ]

  // Exemples : override organisation si présent, sinon défauts traduits (ebios-data + i18n)
  const tEx = t as unknown as ExemplesTranslations
  const vmExamples = useMemo(
    () => resolveExemples(exOverride.valeursMetier, defaultExemplesFor('valeursMetier', tEx, locale)) as any[],
    [t, exOverride] // eslint-disable-line react-hooks/exhaustive-deps
  )
  // Exemples contextuels : remonter les valeurs métier pertinentes pour le secteur
  const vmExamplesRanked = useMemo(
    () => rankExemples(withSectorExemples(vmExamples, analyse?.secteur, 'valeursMetier', locale, sousSecteursOf(analyse), patternsOf(analyse)), { secteur: analyse?.secteur, sousSecteur: sousSecteurLabel }),
    [vmExamples, analyse?.secteur, sousSecteurLabel, locale]
  )
  const erExamples = useMemo(
    () => resolveExemples(exOverride.evenementsRedoutes, defaultExemplesFor('evenementsRedoutes', tEx, locale)) as any[],
    [t, exOverride] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const bsExamples = useMemo(
    () => resolveExemples(exOverride.biensSupports, defaultExemplesFor('biensSupports', tEx, locale)) as any[],
    [t, exOverride] // eslint-disable-line react-hooks/exhaustive-deps
  )


  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<{ msg: string; action: () => void } | null>(null)
  // Confirmation non bloquante avant de passer à l'Atelier 2 si données minimales manquantes
  const [pendingProceed, setPendingProceed] = useState(false)
  const [activeTab, setActiveTab] = useState<'perimetre' | 'vm' | 'biens' | 'er' | 'socle'>('perimetre')
  // Changer d'onglet (les boutons « Suivant » sont en bas de page) doit ramener
  // en haut du nouvel écran — sinon on arrive au milieu (recette comité).
  const didMountTab = useRef(false)
  useEffect(() => {
    if (!didMountTab.current) { didMountTab.current = true; return }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [activeTab])
  const [showVmExamples, setShowVmExamples] = useState(true)
  const [showBsExamples, setShowBsExamples] = useState(true)
  const [showErExamples, setShowErExamples] = useState(true)

  // Périmètre et missions
  const [perimetre, setPerimetre] = useState(initialData?.perimetre || '')
  const [objectifs, setObjectifs] = useState(initialData?.objectifsEtude || '')
  const [missions, setMissions] = useState(initialData?.missions || '')

  // Valeurs métier
  const [vms, setVms] = useState<any[]>(initialData?.valeursMetier || [])

  // Biens supports
  // Biens supports : normalisés au format N‑N (valeurMetierIds) — absorbe l'ancien
  // champ singulier valeurMetierId des analyses existantes (issue #1).
  const [biens, setBiens] = useState<any[]>(() => (initialData?.biensSupports || []).map(normalizeBienVmLinks))

  // Exemples contextuels : biens supports pertinents selon le secteur ET les
  // valeurs métier déjà saisies (réponses précédentes → mots-clés).
  const bsExamplesRanked = useMemo(
    () => rankExemples(withSectorExemples(bsExamples, analyse?.secteur, 'biensSupports', locale, sousSecteursOf(analyse), patternsOf(analyse)), {
      secteur: analyse?.secteur,
      sousSecteur: sousSecteurLabel,
      extraKeywords: keywordsFromAnswers(vms),
    }),
    [bsExamples, analyse?.secteur, sousSecteurLabel, vms, locale]
  )

  // Exemples contextuels : événements redoutés pertinents selon le secteur et
  // les valeurs métier déjà saisies.
  // Alerte RGPD Art. 9 : données particulières détectées dans les valeurs métier
  const rgpdArt9 = useMemo(() => detectRgpdArt9(vms), [vms])

  const erExamplesRanked = useMemo(
    () => rankExemples(withSectorExemples(erExamples, analyse?.secteur, 'evenementsRedoutes', locale, sousSecteursOf(analyse), patternsOf(analyse)), {
      secteur: analyse?.secteur,
      sousSecteur: sousSecteurLabel,
      extraKeywords: keywordsFromAnswers(vms),
    }),
    [erExamples, analyse?.secteur, sousSecteurLabel, vms, locale]
  )

  // Événements redoutés
  const [ers, setErs] = useState<any[]>(initialData?.evenementsRedoutes || [])

  // Socle
  const [referentiels, setReferentiels] = useState<any[]>(initialData?.referentiels || [])

  // Conformité au socle (fonctionnalité optionnelle) — stockée dans Cadrage.socleSecurite
  const [conformiteActive, setConformiteActive] = useState(false)
  const [qualificationActive, setQualificationActive] = useState(false)
  const [socleSecurite, setSocleSecurite] = useState<ConformiteEntry[]>(
    Array.isArray(initialData?.socleSecurite) ? initialData.socleSecurite : []
  )

  // Secteur OT/ICS → glossaire contextuel (ICS, SCADA, PLC…) pour non-experts
  const isOtSector = /(énergie|energie|industrie|industry|transport|eau|utilities|scada|manufactur|agro|agricol)/i.test(analyse?.secteur || '')
  const [showOtGlossary, setShowOtGlossary] = useState(false)
  const [showDictHelp, setShowDictHelp] = useState(false)

  // Profil de dimensionnement (taille/maturité) — facultatif, défaut « Analyse standard »
  const [tailleAnalyse, setTailleAnalyse] = useState<TailleAnalyse>(
    (initialData?.tailleAnalyse as TailleAnalyse) || 'STANDARD'
  )
  // Référentiel de mesures (Ateliers 3 & 5) — stocké sur Analyse, envoyé via workshop/1
  const [referentielMesures, setReferentielMesures] = useState<string>(analyse?.referentielMesures || 'ISO27001')
  // Référentiels recommandés selon le secteur + la taille (suggestion non bloquante)
  const recommendedFw = recommendedFrameworksForSector(analyse?.secteur, tailleAnalyse, analyse?.sousSecteur, analyse?.qualification?.statutReglementaire, analyse?.qualification?.entiteFinanciereAgreee)

  // Pré-cochage des référentiels recommandés — UNE fois, seulement pour un socle
  // VIERGE (analyse jamais enregistrée : initialData.referentiels absent). N'écrase
  // jamais un socle déjà saisi (même vide) ; l'utilisateur reste libre de décocher.
  const prefilledRef = useRef(false)
  const [referentielsPrecoches, setReferentielsPrecoches] = useState<any[] | null>(null)
  useEffect(() => {
    if (prefilledRef.current) return
    if (initialData?.referentiels != null) { prefilledRef.current = true; return }
    if (!orgReferentiels) return // socle de l'org pas encore chargé
    const recommendedNoms = recommendedFw.map(fid => FRAMEWORK_META[fid]?.nom).filter(Boolean) as string[]
    const pre = precheckReferentiels(recommendedNoms, orgReferentiels)
    // Pré-cochage = état initial proposé, pas une saisie : il ne déclenche aucun enregistrement (recette 2026-12-16).
    if (pre.length) { setReferentiels(pre); setReferentielsPrecoches(pre) }
    prefilledRef.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgReferentiels])
  // Suggestion d'activer les modules Conformité/Qualification pour les secteurs
  // régulés où ils sont quasi-obligatoires (issue #73).
  const suggestCompliance = suggestsComplianceModule(analyse?.secteur, analyse?.qualification?.statutReglementaire) && (!conformiteActive || !qualificationActive)
  // Détection NIS2 proactive (issues #85/#92) : si le statut n'est pas déclaré et
  // que le secteur relève de NIS2, signaler le statut probable (essentielle/importante).
  const statutDeclare = analyse?.qualification?.statutReglementaire && analyse.qualification.statutReglementaire !== 'aucun'
  const nis2Probable = statutDeclare ? null : nis2Classification(analyse?.secteur, sousSecteursOf(analyse))
  const nis2DoraNote = !!nis2Probable && doraPrevailsOverNis2(analyse?.secteur)
  // Entité financière sans statut NIS2 déduit (assurance) : renvoi vers DORA seul.
  const assuranceDora = !statutDeclare && !nis2Probable && doraPrevailsOverNis2(analyse?.secteur)
  // Filtrage du sélecteur de référentiels par secteur (réduit la charge cognitive
  // pour un non-expert) — par défaut on n'affiche que les pertinents + CUSTOM + la
  // sélection courante ; « Afficher tous » dévoile le catalogue complet.
  const [showAllFw, setShowAllFw] = useState(false)
  const filterFw = !!analyse?.secteur && recommendedFw.length > 0 && !showAllFw
  // Référentiels désactivés pour l'org : exclus, sauf le référentiel déjà choisi
  // (on ne casse pas une analyse existante) et CUSTOM.
  const disabledFw = new Set(referentielsDesactives)
  const notDisabled = (fid: string) => !disabledFw.has(fid) || fid === referentielMesures || fid === 'CUSTOM'
  const baseFw = FRAMEWORK_IDS.filter(notDisabled)
  const visibleFw = filterFw
    ? baseFw.filter(fid => recommendedFw.includes(fid) || fid === referentielMesures || fid === 'CUSTOM')
    : baseFw
  const hiddenFwCount = baseFw.length - visibleFw.length

  // Contrôles custom (si référentiel CUSTOM) — stockés dans Cadrage.customControles
  const [customControles, setCustomControles] = useState<FrameworkControl[]>(
    Array.isArray(initialData?.customControles) ? initialData.customControles : []
  )
  const [newCustom, setNewCustom] = useState({ ref: '', nom: '', description: '', type: 'ORGANISATIONNELLE' as FrameworkControl['type'] })

  // ── Auto-save ─────────────────────────────────────────────────────────────
  const autoSaveData = useMemo(
    () => ({ perimetre, objectifsEtude: objectifs, missions, valeursMetier: vms, biensSupports: biens, evenementsRedoutes: ers, referentiels, referentielMesures, customControles, socleSecurite, tailleAnalyse }),
    [perimetre, objectifs, missions, vms, biens, ers, referentiels, referentielMesures, customControles, socleSecurite, tailleAnalyse]
  )
  // Référence « non saisie » : données chargées + référentiels pré-cochés (useAutoSave ne l'envoie pas).
  const referenceAutoSave = useMemo(
    () => referentielsPrecoches ? { ...autoSaveData, referentiels: referentielsPrecoches } : undefined,
    // Figée au pré-cochage : les saisies ultérieures ne la modifient pas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [referentielsPrecoches]
  )
  const revisionRef = useRef<number>(Number(analyse?.revisionAtelier1 ?? 0))
  const { status: autoStatus, lastSaved, error: autoError, saveNow } = useAutoSave(
    autoSaveData,
    // Verrou optimiste (T9) : un autre éditeur a enregistré cet atelier → 409, rien n'est écrasé.
    (data, depart) => enregistrerAtelier(analyseId, 1, data, revisionRef, { conflit: t.apiErrors.CONFLIT_EDITION, echec: t.brouillonAtelier.reprise }, depart),
    { delay: 1500, disabled: !editable, reference: referenceAutoSave }
  )

  // ── Valeurs métier ────────────────────────────────────────────────────────
  function addVm(exemple?: any) {
    // Le nouveau formulaire reste juste sous le titre de la liste : même avec de
    // nombreuses valeurs existantes, l'utilisateur n'a pas à faire défiler la page.
    setVms(prev => [{
      id: uid(),
      nom: exemple?.nom || '',
      type: exemple?.type || 'PROCESSUS',
      description: exemple?.description || '',
      responsable: exemple?.responsable || '',
      classification: exemple?.classification || 'NP',
      disponibilite:   exemple?.disponibilite   ?? 2,
      integrite:       exemple?.integrite       ?? 2,
      confidentialite: exemple?.confidentialite ?? 2,
      tracabilite:     exemple?.tracabilite     ?? 2,
    }, ...prev])
  }

  function updateVm(id: string, field: string, value: string | number) {
    setVms(prev => prev.map(v => v.id === id ? { ...v, [field]: value } : v))
  }

  function removeVm(id: string) {
    setVms(prev => prev.filter(v => v.id !== id))
  }

  // ── Biens supports ────────────────────────────────────────────────────────
  function addBien(exemple?: any) {
    const exIds = bienValeurMetierIds(exemple)
    setBiens(prev => [{
      id: uid(),
      nom: exemple?.nom || '',
      type: exemple?.type || 'MATERIEL',
      description: exemple?.description || '',
      // N‑N : rattachement à plusieurs valeurs métier ; défaut = la 1re VM si dispo
      valeurMetierIds: exIds.length ? exIds : (vms[0]?.id ? [vms[0].id] : []),
    }, ...prev])
  }

  /** Bascule le rattachement d'un bien support à une valeur métier (N‑N). */
  function toggleBienVm(bienId: string, vmId: string) {
    setBiens(prev => prev.map(b => {
      if (b.id !== bienId) return b
      const ids = bienValeurMetierIds(b)
      const next = ids.includes(vmId) ? ids.filter(x => x !== vmId) : [...ids, vmId]
      return { ...b, valeurMetierIds: next }
    }))
  }

  function updateBien(id: string, field: string, value: string) {
    setBiens(prev => prev.map(b => b.id === id ? { ...b, [field]: value } : b))
  }

  function removeBien(id: string) {
    setBiens(prev => prev.filter(b => b.id !== id))
  }

  // ── Événements redoutés ───────────────────────────────────────────────────
  function addEr(exemple?: any) {
    setErs(prev => [{
      id: uid(),
      description: exemple?.description || '',
      impacts: exemple?.impacts?.join(', ') || '',
      categoriesImpacts: [],
      valeurMetierId: exemple?.valeurMetierId || vms[0]?.id || '',
      gravite: exemple?.graviteDefaut || 3,
    }, ...prev])
  }

  function updateEr(id: string, field: string, value: any) {
    setErs(prev => prev.map(e => e.id === id ? { ...e, [field]: value } : e))
  }

  function toggleErCategorie(erId: string, catId: string) {
    setErs(prev => prev.map(e => {
      if (e.id !== erId) return e
      const cats = e.categoriesImpacts || []
      return { ...e, categoriesImpacts: cats.includes(catId) ? cats.filter((c: string) => c !== catId) : [...cats, catId] }
    }))
  }

  function removeEr(id: string) {
    setErs(prev => prev.filter(e => e.id !== id))
  }

  // ── Socle de sécurité ─────────────────────────────────────────────────────
  function toggleReferentiel(nom: string, code?: string | null) {
    setReferentiels(prev => {
      const exists = prev.find(r => r.nom === nom)
      if (exists) return prev.filter(r => r.nom !== nom)
      // `code` (unification) relie le référentiel appliqué au cadre unifié → même
      // objet côté conformité/contrôles. Résolu depuis le nom si non fourni.
      return [...prev, { nom, code: code ?? resolveReferentielCode({ nom }), applicable: true, ecarts: '', etatApplication: 'APPLIQUE' }]
    })
  }

  // État d'application d'un référentiel (indicateur vert/orange/rouge, EXI_M1_20).
  function setEtatReferentiel(nom: string, etat: EtatSocle) {
    setReferentiels(prev => prev.map(r => r.nom === nom
      ? { ...r, etatApplication: etat, applicable: etat !== 'NON_APPLIQUE' }
      : r))
  }

  async function doSave() {
    setSaving(true)
    await saveNow()
    // Recette n° 14 : seul ce bouton fait avancer l'analyse (jamais la sauvegarde automatique).
    await fetch(`/api/analyses/${analyseId}/workshop/1`, { method: 'POST' }).catch(() => null)
    setSaving(false)
    router.push(`/analyses/${analyseId}/atelier/2${flashMode ? '?mode=flash' : ''}`)
  }

  // Garde-fou : sans valeur métier ni bien support, les scénarios des ateliers
  // suivants seront incohérents → on demande confirmation (non bloquant).
  function save() {
    if (vms.length === 0 || biens.length === 0) { setPendingProceed(true); return }
    doSave()
  }

  const tabs: { id: 'perimetre' | 'vm' | 'biens' | 'er' | 'socle'; label: string; Icon: LucideIcon }[] = [
    { id: 'perimetre', label: `1. ${t.workshop.a1.tabScope}`, Icon: Target },
    { id: 'vm',        label: `2. ${t.workshop.a1.tabVM}`,    Icon: Briefcase },
    { id: 'biens',     label: `3. ${t.workshop.a1.tabBS}`,    Icon: Monitor },
    { id: 'er',        label: `4. ${t.workshop.a1.tabER}`,    Icon: AlertTriangle },
    { id: 'socle',     label: `5. ${t.workshop.a1.tabSocle}`, Icon: Lock },
  ]

  const completionSteps = [
    perimetre.length > 10,
    vms.length > 0,
    biens.length > 0,
    ers.length > 0,
    // Référentiels cochés d'office : une proposition, pas une saisie de l'utilisateur.
    referentiels.length > 0 && referentiels !== referentielsPrecoches,
  ]
  const completionCount = completionSteps.filter(Boolean).length

  return (
    <div className="space-y-6">
      {/* Explication + progression */}
      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-5">
        <div className="flex gap-3">
          <span className="text-2xl"><Lightbulb size={24} aria-hidden="true" /></span>
          <div className="flex-1">
            <div className="flex items-center justify-between mb-1">
              {/* h3 commenté : titre déjà affiché en h1 par la page atelier */}
              {/* <h3 className="font-semibold text-indigo-900">{t.workshop.a1.title}</h3> */}
              <AutoSaveBadge status={autoStatus} lastSaved={lastSaved} error={autoError} /><BrouillonAtelier analyseId={analyseId} num={1} actuel={autoSaveData} revision={Number(analyse?.revisionAtelier1 ?? 0)} />
            </div>
            <p className="text-sm text-indigo-800 mb-3">{t.workshop.a1.desc}</p>
            <div className="flex items-center gap-2">
              <div className="flex gap-1">
                {completionSteps.map((done, i) => (
                  <div key={i} className={`h-2 w-8 rounded-full ${done ? 'bg-indigo-600' : 'bg-indigo-200'}`} />
                ))}
              </div>
              <span className="text-xs text-indigo-700">{completionCount}/5 {t.workshop.a1.sectionsOf}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 overflow-x-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              activeTab === tab.id ? 'bg-white shadow-xs text-ebios-700' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <tab.Icon size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" />{tab.label}
          </button>
        ))}
      </div>

      {/* BAL-KO-2 : lecture seule réelle (onglets hors zone) */}
      <ZoneEdition editable={editable}>
      {/* ── PÉRIMÈTRE ────────────────────────────────────────────────────── */}
      {activeTab === 'perimetre' && (
        <div className="card p-6 space-y-5">
          <div>
            <h3 className="font-semibold text-gray-800 mb-1">{t.workshop.a1.tailleTitle}</h3>
            <p className="text-sm text-gray-500 mb-3">{t.workshop.a1.tailleDesc}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {([
                { value: 'STANDARD', label: t.workshop.a1.tailleStandardLabel, impact: t.workshop.a1.tailleStandardImpact },
                { value: 'TPE', label: t.workshop.a1.tailleTpeLabel, impact: t.workshop.a1.tailleTpeImpact },
                { value: 'PME', label: t.workshop.a1.taillePmeLabel, impact: t.workshop.a1.taillePmeImpact },
                { value: 'ETI_GE', label: t.workshop.a1.tailleEtiLabel, impact: t.workshop.a1.tailleEtiImpact },
              ] as { value: TailleAnalyse; label: string; impact: string }[]).map(opt => {
                const on = tailleAnalyse === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTailleAnalyse(opt.value)}
                    className={`text-left p-3 rounded-lg border-2 transition-all ${
                      on ? 'border-ebios-500 bg-ebios-50' : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <div className={`text-sm font-semibold ${on ? 'text-ebios-800' : 'text-gray-800'}`}>
                      {on ? '✓ ' : ''}{opt.label}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5 leading-tight">{opt.impact}</div>
                  </button>
                )
              })}
            </div>
          </div>
          {(tailleAnalyse === 'TPE' || tailleAnalyse === 'PME') && !flashMode && (
            <div className="flex items-start gap-3 bg-sky-50 border border-sky-200 rounded-lg p-3">
              <span aria-hidden className="text-lg"><Zap size={18} aria-hidden="true" /></span>
              <div className="flex-1">
                <p className="text-sm text-sky-900">{t.workshop.a1.flashSuggestText}</p>
                <button
                  type="button"
                  onClick={async () => {
                    // Recette n° 16 : la démarche Flash est mémorisée sur l'analyse (plus seulement dans l'URL).
                    await fetch(`/api/analyses/${analyseId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ demarcheFlash: true }) }).catch(() => null)
                    router.push(`/analyses/${analyseId}/atelier/1?mode=flash`)
                  }}
                  className="text-xs font-semibold text-sky-700 hover:text-sky-900 underline mt-1"
                >
                  {t.workshop.a1.flashSuggestBtn}
                </button>
              </div>
            </div>
          )}
          <div>
            <h3 className="font-semibold text-gray-800 mb-1">{t.workshop.a1.missionsTitle}</h3>
            <p className="text-sm text-gray-500 mb-3">{t.workshop.a1.missionsDesc}</p>
            <textarea
              value={missions}
              onChange={e => setMissions(e.target.value)}
              rows={3}
              className="input resize-none"
              placeholder={t.workshop.a1.missionsExPh}
            />
          </div>
          <div>
            <h3 className="font-semibold text-gray-800 mb-1">{t.workshop.a1.scopeTitle}</h3>
            <p className="text-sm text-gray-500 mb-3">{t.workshop.a1.scopeDesc}</p>
            <textarea
              value={perimetre}
              onChange={e => setPerimetre(e.target.value)}
              rows={3}
              className="input resize-none"
              placeholder={t.workshop.a1.scopeExPh}
            />
          </div>
          <div>
            <h3 className="font-semibold text-gray-800 mb-1">{t.workshop.a1.objectivesTitle}</h3>
            <p className="text-sm text-gray-500 mb-3">{t.workshop.a1.objectivesDesc}</p>
            <textarea
              value={objectifs}
              onChange={e => setObjectifs(e.target.value)}
              rows={3}
              className="input resize-none"
              placeholder={t.workshop.a1.objectivesExPh}
            />
          </div>
          <BoutonConsultation onClick={() => setActiveTab('vm')} className="btn-primary">
            {t.workshop.a1.nextScopeBtn}
          </BoutonConsultation>
        </div>
      )}

      {/* ── VALEURS MÉTIER (FM1) ─────────────────────────────────────────── */}
      {activeTab === 'vm' && (
        <div className="space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
            <p className="text-sm text-blue-800">{t.workshop.a1.vmInfoText}</p>
          </div>

          {rgpdArt9.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4">
              <p className="text-sm font-semibold text-amber-900"><AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {t.workshop.a1.rgpdArt9Title}</p>
              <p className="text-sm text-amber-800 mt-1">{t.workshop.a1.rgpdArt9Text}</p>
            </div>
          )}

          {/* Aide pédagogique : comprendre les critères DICT */}
          <div className="border border-gray-200 rounded-xl bg-gray-50/60 p-3 dark:border-gray-700 dark:bg-gray-800/60">
            <button
              type="button"
              onClick={() => setShowDictHelp(v => !v)}
              className="flex items-center justify-between w-full text-left"
            >
              <span className="text-sm font-semibold text-gray-700 dark:text-gray-200"><BookOpen size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a1.dictHelpTitle}</span>
              <span className="text-xs text-blue-600 underline dark:text-blue-300">
                {showDictHelp ? t.workshop.hideExamples : t.workshop.showExamples}
              </span>
            </button>
            {showDictHelp && (
              <dl className="mt-2 space-y-1.5">
                {[
                  ['D', t.workshop.a1.dictHelpD],
                  ['I', t.workshop.a1.dictHelpI],
                  ['C', t.workshop.a1.dictHelpC],
                  ['T', t.workshop.a1.dictHelpT],
                ].map(([k, def]) => (
                  <div key={k} className="text-xs">
                    <dt className="inline font-semibold text-gray-800 dark:text-gray-100">{k} — </dt>
                    <dd className="inline text-gray-600 dark:text-gray-300">{def}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-gray-800">{t.workshop.a1.vmExamplesTitle}</h3>
              <button
                onClick={() => setShowVmExamples(v => !v)}
                className="text-xs text-blue-600 hover:text-blue-800 underline"
              >
                {showVmExamples ? t.workshop.hideExamples : t.workshop.showExamples}
              </button>
            </div>
            {showVmExamples && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
                {vmExamplesRanked.map((vm, i) => {
                  const added = vms.some((x: any) => x.nom === vm.nom)
                  return (
                  <button
                    key={i}
                    onClick={() => { if (!added) addVm(vm) }}
                    className={`text-left p-3 border rounded-lg transition-all ${
                      added
                        ? 'border-green-400 bg-green-50 opacity-70 cursor-default dark:border-green-600/60 dark:bg-green-500/10'
                        : vm.pertinent
                          ? 'border-ebios-300 bg-ebios-50/40 hover:border-ebios-400 hover:bg-ebios-50 dark:border-ebios-500/70 dark:bg-ebios-500/10 dark:hover:border-ebios-400 dark:hover:bg-ebios-500/20'
                          : 'border-dashed border-gray-300 hover:border-blue-400 hover:bg-blue-50 dark:border-gray-600 dark:hover:border-blue-500 dark:hover:bg-blue-500/10'
                    }`}
                  >
                    {added && <div className="text-xs text-green-700 dark:text-green-300 font-semibold mb-1">{t.workshop.addedLabel}</div>}
                    {!added && <PertinenceBadge ex={vm} className="text-xs mb-1" />}
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                        vm.type === 'PROCESSUS' ? 'bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-200' : 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-200'
                      }`}>
                        {vm.type === 'PROCESSUS' ? t.workshop.a1.vmTypeProcess : t.workshop.a1.vmTypeInfo}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-gray-700 dark:text-gray-200">{vm.nom}</div>
                    <div className="text-xs text-gray-500 mt-0.5 mb-2 dark:text-gray-400">{vm.description}</div>
                    {/* Mini badges DICT */}
                    <div className="flex gap-1 flex-wrap">
                      {[
                        { k: 'D', v: vm.disponibilite },
                        { k: 'I', v: vm.integrite },
                        { k: 'C', v: vm.confidentialite },
                        ...(vm.type === 'PROCESSUS' ? [{ k: 'T', v: vm.tracabilite }] : []),
                      ].map(({ k, v }) => (
                        <span key={k} className={`text-xs px-1.5 py-0.5 rounded-sm font-mono font-bold ${getDictColor(v)}`}>
                          {k}{v}
                        </span>
                      ))}
                    </div>
                  </button>
                  )
                })}
              </div>
            )}
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-800">{t.workshop.a1.vmListTitle} ({vms.length})</h3>
              <button onClick={() => addVm()} className="btn-secondary text-sm py-1.5">{t.workshop.a1.vmAddBtn}</button>
            </div>
            {vms.length === 0 && (
              <p className="text-sm text-gray-500 italic text-center py-6">{t.workshop.a1.vmEmpty}</p>
            )}
            <div className="space-y-3">
              {vms.map(vm => (
                <div key={vm.id} className="p-4 bg-gray-50 rounded-lg space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="label" htmlFor={`vm-nom-${vm.id}`}>{t.workshop.a1.vmNamePh}</label>
                      <AutocompleteInput
                        id={`vm-nom-${vm.id}`}
                        field="valeurMetier"
                        value={vm.nom}
                        onChange={v => updateVm(vm.id, 'nom', v)}
                        className="input text-sm"
                        placeholder={t.workshop.a1.vmNameExPh}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor={`vm-type-${vm.id}`}>{t.workshop.typeLabel}</label>
                      <select
                         id={`vm-type-${vm.id}`}
                        value={vm.type}
                        onChange={e => updateVm(vm.id, 'type', e.target.value)}
                        className="input text-sm"
                      >
                        {TYPES_VALEUR_METIER.map(tv => (
                          <option key={tv.value} value={tv.value}>{tv.label}</option>
                        ))}
                      </select>
                    </div>
                    {/* #297 : description sur toute la largeur et sur plusieurs lignes (textes longs lisibles). */}
                    <div className="sm:col-span-3">
                      <label className="label" htmlFor={`vm-desc-${vm.id}`}>{t.workshop.descLabel}</label>
                      <textarea
                        id={`vm-desc-${vm.id}`}
                        rows={3}
                        value={vm.description}
                        onChange={e => updateVm(vm.id, 'description', e.target.value)}
                        className="input text-sm resize-y"
                        placeholder={t.workshop.a1.vmDescPh}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor={`vm-owner-${vm.id}`}>{t.workshop.a1.vmOwnerPh}</label>
                      <input
                         id={`vm-owner-${vm.id}`}
                        value={vm.responsable}
                        onChange={e => updateVm(vm.id, 'responsable', e.target.value)}
                        className="input text-sm"
                        placeholder={t.workshop.a1.vmOwnerExPh}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor={`vm-classif-${vm.id}`}>{t.workshop.a1.classificationLabel}</label>
                      <select
                        id={`vm-classif-${vm.id}`}
                        value={vm.classification || 'NP'}
                        onChange={e => updateVm(vm.id, 'classification', e.target.value)}
                        className="input text-sm"
                      >
                        {CLASSIFICATIONS.map(c => (
                          <option key={c} value={c}>{(t.workshop.a1.classifications as Record<string, string>)[c]}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-end">
                      <button onClick={() => setPendingDelete({ msg: t.deleteDialog.vm, action: () => removeVm(vm.id) })} className="btn-danger text-sm py-2 w-full">
                        {t.workshop.deleteBtn}
                      </button>
                    </div>
                  </div>

                  {/* ── Critères DICT / DIC ─────────────────────────────── */}
                  <div className="border-t border-gray-200 pt-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                        {t.workshop.a1.vmDictTitle}
                      </span>
                      <span className="text-xs text-gray-500 italic">{t.workshop.a1.vmDictInfo}</span>
                    </div>
                    <div className={`grid gap-3 ${vm.type === 'PROCESSUS' ? 'grid-cols-4' : 'grid-cols-3'}`}>
                      {[
                        { key: 'disponibilite',   label: t.workshop.a1.vmDictD, show: true },
                        { key: 'integrite',       label: t.workshop.a1.vmDictI, show: true },
                        { key: 'confidentialite', label: t.workshop.a1.vmDictC, show: true },
                        { key: 'tracabilite',     label: t.workshop.a1.vmDictT, show: vm.type === 'PROCESSUS' },
                      ].filter(c => c.show).map(crit => {
                        const val = vm[crit.key] ?? 2
                        const niveau = NIVEAUX_DICT.find(n => n.value === val)
                        return (
                          <div key={crit.key} className="text-center">
                            <label className="text-xs text-gray-500 block mb-1">{crit.label}</label>
                            <select
                              value={val}
                              onChange={e => updateVm(vm.id, crit.key, Number(e.target.value))}
                              className={`w-full text-xs font-semibold rounded-sm px-2 py-1 border-0 cursor-pointer ${getDictColor(val)}`}
                            >
                              {NIVEAUX_DICT.map(n => (
                                <option key={n.value} value={n.value}>{n.value} – {n.label}</option>
                              ))}
                            </select>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <BoutonConsultation onClick={() => setActiveTab('biens')} className="btn-primary">{t.workshop.a1.nextVMBtn}</BoutonConsultation>
        </div>
      )}

      {/* ── BIENS SUPPORTS ───────────────────────────────────────────────── */}
      {activeTab === 'biens' && (
        <div className="space-y-4">
          <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4">
            <p className="text-sm text-yellow-800">
              {t.workshop.a1.bsInfoText}
              {vms.length === 0 && <strong> {t.workshop.a1.bsNoVmWarning}</strong>}
            </p>
          </div>

          {/* Glossaire OT contextuel (secteurs industriels) */}
          {isOtSector && (
            <div className="border border-amber-200 rounded-xl bg-amber-50/50 p-3 dark:border-amber-500/40 dark:bg-amber-500/10">
              <button
                type="button"
                onClick={() => setShowOtGlossary(v => !v)}
                className="flex items-center justify-between w-full text-left"
              >
                <span className="text-sm font-semibold text-amber-900 dark:text-amber-100"><Factory size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a1.otGlossaryTitle}</span>
                <span className="text-xs text-amber-700 underline dark:text-amber-300">
                  {showOtGlossary ? t.workshop.hideExamples : t.workshop.showExamples}
                </span>
              </button>
              {showOtGlossary && (
                <dl className="mt-2 space-y-1.5">
                  {[
                    ['OT', t.workshop.a1.otGlossaryOT],
                    ['ICS', t.workshop.a1.otGlossaryICS],
                    ['SCADA', t.workshop.a1.otGlossarySCADA],
                    ['Automate (PLC)', t.workshop.a1.otGlossaryPLC],
                    ['IHM (HMI)', t.workshop.a1.otGlossaryHMI],
                    ['Bus de terrain', t.workshop.a1.otGlossaryFieldbus],
                    ['SIS', t.workshop.a1.otGlossarySIS],
                  ].map(([term, def]) => (
                    <div key={term} className="text-xs">
                    <dt className="inline font-semibold text-amber-900 dark:text-amber-100">{term} — </dt>
                    <dd className="inline text-amber-800 dark:text-amber-200">{def}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          )}

          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-gray-800">{t.workshop.a1.bsExamplesTitle}</h3>
              <button
                onClick={() => setShowBsExamples(v => !v)}
                className="text-xs text-blue-600 hover:text-blue-800 underline"
              >
                {showBsExamples ? t.workshop.hideExamples : t.workshop.showExamples}
              </button>
            </div>
            {showBsExamples && (
              <div className="space-y-4">
                {CATEGORIES_BIENS_SUPPORTS.map(cat => {
                  const items = bsExamplesRanked.filter((b: any) => b.type === cat.value)
                  if (!items.length) return null
                  return (
                    <div key={cat.value}>
                      <div className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold mb-2 border ${cat.color}`}>
                        <span>{cat.emoji}</span>
                        <span>{cat.label}</span>
                        <span className="opacity-60">({items.length})</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                        {items.map((b, i) => {
                          // "Ajouté" dérivé de la présence réelle dans la liste (persiste après auto-save)
                          const added = biens.some((x: any) => x.nom === b.nom)
                          return (
                          <button
                            key={i}
                            onClick={() => { if (!added) addBien(b) }}
                            className={`text-left p-2.5 border rounded-lg transition-all ${
                              added
                                ? 'border-green-400 bg-green-50 opacity-70 cursor-default shadow-none dark:border-green-600/60 dark:bg-green-500/10'
                                : `hover:shadow-xs group ${cat.color} border-opacity-60 hover:border-opacity-100`
                            }`}
                          >
                            {added && <div className="text-xs text-green-700 dark:text-green-300 font-semibold mb-0.5">{t.workshop.addedLabel}</div>}
                            {!added && <PertinenceBadge ex={b} className="text-xs mb-0.5" />}
                            <div className="text-xs font-medium">{b.nom}</div>
                            <div className="text-xs opacity-60 mt-0.5 line-clamp-1">{b.description}</div>
                          </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-800">{t.workshop.a1.bsListTitle} ({biens.length})</h3>
              <button onClick={() => addBien()} className="btn-secondary text-sm py-1.5">{t.workshop.a1.bsAddManual}</button>
            </div>
            {biens.length === 0 && (
              <p className="text-sm text-gray-500 italic text-center py-6">{t.workshop.a1.bsEmpty}</p>
            )}
            <div className="space-y-3">
              {biens.map(b => (
                <div key={b.id} className="flex gap-3 items-start p-3 bg-gray-50 rounded-lg">
                  <div className="flex-1 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <AutocompleteInput
                        field="bienSupport"
                        value={b.nom} onChange={v => updateBien(b.id, 'nom', v)}
                        className="input text-sm" placeholder={t.workshop.a1.bsNamePh}
                      />
                      <select
                        value={b.type} onChange={e => updateBien(b.id, 'type', e.target.value)}
                        className="input text-sm"
                      >
                        {TYPES_BIEN_SUPPORT.map(tbs => (
                          <option key={tbs.value} value={tbs.value}>{tbs.emoji} {tbs.label}</option>
                        ))}
                      </select>
                      {/* #297 : même zone de texte multiligne, sur toute la largeur, que pour les valeurs métier. */}
                      <textarea
                        id={`bs-desc-${b.id}`} aria-label={t.workshop.descLabel} rows={2}
                        value={b.description} onChange={e => updateBien(b.id, 'description', e.target.value)}
                        className="input text-sm resize-y sm:col-span-3" placeholder={t.workshop.a1.bsDescPh}
                      />
                    </div>
                    {vms.length > 0 && (() => {
                      const linked = bienValeurMetierIds(b)
                      return (
                        <div>
                          <div className="text-[11px] text-gray-500 mb-0.5">{t.workshop.a1.bsVmSelect}</div>
                          <div className="flex flex-wrap gap-1">
                            {vms.map(vm => {
                              const on = linked.includes(vm.id)
                              return (
                                <button
                                  key={vm.id}
                                  type="button"
                                  onClick={() => toggleBienVm(b.id, vm.id)}
                                  title={vm.nom}
                                  className={`text-[11px] px-1.5 py-0.5 rounded border transition-colors max-w-[220px] truncate ${
                                    on
                                      ? 'bg-ebios-100 border-ebios-300 text-ebios-800 font-medium'
                                      : 'bg-white border-gray-200 text-gray-500 hover:border-ebios-300'
                                  }`}
                                >
                                  {on ? '✓ ' : ''}{vm.nom}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                  <button aria-label={t.workshop.deleteBtn} onClick={() => setPendingDelete({ msg: t.deleteDialog.bien, action: () => removeBien(b.id) })} className="text-gray-500 hover:text-red-500 mt-2"><span aria-hidden="true">✕</span></button>
                </div>
              ))}
            </div>
          </div>
          <BoutonConsultation onClick={() => setActiveTab('er')} className="btn-primary">{t.workshop.a1.nextBSBtn}</BoutonConsultation>
        </div>
      )}

      {/* ── ÉVÉNEMENTS REDOUTÉS ──────────────────────────────────────────── */}
      {activeTab === 'er' && (
        <div className="space-y-4">
          <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4">
            <p className="text-sm text-yellow-800">{t.workshop.a1.erInfoText}</p>
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-gray-800">{t.workshop.a1.erExamplesTitle}</h3>
              <button
                onClick={() => setShowErExamples(v => !v)}
                className="text-xs text-blue-600 hover:text-blue-800 underline"
              >
                {showErExamples ? t.workshop.hideExamples : t.workshop.showExamples}
              </button>
            </div>
            {showErExamples && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {erExamplesRanked.map((er, i) => {
                  const added = ers.some((x: any) => x.description === er.description)
                  return (
                  <button
                    key={i}
                    onClick={() => { if (!added) addEr(er) }}
                    className={`text-left p-3 border rounded-lg transition-all ${
                      added
                        ? 'border-green-400 bg-green-50 opacity-70 cursor-default dark:border-green-600/60 dark:bg-green-500/10'
                        : 'border-dashed border-gray-300 hover:border-red-300 hover:bg-red-50 dark:border-gray-600 dark:hover:border-red-500 dark:hover:bg-red-500/10'
                    }`}
                  >
                    {added && <div className="text-xs text-green-700 dark:text-green-300 font-semibold mb-1">{t.workshop.addedLabel}</div>}
                    {!added && <PertinenceBadge ex={er} className="text-xs mb-1" />}
                    <div className="text-xs font-medium text-gray-700">{er.description}</div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                        NIVEAUX_GRAVITE[er.graviteDefaut - 1]?.bg} ${NIVEAUX_GRAVITE[er.graviteDefaut - 1]?.color}`
                      }>
                        G{er.graviteDefaut} — {NIVEAUX_GRAVITE[er.graviteDefaut - 1]?.label}
                      </span>
                    </div>
                  </button>
                  )
                })}
              </div>
            )}
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-800">{t.workshop.a1.erListTitle} ({ers.length})</h3>
              <button onClick={() => addEr()} className="btn-secondary text-sm py-1.5">{t.workshop.a1.erAddBtn}</button>
            </div>
            {ers.length === 0 && (
              <p className="text-sm text-gray-500 italic text-center py-6">{t.workshop.a1.erEmpty}</p>
            )}
            <div className="space-y-4">
              {ers.map(er => (
                <div key={er.id} className="p-4 bg-gray-50 rounded-lg space-y-3">
                  <div className="flex gap-3">
                    <div className="flex-1">
                      <label className="label" htmlFor={`er-desc-${er.id}`}>{t.workshop.a1.erDescPh}</label>
                      <input
                         id={`er-desc-${er.id}`}
                        value={er.description}
                        onChange={e => updateEr(er.id, 'description', e.target.value)}
                        className="input text-sm"
                        placeholder={t.workshop.a1.erExPh}
                      />
                    </div>
                    <button aria-label={t.workshop.deleteBtn} onClick={() => setPendingDelete({ msg: t.deleteDialog.er, action: () => removeEr(er.id) })} className="text-gray-500 hover:text-red-500 mt-6"><span aria-hidden="true">✕</span></button>
                  </div>

                  {/* Lien valeur métier */}
                  {vms.length > 0 && (
                    <div>
                      <label className="label" htmlFor={`er-vm-${er.id}`}>{t.workshop.a1.erVmLabel}</label>
                      <select
                         id={`er-vm-${er.id}`}
                        value={er.valeurMetierId || ''}
                        onChange={e => updateEr(er.id, 'valeurMetierId', e.target.value)}
                        className="input text-sm"
                      >
                        <option value="">{t.workshop.a1.erVmSelect}</option>
                        {vms.map(vm => (
                          <option key={vm.id} value={vm.id}>{vm.nom}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Catégories d'impacts FM3 */}
                  <div>
                    <label className="label">{t.workshop.a1.erImpactsTitle}</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {CATEGORIES_IMPACTS.map(cat => {
                        const selected = (er.categoriesImpacts || []).includes(cat.id)
                        return (
                          <button
                            key={cat.id}
                            onClick={() => toggleErCategorie(er.id, cat.id)}
                            className={`text-left p-2 rounded-lg border text-xs transition-colors ${
                              selected ? 'border-orange-400 bg-orange-50' : 'border-gray-200 hover:border-gray-300'
                            }`}
                          >
                            <span>{cat.icon} </span>
                            <strong>{cat.label}</strong>
                            <div className="text-gray-500 mt-0.5">{cat.description}</div>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="label" htmlFor={`er-impacts-${er.id}`}>{t.workshop.a1.erImpactsPh}</label>
                      <input
                         id={`er-impacts-${er.id}`}
                        value={er.impacts}
                        onChange={e => updateEr(er.id, 'impacts', e.target.value)}
                        className="input text-sm"
                        placeholder={t.workshop.a1.erImpactsExPh}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor={`er-grav-${er.id}`}>{t.workshop.a1.erGravityLabel} (G1 à G{NIVEAUX_GRAVITE.length})</label>
                      <select
                         id={`er-grav-${er.id}`}
                        value={er.gravite}
                        onChange={e => updateEr(er.id, 'gravite', parseInt(e.target.value))}
                        className="input text-sm"
                      >
                        {NIVEAUX_GRAVITE.map(n => (
                          <option key={n.value} value={n.value}>G{n.value} — {n.label}</option>
                        ))}
                      </select>
                      <p className="text-xs text-gray-500 mt-1">
                        {NIVEAUX_GRAVITE[er.gravite - 1]?.description}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <BoutonConsultation onClick={() => setActiveTab('socle')} className="btn-primary">{t.workshop.a1.nextERBtn}</BoutonConsultation>
        </div>
      )}

      {/* ── SOCLE DE SÉCURITÉ ────────────────────────────────────────────── */}
      {activeTab === 'socle' && (
        <div className="space-y-4">
          <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4">
            <p className="text-sm text-yellow-800">{t.workshop.a1.socleInfoText}</p>
          </div>

          {/* Suggestion d'activation des modules de conformité (secteur régulé) */}
          {suggestCompliance && (
            <div className="bg-sky-50 border border-sky-300 rounded-xl p-4">
              <p className="text-sm font-semibold text-sky-900"><ShieldCheck size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a1.complianceSuggestTitle}</p>
              <p className="text-sm text-sky-800 mt-1">{t.workshop.a1.complianceSuggestText}</p>
              <a href="/configuration?section=options" className="text-sm text-sky-700 underline font-medium mt-1 inline-block">
                {t.workshop.a1.complianceSuggestLink} →
              </a>
            </div>
          )}

          {/* Détection NIS2 proactive (statut non déclaré + secteur NIS2) */}
          {nis2Probable && (
            <div className="bg-indigo-50 border border-indigo-300 rounded-xl p-4">
              <p className="text-sm font-semibold text-indigo-900">🇪🇺 {t.workshop.a1.nis2SuggestTitle}</p>
              <p className="text-sm text-indigo-800 mt-1">
                {t.workshop.a1.nis2SuggestText.replace('{statut}', nis2Probable === 'essentielle' ? t.workshop.a1.nis2Essentielle : t.workshop.a1.nis2Importante)}
              </p>
              {nis2DoraNote && <p className="text-sm text-indigo-800 mt-1"><Scale size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a1.nis2DoraNote}</p>}
            </div>
          )}

          {assuranceDora && (
            <div className="bg-indigo-50 border border-indigo-300 rounded-xl p-4">
              <p className="text-sm text-indigo-800">{t.workshop.a1.nis2AssuranceDora}</p>
            </div>
          )}

          {/* ── Référentiel de mesures ──────────────────────────────────── */}
          <div className="card p-5">
            <h3 className="font-semibold text-gray-800 mb-1">{t.workshop.a1.referentielMesTitle}</h3>
            <p className="text-xs text-gray-500 mb-3">{t.workshop.a1.referentielMesDesc}</p>
            {analyse?.secteur && recommendedFw.length > 0 && (
              <p className="text-xs text-indigo-700 mb-3">
                <Star size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.workshop.a1.recommendedBadge} ({analyse.secteur}) : {recommendedFw.map(fid => FRAMEWORK_META[fid].nom).join(', ')}
              </p>
            )}
            {recommendedFw.includes('HDS') && showsHdsCaveat(analyse?.sousSecteur) && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-sm p-2 mb-3">
                ℹ️ {t.workshop.a1.hdsNote}
              </p>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
              {visibleFw.map(fid => {
                const m = FRAMEWORK_META[fid]
                const selected = referentielMesures === fid
                const isReco = recommendedFw.includes(fid)
                return (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => setReferentielMesures(fid)}
                    className={`relative text-left p-3 rounded-xl border-2 transition-all ${
                      selected
                        ? 'border-indigo-500 bg-indigo-50 shadow-xs'
                        : isReco
                          ? 'border-indigo-200 hover:border-indigo-300 bg-white'
                          : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    {isReco && !selected && (
                      <span className="absolute top-1.5 right-1.5 text-[10px] font-semibold text-indigo-700" title={t.workshop.a1.recommendedBadge}><Star size={18} aria-hidden="true" /></span>
                    )}
                    <div className="text-lg mb-0.5">{m.icon}</div>
                    <div className={`text-xs font-semibold leading-tight ${selected ? 'text-indigo-800' : 'text-gray-800'}`}>
                      {m.nom}
                    </div>
                    {m.version && (
                      <div className="text-xs text-gray-500 mt-0.5">{m.version}</div>
                    )}
                    <div className="text-xs text-gray-500 mt-1 leading-tight hidden sm:block">{m.cible}</div>
                  </button>
                )
              })}
            </div>
            {/* Afficher tous / seulement les référentiels du secteur */}
            {(filterFw && hiddenFwCount > 0) ? (
              <button
                type="button"
                onClick={() => setShowAllFw(true)}
                className="text-xs text-indigo-600 hover:text-indigo-800 underline mb-4"
              >
                {t.workshop.a1.showAllFrameworks} ({hiddenFwCount})
              </button>
            ) : (!!analyse?.secteur && recommendedFw.length > 0 && showAllFw) ? (
              <button
                type="button"
                onClick={() => setShowAllFw(false)}
                className="text-xs text-indigo-600 hover:text-indigo-800 underline mb-4"
              >
                {t.workshop.a1.showRecommendedFrameworks}
              </button>
            ) : <div className="mb-4" />}

            {/* Custom controls management */}
            {referentielMesures === 'CUSTOM' && (
              <div className="border border-dashed border-gray-300 rounded-xl p-4 mt-2 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-gray-700">{t.workshop.a1.customTitle} ({customControles.length})</h4>
                </div>

                {/* Existing controls */}
                {customControles.length > 0 && (
                  <div className="space-y-1">
                    {customControles.map((c, i) => (
                      <div key={i} className="flex items-start gap-2 p-2 bg-gray-50 rounded-lg">
                        <span className="text-xs font-mono font-semibold text-indigo-700 w-16 shrink-0">{c.ref}</span>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium text-gray-800">{c.nom}</div>
                          {c.description && (
                            <div className="text-xs text-gray-500 line-clamp-1">{c.description}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={t.workshop.a1.customDeleteAriaLabel}
                          onClick={() => setCustomControles(prev => prev.filter((_, j) => j !== i))}
                          className="text-gray-500 hover:text-red-500 shrink-0 text-sm"
                        >✕</button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Add custom control */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={newCustom.ref}
                    onChange={e => setNewCustom(p => ({ ...p, ref: e.target.value }))}
                    className="input text-sm"
                    placeholder={t.workshop.a1.customRefPh}
                  />
                  <input
                    value={newCustom.nom}
                    onChange={e => setNewCustom(p => ({ ...p, nom: e.target.value }))}
                    className="input text-sm"
                    placeholder={t.workshop.a1.customNamePh}
                  />
                  <input
                    value={newCustom.description}
                    onChange={e => setNewCustom(p => ({ ...p, description: e.target.value }))}
                    className="input text-sm sm:col-span-1"
                    placeholder={t.workshop.a1.customDescPh}
                  />
                  <select
                    value={newCustom.type}
                    onChange={e => setNewCustom(p => ({ ...p, type: e.target.value as FrameworkControl['type'] }))}
                    className="input text-sm"
                  >
                    <option value="ORGANISATIONNELLE">{t.workshop.a1.customTypeOrga}</option>
                    <option value="TECHNOLOGIQUE">{t.workshop.a1.customTypeTech}</option>
                    <option value="PHYSIQUE">{t.workshop.a1.customTypePhys}</option>
                    <option value="HUMAINE">{t.workshop.a1.customTypeHum}</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={!newCustom.ref.trim() || !newCustom.nom.trim()}
                  onClick={() => {
                    if (!newCustom.ref.trim() || !newCustom.nom.trim()) return
                    setCustomControles(prev => [...prev, { ...newCustom, categorie: 'CUSTOM' }])
                    setNewCustom({ ref: '', nom: '', description: '', type: 'ORGANISATIONNELLE' })
                  }}
                  className="btn-secondary text-sm py-1.5 disabled:opacity-40"
                >
                  {t.workshop.a1.customAddBtn}
                </button>
              </div>
            )}
          </div>

          {/* ── Choix de portée : reprendre le socle org OU conformité propre à l'analyse ── */}
          {conformiteActive && orgConformiteOrgScoped && (
            <div className="card p-4 mb-4">
              <p className="text-sm font-medium text-gray-800 mb-1">{t.workshop.a1.conformiteChoixTitle}</p>
              <p className="text-xs text-gray-500 mb-2">{t.workshop.a1.conformiteChoixHint}</p>
              <div className="flex flex-col gap-1.5">
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="radio" name="conformitePortee" checked={conformitePortee !== 'ANALYSE'} disabled={savingPortee}
                    onChange={() => saveConformitePortee('')} />
                  {t.workshop.a1.conformiteChoixOrg}
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="radio" name="conformitePortee" checked={conformitePortee === 'ANALYSE'} disabled={savingPortee}
                    onChange={() => saveConformitePortee('ANALYSE')} />
                  {t.workshop.a1.conformiteChoixAnalyse}
                </label>
              </div>
            </div>
          )}

          {/* ── Grille de conformité au référentiel (fonctionnalité optionnelle) ── */}
          {conformiteActive && conformiteInherited && (conformiteLevel === 'ORGANISATION' || conformiteLevel === 'ENTITE') && (
            <div id="socle-conformite" className="card p-5 border-l-4 border-l-indigo-400 bg-indigo-50/40 scroll-mt-24">
              <h3 className="font-semibold text-gray-800 mb-1"><Building2 size={18} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.workshop.a1.conformiteOrgTitle}</h3>
              <p className="text-sm text-gray-600">
                {t.workshop.a1.conformiteOrgText.replace('{org}', conformiteSourceNom ?? '—')}
              </p>
            </div>
          )}
          {conformiteActive && conformiteInherited && conformiteLevel !== 'ORGANISATION' && conformiteLevel !== 'ENTITE' && (
            <div id="socle-conformite" className="card p-5 border-l-4 border-l-indigo-400 bg-indigo-50/40 scroll-mt-24">
              <h3 className="font-semibold text-gray-800 mb-1"><Link2 size={18} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.workshop.a1.conformiteInheritedTitle}</h3>
              <p className="text-sm text-gray-600">
                {t.workshop.a1.conformiteInheritedText.replace('{socle}', conformiteSourceNom ?? '—')}
              </p>
              {conformiteSourceId && (
                <Link href={`/analyses/${conformiteSourceId}/atelier/1#socle-conformite`} className="text-sm text-ebios-600 hover:text-ebios-800 hover:underline mt-2 inline-block">
                  {t.workshop.a1.conformiteInheritedLink} →
                </Link>
              )}
            </div>
          )}
          {conformiteActive && !conformiteInherited && (
            <div id="socle-conformite" className="card p-5 scroll-mt-24">
              <ConformiteGrid
                controles={getFrameworkControles(referentielMesures, customControles, locale)}
                entries={socleSecurite}
                onChange={setSocleSecurite}
                derogationCtx={{ analyseId, referentiel: referentielMesures }}
              />
            </div>
          )}

          {/* ── Socle de sécurité existant ───────────────────────────────── */}
          <div className="card p-5">
            <h3 className="font-semibold text-gray-800 mb-3">{t.workshop.a1.socleTitle}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
              {(orgReferentiels ?? REFERENTIELS_SECURITE).map(r => {
                const selected = referentiels.some(x => x.nom === r.nom)
                return (
                  <button
                    key={r.nom}
                    onClick={() => toggleReferentiel(r.nom, (r as { code?: string | null }).code ?? null)}
                    className={`text-left p-3 border rounded-lg transition-colors ${
                      selected ? 'border-ebios-500 bg-ebios-50' : 'border-gray-200 hover:border-ebios-300 hover:bg-ebios-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`w-4 h-4 rounded border flex items-center justify-center text-xs ${
                        selected ? 'bg-ebios-600 border-ebios-600 text-white' : 'border-gray-400'
                      }`}>{selected ? '✓' : ''}</span>
                      <div>
                        <div className="text-sm font-medium text-gray-800">{r.nom}</div>
                        <div className="text-xs text-gray-500">{r.description}</div>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>

            {referentiels.length > 0 && (
              <div className="space-y-2 mt-4">
                <h4 className="text-sm font-medium text-gray-700">{t.workshop.a1.socleSelectedTitle}</h4>
                <p className="text-xs text-gray-500 -mt-1">{t.workshop.a1.socleEtatHint}</p>
                {referentiels.map(r => {
                  const etat = etatSocleFromEntry(r)
                  return (
                    <div key={r.nom} className="flex gap-3 items-center p-3 bg-gray-50 rounded-lg flex-wrap">
                      <span className="flex items-center gap-2 text-sm font-medium text-gray-700 w-40 shrink-0">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${ETAT_SOCLE_STYLE[etat].dot}`} aria-hidden />
                        {r.nom}
                      </span>
                      {/* Indicateur d'état d'application (vert / orange / rouge) — EXI_M1_20 */}
                      <div className="flex gap-1 shrink-0" role="group" aria-label={t.workshop.a1.socleEtatLabel}>
                        {ETATS_SOCLE.map(e => {
                          const on = etat === e
                          return (
                            <button
                              key={e}
                              type="button"
                              onClick={() => setEtatReferentiel(r.nom, e)}
                              aria-pressed={on}
                              className={`text-xs px-2 py-1 rounded-full border transition-colors ${on ? ETAT_SOCLE_STYLE[e].active : ETAT_SOCLE_STYLE[e].idle}`}
                            >
                              {t.workshop.a1.socleEtat[e]}
                            </button>
                          )
                        })}
                      </div>
                      <input
                        value={r.ecarts || ''}
                        onChange={e => setReferentiels(prev => prev.map(x => x.nom === r.nom ? { ...x, ecarts: e.target.value } : x))}
                        className="input text-sm flex-1 min-w-32"
                        placeholder={t.workshop.a1.socleGapPh}
                      />
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <button onClick={save} disabled={saving} className="btn-primary w-full text-base py-3">
            {saving ? t.workshop.saving : t.workshop.saveNext}
          </button>
        </div>
      )}
      </ZoneEdition>

      {pendingDelete && (
        <ConfirmDialog
          message={pendingDelete.msg}
          onConfirm={() => { pendingDelete.action(); setPendingDelete(null) }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
      {pendingProceed && (
        <ConfirmDialog
          title={t.workshop.a1.proceedWarnTitle}
          message={t.workshop.a1.proceedWarnMsg}
          confirmLabel={t.workshop.a1.proceedAnyway}
          icon={<AlertTriangle size={22} className="text-amber-500" aria-hidden="true" />}
          variant="warning"
          onConfirm={() => { setPendingProceed(false); doSave() }}
          onCancel={() => setPendingProceed(false)}
        />
      )}
    </div>
  )
}
