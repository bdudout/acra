'use client'

// ─── Gestion des incidents ────────────────────────────────────────────────────
//
// Registre des incidents : saisie, taxonomie, transitions de statut gardées
// (lib/incident), détection de doublons (lib/incident-dedup). Colonnes triables
// et filtrables « façon tableur » via ColumnMenu (lib/table-sort + table-filter).
// Un incident peut être promu en plan d'action (cf. TraitementPopover / conformité).
// Liste paginée côté serveur (lot V1) : filtres, tri, recherche et page dans l'URL (lib/use-liste-paginee),
// exécutés par GET /api/incidents?page= (lib/incidents-liste) ; tuiles calculées sur tous les incidents.

import QualiteDonnee from '@/components/QualiteDonnee'
import type { BlocageDemandeValidation } from '@/lib/qualite-demande'
import { AlertTriangle, ClipboardCheck, Copy, Download, FileSpreadsheet, FileText, Info, Landmark, Link2, Plus, Scale, Settings, Trash2, Upload, X, type LucideIcon } from 'lucide-react'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from '@/lib/i18n/context'
import { useModalA11y } from '@/lib/use-modal-a11y'
import { apiErrorMessage } from '@/lib/api-error'
import { taxonomieLabel, type TaxonomieNode } from '@/lib/taxonomie'
import { INCIDENT_STATUTS, transitionAutorisee, type IncidentStatut } from '@/lib/incident'
import ColumnMenu from '@/components/ColumnMenu'
import { nextSort, type SortState, type SortDir } from '@/lib/table-sort'
import { toggleColumnValue, onlyColumnValue, clearColumnFilter, type ColumnFilters } from '@/lib/table-filter'
import { findIncidentDuplicates, type IncidentDedupItem } from '@/lib/incident-dedup'
import { todayInputDate } from '@/lib/form-defaults'
import AutocompleteInput from '@/components/AutocompleteInput'
import { useListePaginee } from '@/lib/use-liste-paginee'
import Pagination from '@/components/Pagination'
import type { MetaPagination } from '@/lib/pagination'
import { PREFIXE_COLONNE, lireFiltreColonne, ecrireFiltreColonne, libellesColonne, libellesDepuisCles, clesDepuisLibelles } from '@/lib/liste-colonnes'
import { COLONNES_INCIDENTS, STATUT_OUVERTS, lireStatut, type SyntheseIncidents } from '@/lib/incidents-liste'
import ChampsPersonnalisesFields from '@/components/ChampsPersonnalisesFields'
import { usePersonnalisationChamps } from '@/components/usePersonnalisationChamps'
import type { ChampsValeurs } from '@/lib/champs-perso'
import IncidentAnalysePanel, { type AnalyseValue } from '@/components/IncidentAnalysePanel'
import NotificationsPanel, { type HorlogeRegimeJson } from '@/components/NotificationsPanel'
import DeclarationModal from '@/components/DeclarationModal'
import FenetreModale from '@/components/FenetreModale'
import EnTetePage from '@/components/ui/EnTetePage'
import MenuActions from '@/components/ui/MenuActions'
import SectionRepliable from '@/components/ui/SectionRepliable'
import VoletSaisie from '@/components/VoletSaisie'
import IncidentTypePicker from '@/components/IncidentTypePicker'
import { incidentTypeByKey } from '@/lib/incident-types-catalogue'
import PertesEditor from '@/components/PertesEditor'
import RisquesRegistrePicker from '@/components/RisquesRegistrePicker'
import IncidentsConfigEditor from '@/components/IncidentsConfigEditor'
import type { IncidentsConfig, IncidentsConfigRaw } from '@/lib/incidents-config'
import type { LignePerte, LigneRecuperation } from '@/lib/pertes'
import FiltreEntite from '@/components/FiltreEntite'
import { useReferentielEntites } from '@/lib/use-referentiel-entites'
import Illustration from '@/components/ui/Illustration'

interface Incident {
  id: string; intitule: string; description: string | null
  dateSurvenance: string | null; dateDetection: string | null
  taxonomieCode: string | null; processusId: string | null; processusNom: string | null
  entite: string | null; entiteId?: string | null; impactEstime: number | null
  montantBrut: number | null; recuperations: number | null; perteNette: number | null
  delaiDetection: number | null
  riskItemId: string | null; riskItemIntitule: string | null
  /** Risques du registre associés (plusieurs). */
  risques?: { id: string; intitule: string }[]
  statut: string; createdAt: string
  /** Qualité de la donnée golden (lot G2c-3). */
  statutQualite?: string; contestee?: boolean
  /** Audit UX B1 : demande de validation en attente et motif de masquage de la demande (API de liste). */
  validationEnAttente?: boolean; blocageDemande?: BlocageDemandeValidation | null
  doraReporting?: DoraReporting
  doublons?: { id: string; intitule: string; statut: string; score: number }[]
  // Lot L1
  typeEvenement?: string | null; quasiIncident?: boolean; champs?: ChampsValeurs; catalogueKey?: string | null
  causeRacine?: string | null; causeDetail?: string | null; leconsApprises?: string | null
  chronologie?: AnalyseValue['chronologie']; impactsNonFinanciers?: AnalyseValue['impactsNonFinanciers']; allocations?: AnalyseValue['allocations']
  attributs?: { significatif?: boolean; donneesPersonnelles?: boolean; contractuel?: boolean; regimes?: string[] }
  pertes?: LignePerte[]; recuperationsLignes?: LigneRecuperation[]; dateReglement?: string | null
  l1?: { horloges: HorlogeRegimeJson[]; nbEnRetard: number; totaux: { net: number | null }; seuils: { collectee: boolean; grandePerte: boolean } }
}
interface DoraReporting {
  classe: 'MAJEUR' | 'SIGNIFICATIF' | 'MINEUR'
  echeances: { phase: string; echeance: string | null; statut: string; soumiseLe: string | null }[]
  synthese: { applicable: boolean; prochaineEcheance: string | null; enRetard: number; soumises: number }
  aReevaluer?: boolean
}
type Proc = { id: string; nom: string }
type Risk = { id: string; intitule: string }

// Formulaire de DÉCLARATION : volontairement court (« 2 minutes »).
type DeclForm = {
  intitule: string; description: string; dateSurvenance: string; dateDetection: string
  processusId: string; entite: string; impactEstime: string
  typeEvenement: string; quasiIncident: boolean; significatif: boolean; donneesPersonnelles: boolean; contractuel: boolean
  champs: ChampsValeurs
  catalogueKey: string
}
const EMPTY_DECL: DeclForm = { intitule: '', description: '', dateSurvenance: '', dateDetection: '', processusId: '', entite: '', impactEstime: '', typeEvenement: '', quasiIncident: false, significatif: false, donneesPersonnelles: false, contractuel: false, catalogueKey: '', champs: {} }
// Formulaire de déclaration vierge : dates de survenance et détection = aujourd'hui
// par défaut (l'incident vient en général d'être constaté). Modifiables.
function emptyDecl(): DeclForm {
  return { ...EMPTY_DECL, dateSurvenance: todayInputDate(), dateDetection: todayInputDate() }
}

// Formulaire de QUALIFICATION (2ᵉ ligne) : taxonomie, pertes, rattachement.
type QualForm = {
  taxonomieCode: string; riskItemIds: string[]; statut: string; clotureCommentaire: string
  typeEvenement: string; quasiIncident: boolean; significatif: boolean; donneesPersonnelles: boolean; contractuel: boolean; dateReglement: string
  champs: ChampsValeurs
}
const EMPTY_QUAL: QualForm = { taxonomieCode: '', riskItemIds: [], statut: 'QUALIFIE', clotureCommentaire: '', typeEvenement: '', quasiIncident: false, significatif: false, donneesPersonnelles: false, contractuel: false, dateReglement: '', champs: {} }

const STATUT_BADGE: Record<string, string> = {
  DECLARE: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  QUALIFIE: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  CLOTURE: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  REJETE: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
}

export default function IncidentsManager({ canQualify, canConfigure = false, reglementaireActive = false, peutDemanderQualite = false }: {
  canQualify: boolean; canConfigure?: boolean
  /** Droit de demander la validation qualité (rôle effectif ≠ LECTEUR, lot G2c-3). */
  peutDemanderQualite?: boolean
  /** Module Réglementaire actif : la fenêtre Déclaration renvoie vers l'évaluation DORA du registre (n° 46). */
  reglementaireActive?: boolean
}) {
  const { t, locale } = useTranslation()
  const n = t.incidents
  const liste = useListePaginee<{ incidents: Incident[]; config?: IncidentsConfig; pagination?: MetaPagination; synthese?: SyntheseIncidents }>('/api/incidents')
  // n° 43 : un incident qualifié est mis à jour tout de suite dans la liste (réponse du PATCH), sans attendre
  // le rechargement ; ces mises à jour locales sont effacées dès que les données rechargées arrivent.
  const [majLocales, setMajLocales] = useState<Record<string, Partial<Incident>>>({})
  useEffect(() => { setMajLocales({}) }, [liste.data])
  const incidents = useMemo(() => (liste.data?.incidents ?? []).map(i => (majLocales[i.id] ? { ...i, ...majLocales[i.id] } : i)), [liste.data, majLocales])
  const synthese = liste.data?.synthese ?? null
  const loading = liste.loading && !liste.data
  // Aucun incident dans l'organisation (tous filtres confondus) : barre d'outils allégée (A4).
  const aucunIncident = synthese?.total === 0
  // Filtre par statut piloté par l'URL (deep-link pilotage : ?statut=DECLARE), appliqué par le serveur.
  const filtreStatut = lireStatut(liste.param('statut'))
  const setFiltreStatut = (v: string) => liste.definir({ statut: v || null })
  // Tri des colonnes : dans l'URL (tri, ordre), exécuté par le serveur.
  const triUrl = liste.param('tri')
  const sort: SortState | null = triUrl && triUrl !== 'defaut' ? { key: triUrl, dir: liste.param('ordre') === 'desc' ? 'desc' : 'asc' } : null
  const setSort = (s: SortState | null) => liste.definir({ tri: s?.key ?? null, ordre: s?.dir ?? null })
  const onSort = (key: string) => setSort(nextSort(sort, key))
  const onSortDir = (key: string, dir: SortDir) => setSort({ key, dir })
  // Filtre par entité du référentiel (lot E5) : lien ou texte libre identique, sous-entités incluses par défaut (URL : entite, sousEntites=0).
  const entitesRef = useReferentielEntites()
  const filtreEntite = { id: liste.param('entite'), sous: liste.param('sousEntites') !== '0' }
  const setFiltreEntite = (f: { id: string; sous: boolean }) => liste.definir({ entite: f.id || null, sousEntites: f.sous ? null : '0' })
  const [taxo, setTaxo] = useState<TaxonomieNode[]>([])
  const [procs, setProcs] = useState<Proc[]>([])
  const [risks, setRisks] = useState<Risk[]>([])
  // Incidents existants (liste légère) : doublons probables pendant la saisie d'une déclaration.
  const [dedupBase, setDedupBase] = useState<IncidentDedupItem[]>([])
  const [decl, setDecl] = useState<DeclForm>(emptyDecl)
  const [showDecl, setShowDecl] = useState(false)
  // Formulaire « Déclarer » (panneau non modal) : Échap le ferme comme « Annuler », focus initial dans le panneau.
  // Le bouton « Déclarer » est retiré pendant la saisie : à la fermeture, le focus revient sur le bouton ré-affiché.
  const declarerRef = useRef<HTMLButtonElement>(null)
  const focusRetourDecl = useRef(false)
  function fermerDeclaration() { focusRetourDecl.current = true; setShowDecl(false); setError(null) }
  useEffect(() => { if (!showDecl && focusRetourDecl.current) { focusRetourDecl.current = false; declarerRef.current?.focus() } }, [showDecl])
  const { dialogProps: declDialogProps } = useModalA11y<HTMLDivElement>({ onClose: fermerDeclaration, active: showDecl, modal: false })
  const [qualId, setQualId] = useState<string | null>(null)
  // Association d'un incident à des risques du registre (action dédiée, sans requalifier).
  const [assocId, setAssocId] = useState<string | null>(null)
  const [assocIds, setAssocIds] = useState<string[]>([])
  const [qual, setQual] = useState<QualForm>(EMPTY_QUAL)
  const [qualPertes, setQualPertes] = useState<{ pertes: LignePerte[]; recups: LigneRecuperation[] }>({ pertes: [], recups: [] })
  const cfg: IncidentsConfig | null = liste.data?.config ?? null
  const [showConfig, setShowConfig] = useState(false)
  // Lien direct (préparation NIS 2) : la configuration s'ouvre et vient sous les yeux.
  useEffect(() => { if (canConfigure && window.location.hash === '#configuration-incidents') setShowConfig(true) }, [canConfigure])
  const ancreConfig = useCallback((el: HTMLDivElement | null) => { if (el && window.location.hash === '#configuration-incidents') el.scrollIntoView?.({ block: 'start' }) }, [])
  const [configMsg, setConfigMsg] = useState<string | null>(null)
  const [notifId, setNotifId] = useState<string | null>(null)
  const [declId, setDeclId] = useState<string | null>(null)
  const defsChamps = usePersonnalisationChamps('incident')
  const [analyse, setAnalyse] = useState<AnalyseValue>({ causeRacine: '', causeDetail: '', leconsApprises: '', chronologie: [], impactsNonFinanciers: [], allocations: [] })
  // Valeurs à l'ouverture du volet : une saisie non enregistrée demande confirmation avant fermeture.
  const [qualInitiale, setQualInitiale] = useState('')
  const [importMsg, setImportMsg] = useState<string | null>(null)
  // Champs de fichier de l'import et du rapprochement, ouverts depuis le menu « Plus d'actions ».
  const importRef = useRef<HTMLInputElement>(null)
  const rapproRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [doraDetailId, setDoraDetailId] = useState<string | null>(null)

  const tr = useMemo(() => (key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], t) as string ?? '', [t])
  const taxoLabel = (code: string | null) => {
    if (!code) return '—'
    const node = taxo.find(x => x.code === code)
    return node ? taxonomieLabel(node, tr) : code
  }
  const devise = cfg?.deviseReference ?? 'EUR'
  const euros = (v: number | null) =>
    v == null ? '—' : new Intl.NumberFormat(locale, { style: 'currency', currency: devise, maximumFractionDigits: 0 }).format(v)

  // Cellule « Déclaration DORA » (art. 19) : signal compact + accès au détail des
  // trois phases par incident majeur.
  function doraCell(i: Incident) {
    const d = i.doraReporting
    // Horodaté « majeur » ou notifié, mais plus majeur selon le RTS (UE) 2024/1772 : reste visible, à réévaluer.
    if (d?.aReevaluer) return (
      <button onClick={() => { setError(null); setDoraDetailId(i.id) }} title={t.reglementaire.aReevaluerAide}
        className="text-sm px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 whitespace-nowrap hover:underline focus:underline">
        {t.reglementaire.aReevaluer}
      </button>
    )
    if (!d || !d.synthese.applicable) return <span className="text-gray-600">—</span>
    let chip
    if (d.synthese.enRetard > 0) chip = (
      <span className="text-sm px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300 whitespace-nowrap">
        <AlertTriangle size={14} className="mr-1 inline align-[-0.15em]" aria-hidden="true" />{d.synthese.enRetard} {n.doraEnRetard}
      </span>
    )
    else if (d.synthese.prochaineEcheance) chip = (
      <span className="text-sm text-gray-600 whitespace-nowrap">
        {n.doraEcheance} : {new Date(d.synthese.prochaineEcheance).toLocaleDateString(locale)}
      </span>
    )
    else chip = (
      <span className="text-sm px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300 whitespace-nowrap">
        {n.doraDeclare}
      </span>
    )
    return (
      <button onClick={() => { setError(null); setDoraDetailId(i.id) }} className="min-h-6 text-left hover:underline focus:underline pointer-coarse:min-h-11" title={n.doraDetailTitle}>
        {chip}
      </button>
    )
  }

  const DORA_PHASE_LABEL: Record<string, string> = {
    INITIALE: n.doraPhaseInitiale, INTERMEDIAIRE: n.doraPhaseIntermediaire, FINALE: n.doraPhaseFinale,
  }
  const DORA_STATUT_BADGE: Record<string, string> = {
    SOUMIS: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
    EN_RETARD: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
    A_FAIRE: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    INAPPLICABLE: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
  }
  const DORA_PHASE_FIELD: Record<string, 'doraInitialeSoumiseLe' | 'doraIntermediaireSoumiseLe' | 'doraFinaleSoumiseLe'> = {
    INITIALE: 'doraInitialeSoumiseLe', INTERMEDIAIRE: 'doraIntermediaireSoumiseLe', FINALE: 'doraFinaleSoumiseLe',
  }

  // Référentiels (une fois) : taxonomie, processus, risques du registre (menu léger) ; la liste suit la pagination.
  useEffect(() => {
    void Promise.all([
      fetch('/api/taxonomie').then(x => x.ok ? x.json() : { taxonomie: [] }),
      fetch('/api/processus').then(x => x.ok ? x.json() : { processus: [] }),
      fetch('/api/risk-items?vue=options').then(x => x.ok ? x.json() : { risks: [] }),
    ]).then(([tt, pp, rr]) => {
      setTaxo(tt.taxonomie ?? []); setProcs(pp.processus ?? [])
      setRisks((rr.risks ?? []).map((r: Risk) => ({ id: r.id, intitule: r.intitule })))
    })
  }, [])
  // Liste légère des incidents chargée à l'ouverture du formulaire de déclaration (détection de doublons).
  useEffect(() => {
    if (!showDecl) return
    let actif = true
    fetch('/api/incidents?vue=options').then(x => x.ok ? x.json() : { incidents: [] })
      .then((d: { incidents?: IncidentDedupItem[] }) => { if (actif) setDedupBase(d.incidents ?? []) }).catch(() => {})
    return () => { actif = false }
  }, [showDecl])
  const reload = liste.recharger

  function err(code: string) { return (n.errors as Record<string, string>)[code] ?? (n.l1b.errors as Record<string, string>)[code] ?? (t.personnalisation.errors as Record<string, string>)[code] ?? apiErrorMessage(code, t, code) }

  async function declarer() {
    if (!decl.intitule.trim()) { setError(err('intitule_requis')); return }
    setBusy(true); setError(null)
    const res = await fetch('/api/incidents', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intitule: decl.intitule, description: decl.description || null,
        dateSurvenance: decl.dateSurvenance || null, dateDetection: decl.dateDetection || null,
        processusId: decl.processusId || null, entite: decl.entite || null,
        impactEstime: decl.impactEstime || null,
        // Le type d'un incident type n'est envoyé que s'il est actif au catalogue de l'organisation (sinon : non renseigné, jamais une erreur).
        typeEvenement: decl.typeEvenement && (!cfg || cfg.typesEvenement.some(x => x.code === decl.typeEvenement && x.actif)) ? decl.typeEvenement : null,
        quasiIncident: decl.quasiIncident, champs: decl.champs,
        ...(decl.catalogueKey ? { catalogueKey: decl.catalogueKey, causeRacine: incidentTypeByKey(decl.catalogueKey)?.causeRacine } : {}),
        attributs: { significatif: decl.significatif, donneesPersonnelles: decl.donneesPersonnelles, contractuel: decl.contractuel },
      }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    setDecl(emptyDecl()); setShowDecl(false); reload()
  }

  function startQual(i: Incident) {
    setQualId(i.id); setError(null)
    const a = i.attributs ?? {}
    const form: QualForm = {
      taxonomieCode: i.taxonomieCode ?? '', riskItemIds: (i.risques ?? []).map(r => r.id),
      statut: i.statut === 'DECLARE' ? 'QUALIFIE' : i.statut, clotureCommentaire: '',
      typeEvenement: i.typeEvenement ?? '', quasiIncident: !!i.quasiIncident,
      significatif: !!a.significatif, donneesPersonnelles: !!a.donneesPersonnelles, contractuel: !!a.contractuel,
      dateReglement: i.dateReglement ? i.dateReglement.slice(0, 10) : '', champs: i.champs ?? {},
    }
    setQual(form)
    // Lignes existantes ; à défaut, on amorce avec les agrégats historiques (montant brut / récupérations).
    const ref = cfg?.deviseReference ?? 'EUR'
    const pertes = i.pertes && i.pertes.length ? i.pertes : (i.montantBrut ? [{ type: 'PERTE_DIRECTE', montant: i.montantBrut, devise: ref, statut: 'ESTIME' as const }] : [])
    const recups = i.recuperationsLignes && i.recuperationsLignes.length ? i.recuperationsLignes : (i.recuperations ? [{ type: 'AUTRE', montant: i.recuperations, devise: ref }] : [])
    setQualPertes({ pertes, recups })
    const analyseInitiale: AnalyseValue = { causeRacine: i.causeRacine ?? '', causeDetail: i.causeDetail ?? '', leconsApprises: i.leconsApprises ?? '', chronologie: i.chronologie ?? [], impactsNonFinanciers: i.impactsNonFinanciers ?? [], allocations: i.allocations ?? [] }
    setAnalyse(analyseInitiale)
    setQualInitiale(JSON.stringify([form, { pertes, recups }, analyseInitiale]))
  }

  async function enregistrerQual(i: Incident) {
    setBusy(true); setError(null)
    const res = await fetch(`/api/incidents/${i.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intitule: i.intitule, description: i.description,
        dateSurvenance: i.dateSurvenance, dateDetection: i.dateDetection,
        processusId: i.processusId, entite: i.entite, impactEstime: i.impactEstime,
        taxonomieCode: qual.taxonomieCode || null,
        pertes: qualPertes.pertes, recuperationsLignes: qualPertes.recups,
        typeEvenement: qual.typeEvenement || null, quasiIncident: qual.quasiIncident, dateReglement: qual.dateReglement || null, champs: qual.champs,
        causeRacine: analyse.causeRacine || null, causeDetail: analyse.causeDetail || null, leconsApprises: analyse.leconsApprises || null,
        chronologie: analyse.chronologie.map(e => ({ ...e, date: e.date.length === 16 ? `${e.date}:00Z` : e.date })), impactsNonFinanciers: analyse.impactsNonFinanciers, allocations: analyse.allocations.filter(a => a.entite.trim()),
        // Les régimes ajoutés à la main (modale « Déclaration ») ne sont pas édités ici : on les renvoie tels quels (K2).
        attributs: { ...(i.attributs?.regimes ? { regimes: i.attributs.regimes } : {}), significatif: qual.significatif, donneesPersonnelles: qual.donneesPersonnelles, contractuel: qual.contractuel },
        riskItemIds: qual.riskItemIds, statut: qual.statut,
        clotureCommentaire: qual.clotureCommentaire || null,
      }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    if (typeof data?.id === 'string') setMajLocales(m => ({ ...m, [data.id]: data as Partial<Incident> }))
    setQualId(null); reload()
  }

  // Rapprochement LDC ↔ comptabilité (B-PER-6) : lecture seule, écarts listés.
  async function rapprocherCompta(file: File) {
    setBusy(true); setError(null); setImportMsg(null)
    const csv = await file.text()
    const res = await fetch('/api/incidents/rapprochement', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv }) })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    const montant = (v: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(v)
    const s = data.synthese as { ok: number; ecarts: number; absentsLdc: number; absentsCompta: number; ecartTotal: number }
    const ecarts = (data.lignes as { reference: string; ldc: number; compta: number; statut: string }[]).filter(l => l.statut !== 'OK').slice(0, 5)
      .map(l => n.l1b.rapproEcart.replace('{r}', l.reference).replace('{ldc}', montant(l.ldc)).replace('{compta}', montant(l.compta))).join(' · ')
    const erreurs = (data.erreurs as { ligne: number; error: string }[]).slice(0, 3).map(x => n.l1b.rapproLigne.replace('{l}', String(x.ligne)).replace('{e}', err(x.error))).join(' · ')
    setImportMsg([n.l1b.rapproResultat.replace('{ok}', String(s.ok)).replace('{e}', String(s.ecarts)).replace('{l}', String(s.absentsLdc)).replace('{c}', String(s.absentsCompta)).replace('{t}', montant(s.ecartTotal)), ecarts, erreurs].filter(Boolean).join(' '))
  }

  // Import CSV (historique, export SIEM/ITSM) : 2ᵉ ligne ; résultat par ligne.
  async function importerCsv(file: File) {
    setBusy(true); setError(null); setImportMsg(null)
    const csv = await file.text()
    const res = await fetch('/api/incidents/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv }) })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    const detail = (data.erreurs as { ligne: number; error: string }[]).slice(0, 5).map(x => n.l1b.importLigne.replace('{l}', String(x.ligne)).replace('{e}', err(x.error))).join(' · ')
    setImportMsg(`${n.l1b.importResultat.replace('{n}', String(data.crees)).replace('{e}', String(data.erreurs.length))}${data.tronque ? ` ${n.l1b.importTronque}` : ''}${detail ? ` ${detail}` : ''}`)
    reload()
  }

  // Export LDC (le périmètre = tous les incidents de l'organisation active).
  function exportLdc(format: 'csv' | 'xlsx') {
    window.location.href = `/api/incidents/export?format=${format}&lang=${locale}`
  }

  // Export ITS : registre de déclaration des incidents TIC majeurs (DORA art. 19).
  function exportIts() {
    window.location.href = `/api/reglementaire/dora-its`
  }

  // Enregistre un horodatage du workflow DORA (classification majeur ou soumission
  // d'une phase) sur l'incident, puis rafraîchit le détail.
  async function setDoraTimestamp(id: string, field: 'doraClasseMajeurLe' | 'doraInitialeSoumiseLe' | 'doraIntermediaireSoumiseLe' | 'doraFinaleSoumiseLe') {
    setBusy(true); setError(null)
    const res = await fetch(`/api/incidents/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: new Date().toISOString() }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    reload()
  }

  // Notifications réglementaires / contractuelles : marquer / annuler la soumission d'une phase.
  async function marquerNotification(id: string, regime: string, phase: string, reference: string) {
    setBusy(true); setError(null)
    const res = await fetch(`/api/incidents/${id}/notifications`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ regime, phase, ...(reference.trim() ? { reference: reference.trim() } : {}) }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    reload()
  }
  async function annulerNotification(id: string, regime: string, phase: string) {
    setBusy(true); setError(null)
    const res = await fetch(`/api/incidents/${id}/notifications`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ regime, phase }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    reload()
  }
  async function enregistrerConfig(raw: IncidentsConfigRaw) {
    setBusy(true); setConfigMsg(null)
    const res = await fetch('/api/incidents/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(raw) })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setConfigMsg(n.configError.replace('{error}', apiErrorMessage(data.error, t, String(res.status)))); return }
    setConfigMsg(n.configSaved); reload()
  }

  // Promotion d'un incident orphelin en risque du registre (2ᵉ ligne).
  async function associer() {
    if (!assocId) return
    setBusy(true); setError(null)
    const res = await fetch(`/api/incidents/${assocId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ riskItemIds: assocIds }) }).catch(() => null)
    const data = await res?.json().catch(() => ({}))
    setBusy(false)
    if (!res || !res.ok) { setError(err(data?.error ?? 'erreur')); return }
    setAssocId(null); reload()
  }

  async function promouvoir(id: string) {
    setBusy(true); setError(null)
    const res = await fetch(`/api/incidents/${id}/promote`, { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    reload()
  }

  async function supprimer(id: string) {
    if (!confirm(n.confirmDelete)) return
    await fetch(`/api/incidents/${id}`, { method: 'DELETE' }); reload()
  }

  // Filtres de colonnes « façon tableur » : le serveur fournit les clés distinctes (code, nom, intitulés, statut),
  // l'écran en affiche les libellés et place les clés autorisées dans l'URL (col_<colonne>).
  const libelleCol = (col: string) => (cle: string): string => {
    switch (col) {
      case 'category': return taxoLabel(cle || null)
      case 'statut': return (n.statuts as Record<string, string>)[cle] ?? cle
      default: return cle
    }
  }
  const clesCol = (col: string): string[] => synthese?.valeurs[col as (typeof COLONNES_INCIDENTS)[number]] ?? []
  const distinctInc = (col: string) => libellesColonne(clesCol(col), libelleCol(col))
  const colFilters: ColumnFilters = {}
  for (const col of COLONNES_INCIDENTS) {
    const autorises = libellesDepuisCles(lireFiltreColonne(liste.param(PREFIXE_COLONNE + col) || null), libelleCol(col))
    if (autorises) colFilters[col] = autorises
  }
  // Plusieurs bascules dans le même geste (« Aucun ») se cumulent avant que l'URL ne soit relue.
  const filtresEnCours = useRef<ColumnFilters | null>(null)
  const setColFilters = (maj: (f: ColumnFilters) => ColumnFilters) => {
    const suivant = maj(filtresEnCours.current ?? colFilters)
    filtresEnCours.current = suivant
    queueMicrotask(() => { filtresEnCours.current = null })
    liste.definir(Object.fromEntries(COLONNES_INCIDENTS.map(col => [PREFIXE_COLONNE + col, ecrireFiltreColonne(clesDepuisLibelles(clesCol(col), libelleCol(col), suivant[col]))])))
  }
  const visibleIncidents = incidents
  const onColToggle = (key: string, value: string) => setColFilters((f) => toggleColumnValue(f, key, value, distinctInc(key)))
  const onColOnly = (key: string, value: string) => setColFilters((f) => onlyColumnValue(f, key, value))
  const onColClear = (key: string) => setColFilters((f) => clearColumnFilter(f, key))
  const inp = 'px-2 py-1.5 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm'
  // Suggestions d'entités à partir des incidents déjà saisis (org courante).
  const defaultEntite = synthese?.entiteFrequente ?? ''
  const totalPertes = synthese?.perteNetteTotale ?? 0
  const ouverts = synthese?.aQualifier ?? 0

  // Doublons probables du signalement en cours de saisie (avant création) — calculés
  // côté client sur la liste légère des incidents (1 événement = 1 enregistrement).
  const declDoublons = useMemo(() => {
    if (decl.intitule.trim().length < 4) return []
    return findIncidentDuplicates(
      { id: 'nouveau', intitule: decl.intitule, statut: 'DECLARE', dateSurvenance: decl.dateSurvenance || null, dateDetection: decl.dateDetection || null, processusId: decl.processusId || null, entite: decl.entite || null },
      dedupBase,
    ).slice(0, 4)
  }, [decl.intitule, decl.dateSurvenance, decl.dateDetection, decl.processusId, decl.entite, dedupBase])

  return (
    <div>
      {canQualify && <input ref={importRef} type="file" accept=".csv,text/csv" hidden aria-label={n.l1b.importBtn} onChange={e => { const f = e.target.files?.[0]; if (f) importerCsv(f); e.target.value = '' }} />}
      {canQualify && !aucunIncident && <input ref={rapproRef} type="file" accept=".csv,text/csv" hidden aria-label={n.l1b.rapproBtn} onChange={e => { const f = e.target.files?.[0]; if (f) rapprocherCompta(f); e.target.value = '' }} />}
      <EnTetePage titre={n.title} sousTitre={n.subtitle} className="mb-4 sm:flex-wrap lg:flex-nowrap sm:[&>[data-actions]]:justify-start" actions={<>
        {!showDecl && <button ref={declarerRef} onClick={() => { setDecl({ ...emptyDecl(), entite: defaultEntite }); setShowDecl(true) }} className="btn-primary text-sm">{n.declareBtn}</button>}
        {/* A4 (audit UX) : sans aucun incident, rien à exporter ni à rapprocher ; l'import reste proposé, et visible, pour démarrer. */}
        {!aucunIncident && <MenuActions libelle={t.nav.exporter} Icone={Download} actions={[
          { libelle: `LDC — ${t.filtres.csv}`, Icone: FileText, onSelect: () => exportLdc('csv') },
          { libelle: `LDC — ${t.filtres.xlsx}`, Icone: FileSpreadsheet, onSelect: () => exportLdc('xlsx') },
          { libelle: n.doraExportIts, description: n.doraItsHint, Icone: Landmark, onSelect: exportIts },
        ]} />}
        {canQualify && aucunIncident && <button type="button" onClick={() => importRef.current?.click()} title={n.l1b.importHint} className="btn-secondary text-sm">{n.l1b.importBtn}</button>}
        <MenuActions libelle={t.nav.plusActions} actions={[
          canQualify && !aucunIncident && { libelle: n.l1b.importBtn, description: n.l1b.importHint, Icone: Upload, onSelect: () => importRef.current?.click() },
          canQualify && !aucunIncident && { libelle: n.l1b.rapproBtn, description: n.l1b.rapproHint, Icone: Scale, onSelect: () => rapproRef.current?.click() },
          canConfigure && { libelle: n.configBtn, description: n.configHint, Icone: Settings, onSelect: () => { setShowConfig(v => !v); setConfigMsg(null) } },
        ]} />
      </>} />

      {/* Note : qui déclare — ouvert à tous, mais attendu des risk managers / métiers gestion d'incident */}
      <p className="mb-6 flex max-w-4xl items-start gap-2 text-sm text-gray-600">
        <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{n.declareRolesNote}</span>
      </p>

      {/* Échec d'un import, d'un rapprochement, d'une promotion : les panneaux et fenêtres affichent le leur. */}
      {error && !showDecl && !qualId && !assocId && !notifId && !doraDetailId && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {importMsg && <p role="status" className="mb-3 text-sm text-gray-600">{importMsg}</p>}
      {canConfigure && showConfig && cfg && (
        <div id="configuration-incidents" ref={ancreConfig} className="mb-5 scroll-mt-20">
          <IncidentsConfigEditor key={JSON.stringify(cfg)} config={cfg} onSave={enregistrerConfig} busy={busy} />
          {configMsg && <p role="status" className="mt-2 text-sm text-gray-600">{configMsg}</p>}
        </div>
      )}

      {!loading && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <button type="button" onClick={() => setFiltreStatut('')} aria-pressed={!filtreStatut} className="text-left"><Tile label={n.total} value={synthese?.total ?? incidents.length} /></button>
          <button type="button" onClick={() => setFiltreStatut(filtreStatut === 'DECLARE' ? '' : 'DECLARE')} aria-pressed={filtreStatut === 'DECLARE'} className="text-left" title={n.dedup.queueHint}>
            <Tile actif={filtreStatut === 'DECLARE'} label={n.aQualifier} value={ouverts} tone={ouverts > 0 ? 'amber' : undefined} />
          </button>
          <div className="max-sm:col-span-2"><Tile label={n.perteNetteTotale} value={euros(totalPertes)} /></div>
        </div>
      )}

      {/* Déclaration — ouverte à tous les rôles (1ʳᵉ ligne) */}
      {showDecl && (
        <div {...declDialogProps} aria-label={n.declareTitle} className="card p-4 mb-5 space-y-3">
          <h2 className="text-xl font-semibold text-gray-900">{n.declareTitle}</h2>
          <p className="text-sm text-gray-600">{n.declareHint}</p>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <IncidentTypePicker selectedKey={decl.catalogueKey || null}
            onPick={tpl => setDecl(f => ({ ...f, catalogueKey: tpl.catalogueKey, intitule: tpl.intitule, description: tpl.description, typeEvenement: tpl.typeEvenement, donneesPersonnelles: tpl.donneesPersonnelles || f.donneesPersonnelles }))}
            onClear={() => setDecl(f => ({ ...f, catalogueKey: '' }))} />
          <label htmlFor="incident-decl-intitule" className="block text-sm font-medium text-gray-700 dark:text-gray-200">{n.intitulePlaceholder}
            <input id="incident-decl-intitule" value={decl.intitule} onChange={e => setDecl(f => ({ ...f, intitule: e.target.value }))} className={`${inp} w-full mt-1 font-normal`} />
          </label>
          {declDoublons.length > 0 && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
              <p className="font-semibold flex items-center gap-1.5"><Copy size={13} aria-hidden="true" /> {n.dedup.warnTitle}</p>
              <ul className="mt-1 space-y-0.5">
                {declDoublons.map(d => (
                  <li key={d.id}>• {d.intitule} <span className="text-amber-700 dark:text-amber-300">({(n.statuts as Record<string, string>)[d.statut] ?? d.statut})</span></li>
                ))}
              </ul>
              <p className="mt-1 text-amber-700 dark:text-amber-300/80">{n.dedup.warnHint}</p>
            </div>
          )}
          <label htmlFor="incident-decl-description" className="block text-sm font-medium text-gray-700 dark:text-gray-200">{n.descriptionPlaceholder}
            <textarea id="incident-decl-description" value={decl.description} onChange={e => setDecl(f => ({ ...f, description: e.target.value }))} rows={2} className={`${inp} w-full mt-1 font-normal`} />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-sm text-gray-600">{n.dateSurvenance}
              <input type="date" value={decl.dateSurvenance} onChange={e => setDecl(f => ({ ...f, dateSurvenance: e.target.value }))} className={`${inp} w-full mt-1`} />
            </label>
            <label className="text-sm text-gray-600">{n.dateDetection}
              <input type="date" value={decl.dateDetection} onChange={e => setDecl(f => ({ ...f, dateDetection: e.target.value }))} className={`${inp} w-full mt-1`} />
            </label>
            <label className="text-sm text-gray-600">{n.impactEstime}
              <select value={decl.impactEstime} onChange={e => setDecl(f => ({ ...f, impactEstime: e.target.value }))} className={`${inp} w-full mt-1`}>
                <option value="">—</option>
                {[1, 2, 3, 4].map(v => <option key={v} value={v}>{(n.impacts as Record<string, string>)[String(v)] ?? v}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label htmlFor="incident-decl-processus" className="text-sm text-gray-600">{t.a11y.process}
              <select id="incident-decl-processus" value={decl.processusId} onChange={e => setDecl(f => ({ ...f, processusId: e.target.value }))} className={`${inp} w-full mt-1`}>
                <option value="">{n.processNone}</option>
                {procs.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
              </select>
            </label>
            <div className="text-sm text-gray-600">
              <label htmlFor="incident-decl-entite">{t.a11y.entity}</label>
              <AutocompleteInput id="incident-decl-entite" field="entite" lang={locale} value={decl.entite} onChange={v => setDecl(f => ({ ...f, entite: v }))} placeholder={n.entityPlaceholder} className={`${inp} w-full mt-1`} />
            </div>
          </div>
          <L1FieldsBlock v={decl} set={patch => setDecl(f => ({ ...f, ...patch }))} cfg={cfg} n={n} inp={inp} />
          <ChampsPersonnalisesFields defs={defsChamps} values={decl.champs} onChange={v => setDecl(f => ({ ...f, champs: v }))} />
          <div className="flex gap-2">
            <button onClick={declarer} disabled={busy} className="btn-primary text-sm disabled:opacity-50">{n.declare}</button>
            <button onClick={fermerDeclaration} className="btn-secondary text-sm">{n.cancel}</button>
          </div>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <input type="search" value={liste.recherche} onChange={e => liste.setRecherche(e.target.value)} placeholder={t.search} aria-label={t.search} className={`${inp} w-full sm:w-72`} />
        <FiltreEntite entites={entitesRef} valeur={filtreEntite.id} sousEntites={filtreEntite.sous} onChange={(id, sous) => setFiltreEntite({ id, sous })} />
      </div>
      {filtreStatut && (
        <div className="mb-3 flex items-center gap-2 text-sm">
          <span className="px-2 py-0.5 rounded-full bg-ebios-100 text-ebios-800 dark:bg-ebios-500/15 dark:text-ebios-300 font-medium">{filtreStatut === STATUT_OUVERTS ? t.pilotage.incidentsOuverts : (n.statuts as Record<string,string>)[filtreStatut] ?? filtreStatut}</span>
          <button onClick={() => setFiltreStatut('')} className="inline-flex items-center gap-1 text-gray-600 hover:text-gray-800 dark:hover:text-gray-200"><X size={14} /> {t.actions.clearFilters}</button>
        </div>
      )}
      <div className="card lg:overflow-x-auto">
        {liste.loading && liste.data && <p role="status" className="px-4 pt-2 text-sm text-gray-600">{t.pagination.miseAJour}</p>}
        {/* Sous 1024 px, chaque ligne devient une carte ; les en-têtes de tri et de filtre restent au-dessus. */}
        <table role="table" aria-label={n.title} className="block w-full text-sm lg:table">
          <thead role="rowgroup" className="block lg:table-header-group">
            <tr role="row" className="grid grid-cols-2 border-b border-gray-200 text-left text-sm text-gray-600 lg:table-row">
              <ColumnMenu label={n.colIncident} sortKey="incident" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3 max-lg:py-2" />
              <ColumnMenu label={n.colCategory} sortKey="category" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="hidden px-3 py-3 2xl:table-cell"
                values={distinctInc('category')} allowed={colFilters.category} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={n.colProcess} sortKey="process" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="hidden px-3 py-3 2xl:table-cell"
                values={distinctInc('process')} allowed={colFilters.process} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={n.colPerte} sortKey="perte" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} align="right" className="px-4 py-3 text-right max-lg:py-2 max-lg:text-left max-lg:[&>div+div]:left-auto max-lg:[&>div+div]:right-0" />
              <ColumnMenu label={n.colRisque} sortKey="risque" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3 max-lg:py-2"
                values={distinctInc('risque')} allowed={colFilters.risque} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={n.colStatut} sortKey="statut" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3 max-lg:py-2 max-lg:text-left max-lg:[&>div+div]:left-auto max-lg:[&>div+div]:right-0"
                values={distinctInc('statut')} allowed={colFilters.statut} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <th className="hidden px-4 py-3 font-medium normal-case lg:table-cell">{n.colDora}</th>
              <th className="hidden px-4 py-3 font-medium normal-case lg:table-cell">{n.colNotifs}</th>
              {canQualify && <th className="hidden px-4 py-3 lg:table-cell"><span className="sr-only">{n.actionsMenu}</span></th>}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block lg:table-row-group">
            {loading ? <tr><td colSpan={9} className="px-4 py-6 text-gray-600">{t.loading}</td></tr>
              : visibleIncidents.length === 0 ? <tr><td colSpan={9} className="px-4 py-6 text-center text-gray-600"><Illustration id={liste.filtree ? 'V12' : 'V4'} />{n.empty}</td></tr>
              : visibleIncidents.map(i => (
                <tr key={i.id} role="row" className="block border-b border-gray-200 py-3 align-top lg:table-row lg:py-0">
                  <td role="cell" className={`${cellule} lg:min-w-56 lg:max-w-[24rem]`}>
                    <span className="block text-base font-medium text-gray-900 wrap-break-word">{i.intitule}</span>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {i.doublons && i.doublons.length > 0 && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 px-2 py-0.5 text-sm font-medium"
                        title={`${n.dedup.badgeHint} : ${i.doublons.map(d => d.intitule).join(' · ')}`}>
                        <Copy size={12} aria-hidden="true" /> {n.dedup.badge} ({i.doublons.length})
                      </span>
                    )}
                    {i.typeEvenement && <span className="inline-block rounded-full bg-gray-100 dark:bg-gray-700 px-2 py-0.5 text-sm font-medium text-gray-600">{cfg?.typesEvenement.find(x => x.code === i.typeEvenement)?.label ?? (n.typesEvenement as Record<string, string>)[i.typeEvenement] ?? i.typeEvenement}</span>}
                    {i.quasiIncident && <span className="inline-block rounded-full bg-sky-100 dark:bg-sky-500/15 px-2 py-0.5 text-sm font-medium text-sky-800 dark:text-sky-300">{n.quasiIncident.split(' (')[0]}</span>}
                    {i.l1?.seuils.grandePerte && <span className="inline-block rounded-full bg-red-100 dark:bg-red-500/20 px-2 py-0.5 text-sm font-medium text-red-700 dark:text-red-300">{n.grandePerte}</span>}
                    <QualiteDonnee cibleType="INCIDENT" cibleId={i.id} statut={i.statutQualite} contestee={i.contestee} enValidation={i.validationEnAttente} blocageDemande={i.blocageDemande} peutDemander={peutDemanderQualite} onChange={reload} />
                    </div>
                    <span className="block text-sm text-gray-600">
                      {i.dateSurvenance ? new Date(i.dateSurvenance).toLocaleDateString(locale) : '—'}
                      {i.delaiDetection != null && ` · ${n.detectedIn.replace('{n}', String(i.delaiDetection))}`}
                      {i.entite && ` · ${i.entite}`}
                    </span>
                    {/* Catégorie et processus sous l'intitulé tant que leurs colonnes sont masquées (écrans < 2xl). */}
                    {(i.taxonomieCode || i.processusNom) && <span className="block text-sm text-gray-600 2xl:hidden">{[i.taxonomieCode ? taxoLabel(i.taxonomieCode) : null, i.processusNom].filter(Boolean).join(' · ')}</span>}
                  </td>
                  <td className="hidden px-3 py-3 text-gray-600 2xl:table-cell">{taxoLabel(i.taxonomieCode)}</td>
                  <td className="hidden px-3 py-3 text-gray-600 2xl:table-cell">{i.processusNom ?? '—'}</td>
                  <td role="cell" className={`${cellule} whitespace-nowrap text-gray-700 tabular-nums lg:text-right`}>{intituleMobile(n.colPerte)}{euros(i.perteNette)}</td>
                  <td role="cell" className={`${cellule} text-gray-600 lg:min-w-40`}>
                    {intituleMobile(n.colRisque)}{(i.risques ?? []).length === 0 ? '—' : (
                      <ul className="space-y-0.5 max-lg:inline-block max-lg:align-top">
                        {(i.risques ?? []).slice(0, 2).map(r => <li key={r.id} className="text-gray-700 dark:text-gray-200">{r.intitule}</li>)}
                        {(i.risques ?? []).length > 2 && <li title={(i.risques ?? []).slice(2).map(r => r.intitule).join(' · ')}>{n.autresRisques.replace('{n}', String((i.risques ?? []).length - 2))}</li>}
                      </ul>
                    )}
                  </td>
                  <td role="cell" className={cellule}>
                    {intituleMobile(n.colStatut)}<span className={`inline-block text-sm px-2 py-0.5 rounded-full font-medium ${STATUT_BADGE[i.statut] ?? STATUT_BADGE.DECLARE}`}>
                      {(n.statuts as Record<string, string>)[i.statut] ?? i.statut}
                    </span>
                  </td>
                  <td role="cell" className={`${cellule} ${i.doraReporting?.aReevaluer || i.doraReporting?.synthese.applicable ? '' : 'max-lg:hidden'}`}>{intituleMobile(n.colDora)}{doraCell(i)}</td>
                  <td role="cell" className={`${cellule} ${i.l1?.horloges.length ? '' : 'max-lg:hidden'}`}>
                    {intituleMobile(n.colNotifs)}{i.l1 && i.l1.horloges.length > 0 ? (
                      <><button onClick={() => { setError(null); setNotifId(i.id) }} className="min-h-6 text-left hover:underline focus:underline pointer-coarse:min-h-11" title={n.notifTitle}>
                        {i.l1.nbEnRetard > 0
                          ? <span className="text-sm px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300 whitespace-nowrap"><AlertTriangle size={14} className="mr-1 inline align-[-0.15em]" aria-hidden="true" />{n.notifEnRetard.replace('{n}', String(i.l1.nbEnRetard))}</span>
                          : i.l1.horloges.every(h => h.phases.every(p => p.statut === 'SOUMIS'))
                            ? <span className="text-sm px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300 whitespace-nowrap">{n.notifDeposees}</span>
                            : <span className="text-sm text-gray-600 whitespace-nowrap">{i.l1.horloges.length} · {n.notifTitle}</span>}
                      </button>
                      {/* Obligations applicables, nommées en clair (nom court du régime). */}
                      <span className="block text-sm text-gray-600">{i.l1.horloges.map(h => (h.label ?? (h.labelKey ? tr(h.labelKey) : h.regime)).split(' — ')[0]).join(', ')}</span></>
                    ) : <span className="text-gray-600">—</span>}
                  </td>
                  {canQualify && (
                    <td role="cell" className={`${cellule} whitespace-nowrap max-lg:pt-2 lg:text-right`}>
                        <MenuActionsLigne label={n.actionsMenu} actions={[
                          { label: n.qualify, Icone: ClipboardCheck, onClick: () => startQual(i) },
                          { label: n.associer, Icone: Link2, onClick: () => { setAssocId(i.id); setAssocIds((i.risques ?? []).map(r => r.id)); setError(null) } },
                          ...(!i.riskItemId && (i.risques ?? []).length === 0 ? [{ label: n.promote, Icone: Plus, title: n.promoteHint, disabled: busy, onClick: () => { void promouvoir(i.id) } }] : []),
                          { label: n.decl.button, Icone: Landmark, onClick: () => setDeclId(i.id) },
                          { label: n.delete, Icone: Trash2, danger: true, onClick: () => { void supprimer(i.id) } },
                        ]} />
                    </td>
                  )}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <Pagination pagination={liste.pagination} onPage={page => liste.definir({ page })} onTaille={taille => liste.definir({ taille })} />

      {/* Association à des risques du registre (cas le plus courant ; « Créer le risque » si aucun ne correspond) */}
      {canQualify && assocId && (() => {
        const i = incidents.find(x => x.id === assocId)
        if (!i) return null
        return (
          <VoletSaisie titre={n.associerTitre} sousTitre={i.intitule} onClose={() => { setAssocId(null); setError(null) }}
            modifie={JSON.stringify(assocIds) !== JSON.stringify((i.risques ?? []).map(r => r.id))}>
            {fermer => (
              <div role="region" aria-label={n.associerTitre} className="space-y-4">
                <p className="text-sm text-gray-600">{n.associerHint}</p>
                <RisquesRegistrePicker risks={risks} value={assocIds} onChange={setAssocIds} />
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={associer} disabled={busy} className="btn-primary text-sm disabled:opacity-50">{n.enregistrerRisques}</button>
                  <button type="button" onClick={fermer} className="btn-secondary text-sm">{n.annuler}</button>
                </div>
              </div>
            )}
          </VoletSaisie>
        )
      })()}

      {/* Panneau de qualification (2ᵉ ligne) */}
      {canQualify && qualId && (() => {
        const i = incidents.find(x => x.id === qualId)
        if (!i) return null
        const depuis = i.statut as IncidentStatut
        return (
          <VoletSaisie titre={`${n.qualifyTitle} — ${i.intitule}`} onClose={() => { setQualId(null); setError(null) }}
            modifie={JSON.stringify([qual, qualPertes, analyse]) !== qualInitiale}
            pied={fermer => <>
              {error && <p role="alert" className="basis-full text-sm text-red-700">{error}</p>}
              {(qual.statut === 'REJETE' || qual.statut === 'CLOTURE') && (
                <input value={qual.clotureCommentaire} onChange={e => setQual(f => ({ ...f, clotureCommentaire: e.target.value }))}
                  aria-label={qual.statut === 'REJETE' ? n.dedup.rejetPlaceholder : n.cloturePlaceholder}
                  placeholder={qual.statut === 'REJETE' ? n.dedup.rejetPlaceholder : n.cloturePlaceholder} className={`${inp} w-full`} />
              )}
              <label className="mr-auto flex items-center gap-2 text-sm text-gray-600">{n.colStatut}
                <select value={qual.statut} onChange={e => setQual(f => ({ ...f, statut: e.target.value }))} className={inp}>
                  {INCIDENT_STATUTS.filter(s => transitionAutorisee(depuis, s)).map(s => (
                    <option key={s} value={s}>{(n.statuts as Record<string, string>)[s] ?? s}</option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={fermer} className="btn-secondary text-sm">{n.cancel}</button>
              <button type="button" onClick={() => enregistrerQual(i)} disabled={busy} className="btn-primary text-sm disabled:opacity-50">{n.save}</button>
            </>}>
            <div className="space-y-4">
            {i.doublons && i.doublons.length > 0 && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                <p className="font-semibold flex items-center gap-1.5"><Copy size={13} aria-hidden="true" /> {n.dedup.qualTitle}</p>
                <ul className="mt-1 space-y-0.5">
                  {i.doublons.map(d => <li key={d.id}>• {d.intitule} <span className="text-amber-700 dark:text-amber-300">({(n.statuts as Record<string, string>)[d.statut] ?? d.statut})</span></li>)}
                </ul>
                {transitionAutorisee(depuis, 'REJETE') && (
                  <button type="button"
                    onClick={() => setQual(f => ({ ...f, statut: 'REJETE', clotureCommentaire: f.clotureCommentaire || `${n.dedup.commentPrefix} ${i.doublons![0].intitule}` }))}
                    className="mt-1.5 text-sm font-medium text-amber-800 dark:text-amber-200 underline hover:no-underline">
                    {n.dedup.markDuplicate}
                  </button>
                )}
              </div>
            )}
            <div className="space-y-4">
              <label className="block text-sm text-gray-600">{n.colCategory}
                <select value={qual.taxonomieCode} onChange={e => setQual(f => ({ ...f, taxonomieCode: e.target.value }))} className={`${inp} w-full mt-1`}>
                  <option value="">{n.categoryNone}</option>
                  {taxo.filter(x => x.actif !== false).map(x => <option key={x.code} value={x.code}>{taxonomieLabel(x, tr)}</option>)}
                </select>
              </label>
              <div className="text-sm text-gray-600">{n.associerTitre}
                <div className="mt-1"><RisquesRegistrePicker risks={risks} value={qual.riskItemIds} onChange={ids => setQual(f => ({ ...f, riskItemIds: ids }))} /></div>
              </div>
            </div>
            <L1FieldsBlock v={qual} set={patch => setQual(f => ({ ...f, ...patch }))} cfg={cfg} n={n} inp={inp} />
            <ChampsPersonnalisesFields defs={defsChamps} values={qual.champs} onChange={v => setQual(f => ({ ...f, champs: v }))} />
            <SectionRepliable niveau={3} titre={n.l1b.analyseTitle} ouvertParDefaut={analyseRemplie(i)}
              resume={analyse.chronologie.length > 0 ? `${n.l1b.chronoTitle} : ${analyse.chronologie.length}` : undefined}>
              <IncidentAnalysePanel value={analyse} onChange={setAnalyse} />
            </SectionRepliable>
            {!qual.quasiIncident && cfg && (
              <PertesEditor pertes={qualPertes.pertes} recups={qualPertes.recups} onChange={setQualPertes}
                config={{ deviseReference: cfg.deviseReference, taux: cfg.taux, typesPerte: cfg.typesPerte }} />
            )}
            <label className="text-sm text-gray-600 block">{n.dateReglement}
              <input type="date" value={qual.dateReglement} onChange={e => setQual(f => ({ ...f, dateReglement: e.target.value }))} className={`${inp} block mt-1`} />
            </label>
            </div>
          </VoletSaisie>
        )
      })()}

      {/* Notifications à suivre (NIS2, RGPD, interne, personnalisés…) */}
      {notifId && (() => {
        const i = incidents.find(x => x.id === notifId)
        if (!i?.l1) return null
        return (
          <FenetreModale titre={n.notifTitle} onClose={() => { setNotifId(null); setError(null) }} className="max-w-2xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-xl font-semibold text-gray-900">{n.notifTitle}</h2><p className="text-sm text-gray-600">{i.intitule}</p></div>
              <button onClick={() => { setNotifId(null); setError(null) }} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 pointer-coarse:size-11" aria-label={n.cancel}><X size={18} aria-hidden="true" /></button>
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <NotificationsPanel horloges={i.l1.horloges} canQualify={canQualify} busy={busy}
              onMark={(r, ph, ref) => marquerNotification(i.id, r, ph, ref)} onUnmark={(r, ph) => annulerNotification(i.id, r, ph)} />
          </FenetreModale>
        )
      })()}

      {/* Déclaration réglementaire (DORA + régimes activés) */}
      {declId && (() => {
        const i = incidents.find(x => x.id === declId)
        if (!i) return null
        return <DeclarationModal incident={{ id: i.id, intitule: i.intitule, dora: i.doraReporting ?? null, horloges: i.l1?.horloges ?? [], attributs: i.attributs, catalogueKey: i.catalogueKey ?? null }}
          available={(cfg?.regimes ?? []).filter(r => r.actif).map(r => ({ code: r.code, label: r.label, labelKey: r.labelKey, autorite: r.autorite }))}
          canQualify={canQualify} onClose={() => setDeclId(null)} onChanged={() => { void reload() }}
          doraEvaluationHref={reglementaireActive ? `/reglementaire?incident=${encodeURIComponent(i.id)}` : null} />
      })()}

      {/* Détail de la déclaration DORA (3 phases) — art. 19 */}
      {doraDetailId && (() => {
        const i = incidents.find(x => x.id === doraDetailId)
        const d = i?.doraReporting
        if (!i || !d) return null
        const classeMajeur = d.classe === 'MAJEUR'
        return (
          <FenetreModale titre={n.doraDetailTitle} onClose={() => { setDoraDetailId(null); setError(null) }} className="max-w-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-gray-900">{n.doraDetailTitle}</h2>
                <p className="text-sm text-gray-600">{i.intitule} — {n.doraClasse} : {(n.doraClasses as Record<string, string>)[d.classe] ?? d.classe}</p>
              </div>
              <button onClick={() => { setDoraDetailId(null); setError(null) }} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 pointer-coarse:size-11" aria-label={n.cancel}><X size={18} aria-hidden="true" /></button>
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

            {d.aReevaluer && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                <p>{t.reglementaire.aReevaluerAide}</p>
                {reglementaireActive && <a href={`/reglementaire?incident=${encodeURIComponent(i.id)}`} className="mt-1 inline-block font-medium underline">{t.reglementaire.assess}</a>}
              </div>
            )}
            {!d.aReevaluer && !i.doraReporting?.echeances.some(e => e.phase === 'INITIALE' && e.statut !== 'INAPPLICABLE') && (
              <p className="text-sm text-gray-600 italic">{n.doraNonApplicable}</p>
            )}

            <div className="space-y-2">
              {d.echeances.map(e => (
                <div key={e.phase} className="flex items-center justify-between gap-2 border border-gray-100 dark:border-gray-700 rounded-lg px-3 py-2">
                  <div>
                    <p className="text-sm text-gray-700 dark:text-gray-200">{DORA_PHASE_LABEL[e.phase] ?? e.phase}</p>
                    <p className="text-sm text-gray-600">
                      {e.echeance ? `${n.doraEcheance} : ${new Date(e.echeance).toLocaleString(locale)}` : '—'}
                      {e.soumiseLe && ` · ${n.doraSoumisLe} ${new Date(e.soumiseLe).toLocaleDateString(locale)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm px-2 py-0.5 rounded-full font-medium ${DORA_STATUT_BADGE[e.statut] ?? DORA_STATUT_BADGE.INAPPLICABLE}`}>
                      {(n.doraStatuts as Record<string, string>)[e.statut] ?? e.statut}
                    </span>
                    {canQualify && classeMajeur && !e.soumiseLe && (
                      <button onClick={() => setDoraTimestamp(i.id, DORA_PHASE_FIELD[e.phase])} disabled={busy}
                        className="btn-secondary text-sm disabled:opacity-50">{n.doraMarquerSoumis}</button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {canQualify && classeMajeur && (
              <div className="pt-1 border-t border-gray-100 dark:border-gray-700">
                <button onClick={() => setDoraTimestamp(i.id, 'doraClasseMajeurLe')} disabled={busy}
                  className="btn-secondary text-sm disabled:opacity-50">{n.doraClasserMajeur}</button>
                <p className="text-sm text-gray-600 mt-1">{n.doraClasserMajeurHint}</p>
              </div>
            )}
          </FenetreModale>
        )
      })()}
    </div>
  )
}

// ─── Menu « Actions » d'une ligne (recette 2026-12-16, K1) ────────────────────
// Rendu dans un portail en position FIXE, calée sur le bouton : le conteneur `overflow-x-auto` du tableau ne le
// coupe plus. Clavier : focus sur la 1ʳᵉ action à l'ouverture, flèches/Début/Fin pour parcourir, Échap ou Tab ferme
// et rend le focus au bouton ; un clic extérieur, un défilement ou un redimensionnement ferme aussi le menu.
// Choisir une action rend aussi le focus au bouton AVANT de l'exécuter : une modale ouverte par l'action (ex.
// « Déclaration ») mémorise ainsi ce bouton comme déclencheur et lui rend le focus à sa fermeture (rejeu B-K1).
type ActionLigne = { label: string; Icone: LucideIcon; onClick: () => void; title?: string; disabled?: boolean; danger?: boolean }
function MenuActionsLigne({ label, actions }: { label: string; actions: ActionLigne[] }) {
  const [ouvert, setOuvert] = useState(false)
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null)
  const bouton = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const fermer = (rendreFocus: boolean) => { setOuvert(false); setPos(null); if (rendreFocus) bouton.current?.focus() }

  useLayoutEffect(() => {
    if (!ouvert || !bouton.current) return
    const r = bouton.current.getBoundingClientRect()
    const right = Math.max(8, window.innerWidth - r.right)
    // Ouverture vers le haut si la place manque sous le bouton.
    setPos(window.innerHeight - r.bottom < 260 && r.top > 260 ? { bottom: window.innerHeight - r.top + 4, right } : { top: r.bottom + 4, right })
  }, [ouvert])
  // Focus sur la 1ʳᵉ action seulement une fois le menu positionné (donc visible) : un navigateur refuse le focus
  // d'un élément en `visibility: hidden` (rejeu B-K1 : clavier inopérant à la 1ʳᵉ ouverture).
  useEffect(() => {
    if (!ouvert || !pos) return
    if (menu.current?.contains(document.activeElement)) return
    menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus()
  }, [ouvert, pos])
  useEffect(() => {
    if (!ouvert) return
    const dehors = (e: MouseEvent) => {
      const c = e.target as Node
      if (!menu.current?.contains(c) && !bouton.current?.contains(c)) fermer(false)
    }
    const quitter = () => fermer(false)
    document.addEventListener('mousedown', dehors)
    window.addEventListener('resize', quitter)
    window.addEventListener('scroll', quitter, true)
    return () => { document.removeEventListener('mousedown', dehors); window.removeEventListener('resize', quitter); window.removeEventListener('scroll', quitter, true) }
  }, [ouvert])

  function clavier(e: ReactKeyboardEvent) {
    const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])]
    const idx = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); fermer(true) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1) % items.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length]?.focus() }
    else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus() }
  }

  return (
    <>
      <button ref={bouton} type="button" aria-haspopup="menu" aria-expanded={ouvert} onClick={() => { if (ouvert) fermer(false); else setOuvert(true) }}
        className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-gray-300 px-3 text-sm font-medium text-ebios-700 hover:bg-gray-50 pointer-coarse:min-h-11">{label}</button>
      {ouvert && typeof document !== 'undefined' && createPortal(
        <div ref={menu} role="menu" aria-label={label} onKeyDown={clavier}
          style={{ position: 'fixed', top: pos?.top, bottom: pos?.bottom, right: pos?.right ?? 8, visibility: pos ? 'visible' : 'hidden' }}
          className="menu-flottant">
          {actions.map(a => (
            <Fragment key={a.label}>
              {a.danger && <hr className="my-1 border-gray-200" />}
              <button type="button" role="menuitem" tabIndex={-1} title={a.title} disabled={a.disabled}
                onClick={() => { fermer(true); a.onClick() }}
                className={`menu-element disabled:opacity-70 ${a.danger ? 'text-red-700' : 'text-gray-700'}`}><a.Icone size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{a.label}</button>
            </Fragment>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}

// Cellule du tableau : bloc sous 1024 px (carte), cellule au-delà ; l'intitulé de colonne n'est écrit que dans la carte.
const cellule = 'block px-4 py-1 lg:table-cell lg:py-3'
const intituleMobile = (texte: string) => <span className="mr-1 text-gray-600 lg:hidden">{texte} :</span>

/** L'analyse de l'incident a-t-elle déjà un contenu ? (sinon sa section s'ouvre repliée) */
const analyseRemplie = (i: Incident) => !!(i.causeRacine || i.causeDetail || i.leconsApprises || i.chronologie?.length || i.impactsNonFinanciers?.length || i.allocations?.length)

// Champs du lot L1 partagés entre déclaration et qualification : type d'événement,
// quasi-incident et obligations de notification (attributs pilotant les régimes).
type L1Fields = { typeEvenement: string; quasiIncident: boolean; significatif: boolean; donneesPersonnelles: boolean; contractuel: boolean }
function L1FieldsBlock<T extends L1Fields>({ v, set, cfg, n, inp }: { v: T; set: (patch: Partial<L1Fields>) => void; cfg: IncidentsConfig | null; n: Record<string, unknown>; inp: string }) {
  const nn = n as Record<string, string> & { typesEvenement: Record<string, string> }
  const types = (cfg?.typesEvenement ?? []).filter(x => x.actif || x.code === v.typeEvenement)
  const label = (x: { code: string; label?: string }) => x.label ?? nn.typesEvenement[x.code] ?? x.code
  return (
    <div className="space-y-2">
      {types.length > 0 && (
        <label className="text-sm text-gray-600 block">{nn.typeEvenement}
          <select value={v.typeEvenement} onChange={e => set({ typeEvenement: e.target.value })} className={`${inp} w-full mt-1`}>
            <option value="">—</option>
            {types.map(x => <option key={x.code} value={x.code}>{label(x)}</option>)}
          </select>
        </label>
      )}
      <fieldset className="text-sm text-gray-600">
        <legend className="font-medium mb-1">{nn.attributsTitle}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={v.significatif} onChange={e => set({ significatif: e.target.checked })} />{nn.attrSignificatif}</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={v.donneesPersonnelles} onChange={e => set({ donneesPersonnelles: e.target.checked })} />{nn.attrDonnees}</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={v.contractuel} onChange={e => set({ contractuel: e.target.checked })} />{nn.attrContractuel}</label>
        </div>
      </fieldset>
      <label className="flex items-center gap-1.5 text-sm text-gray-600" title={nn.quasiHint}>
        <input type="checkbox" checked={v.quasiIncident} onChange={e => set({ quasiIncident: e.target.checked })} />{nn.quasiIncident}
      </label>
    </div>
  )
}

function Tile({ label, value, tone, actif = false }: { label: string; value: number | string; tone?: 'amber'; actif?: boolean }) {
  const color = tone === 'amber' ? 'text-amber-700' : 'text-gray-900'
  return (
    <div className={`card h-full px-4 py-3 ${actif ? 'ring-2 ring-ebios-600' : ''}`}>
      <p className="text-sm text-gray-600">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  )
}
