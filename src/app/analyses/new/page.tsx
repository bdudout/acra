'use client'

import { CheckCircle2, ChevronDown, ChevronRight, Factory, Landmark, Lightbulb } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import { useEbiosData } from '@/lib/i18n/use-ebios-data'
import { secteursVisibles } from '@/lib/secteurs-masques'
import { SECTEURS_ACTIVITE as SECTEURS_FR } from '@/lib/ebios-data'
import { normalizeSousSecteurs } from '@/lib/sous-secteurs'
import SousSecteursPicker from '@/components/SousSecteursPicker'
import PatternsArchiPicker from '@/components/PatternsArchiPicker'
import { parseTagsInput } from '@/lib/analyse-tags'
import { MENTIONS_PROTECTION } from '@/lib/mention-protection'
import EnTetePage from '@/components/ui/EnTetePage'
import SectionRepliable from '@/components/ui/SectionRepliable'
import AutocompleteInput from '@/components/AutocompleteInput'
import ProjetSourcePicker, { type ProjetOption } from '@/components/ProjetSourcePicker'
import { completerQualification, prefillFromProjet } from '@/lib/projet360'
import QualificationQuestions from '@/components/QualificationQuestions'
import { QualificationRisksDialog, type QualificationProposal } from '@/components/QualificationRisksFlow'
import { EMPTY_QUALIFICATION_CONFIG, type QualificationAnswers, type QualificationConfig } from '@/lib/qualification'
import { qualificationRiskChannel } from '@/lib/qualification-risks'
import { appliquerQualificationPatterns, aDesSousEntites } from '@/lib/qualification-patterns'

// Clé i18n du nom de chaque méthode (t.methodes.*).
const METHODE_I18N: Record<string, string> = {
  EBIOS_RM: 'ebiosRm', ISO_27005: 'iso27005', NIST_800_30: 'nist80030', ISO_31000: 'iso31000', PROJET_360: 'projet360',
}

type ChampErreur = 'nom' | 'organisation' | 'secteur' | 'patterns' | 'envoi'
/** Élément qui reçoit le focus quand son champ est refusé. */
const CIBLE_ERREUR: Record<ChampErreur, string> = {
  nom: '#analyse-nom', organisation: '#analyse-organisation', secteur: '#analyse-secteur',
  patterns: '[data-pattern-code]:not(:disabled)', envoi: '#analyse-erreur-envoi',
}

export default function NewAnalysePage() {
  const router = useRouter()
  const { t } = useTranslation()
  const { SECTEURS_ACTIVITE } = useEbiosData()
  const [patternsMax, setPatternsMax] = useState(12)
  const [hiddenPatterns, setHiddenPatterns] = useState<string[]>([])
  const [hiddenSecteurs, setHiddenSecteurs] = useState<string[]>([])
  const [form, setForm] = useState({ nom: '', description: '', organisation: '', secteur: '', sousSecteurs: [] as string[], patternsArchi: [] as string[], mentionProtection: 'NON_PROTEGEE', tags: '' })
  // Sous-secteurs proposés pour le secteur choisi (taxonomie, issue #25).
  const [socleId, setSocleId] = useState('')
  // Projet 360 dont part l'analyse (module Projets 360 actif) : ?projet=<id> ou sélection.
  const [projets, setProjets] = useState<ProjetOption[]>([])
  const [projetId, setProjetId] = useState('')
  function choisirProjet(p: ProjetOption | null) {
    setProjetId(p?.id ?? '')
    if (p) setForm(f => ({ ...f, ...prefillFromProjet(p, {
      nom: f.nom, description: f.description, secteur: f.secteur, patternsArchi: f.patternsArchi,
    }) }))
    // Qualification : reprend les réponses équivalentes de la qualification 360 du projet, sans remplacer une saisie.
    if (p?.qualificationAnalyse) {
      const depuisProjet = p.qualificationAnalyse
      setQualification(q => completerQualification(q, depuisProjet).answers)
      setReprises(Object.keys(depuisProjet))
    } else setReprises([])
  }
  const [socles, setSocles] = useState<{ id: string; nom: string; organisation?: string }[]>([])
  // Erreur affichée sous le champ concerné (ou près du bouton pour un refus du serveur), qui reçoit le focus.
  const [error, setError] = useState<{ champ: ChampErreur; message: string } | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const [loading, setLoading] = useState(false)
  // Méthode d'analyse (config avancée) : proposée seulement si l'instance en active
  // plus d'une. Défaut EBIOS RM. cf. lib/methodes.ts.
  const [methode, setMethode] = useState('EBIOS_RM')
  const [methodes, setMethodes] = useState<string[]>(['EBIOS_RM'])
  const [advOpen, setAdvOpen] = useState(false)
  // Visible dès l'ouverture du formulaire : la qualification reste facultative,
  // mais ne doit jamais passer inaperçue au moment du choix de méthode.
  const [qualificationOpen, setQualificationOpen] = useState(true)
  const [qualification, setQualification] = useState<QualificationAnswers>({})
  // Recette n° 17 : pré-réponses posées d'après les patterns cochés (jamais sur une réponse de l'utilisateur).
  const [qualifAuto, setQualifAuto] = useState<QualificationAnswers>({})
  // Bloc « Groupe multi-établissements ? » seulement si l'organisation active a des sous-entités.
  const [sousEntites, setSousEntites] = useState(false)
  // Questions pré-remplies d'après la qualification 360 du projet choisi.
  const [reprises, setReprises] = useState<string[]>([])
  const [qualificationConfig, setQualificationConfig] = useState<QualificationConfig>(EMPTY_QUALIFICATION_CONFIG)
  const [createdAnalyseId, setCreatedAnalyseId] = useState<string | null>(null)
  const [pendingProposals, setPendingProposals] = useState<QualificationProposal[]>([])

  useEffect(() => {
    fetch('/api/projets')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        const list: ProjetOption[] = Array.isArray(d?.projets) ? d.projets : []
        setProjets(list)
        const wanted = new URLSearchParams(window.location.search).get('projet')
        const p = list.find(x => x.id === wanted)
        if (p) choisirProjet(p)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    fetch('/api/methodes')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!d?.available?.length) return
        setMethodes(d.available)
        // ?methode=… : présélectionne la méthode si elle est disponible (le projet 360 a son propre formulaire : /projets?nouveau=1).
        const wanted = new URLSearchParams(window.location.search).get('methode')
        setMethode(wanted && d.available.includes(wanted) ? wanted : (d.default ?? 'EBIOS_RM'))
      })
      .catch(() => {})
  }, [])

  // Même questionnaire que dans l'analyse : la configuration effective de
  // l'organisation active rend visibles les questions ajoutées par son admin.
  useEffect(() => {
    fetch('/api/admin/organization-config', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data?.qualificationQuestionnaire) setQualificationConfig(data.qualificationQuestionnaire)
        if (typeof data?.patternsArchiMax === 'number') setPatternsMax(data.patternsArchiMax)
        if (Array.isArray(data?.patternsArchiMasques)) setHiddenPatterns(data.patternsArchiMasques)
        if (Array.isArray(data?.secteursMasques)) setHiddenSecteurs(data.secteursMasques)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetch('/api/org/active', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d) setSousEntites(aDesSousEntites(d.options ?? [], d.activeOrgId)) })
      .catch(() => {})
  }, [])

  function changerPatterns(v: string[]) {
    setForm(f => ({ ...f, patternsArchi: v }))
    setError(e => (e?.champ === 'patterns' ? null : e))
    const r = appliquerQualificationPatterns(qualification, qualifAuto, v)
    setQualification(r.answers); setQualifAuto(r.auto)
  }

  useEffect(() => {
    fetch('/api/analyses/socles')
      .then(r => r.json())
      .then(d => setSocles(d.socles ?? []))
      .catch(() => {})
  }, [])

  // Défaut intelligent : pré-remplit « organisation » avec le nom de l'org active
  // (on analyse presque toujours sa propre organisation). N'écrase jamais une
  // saisie déjà commencée ; null pour l'org racine générique.
  useEffect(() => {
    fetch('/api/analyses/default-org', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (d?.name) setForm(f => (f.organisation ? f : { ...f, organisation: d.name }))
        // Pack postal L4.2 : secteur unique de l'organisation présélectionné (libellé traduit), sans écraser une saisie.
        const i = typeof d?.secteur === 'string' ? (SECTEURS_FR as readonly string[]).indexOf(d.secteur) : -1
        if (i >= 0 && SECTEURS_ACTIVITE[i]) setForm(f => (f.secteur ? f : { ...f, secteur: SECTEURS_ACTIVITE[i] }))
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!error) return
    const cible = formRef.current?.querySelector<HTMLElement>(CIBLE_ERREUR[error.champ])
    cible?.focus({ preventScroll: true })
    cible?.scrollIntoView?.({ block: 'center' })
  }, [error])

  const erreurDe = (champ: ChampErreur) => (error?.champ === champ ? error.message : undefined)
  const aria = (champ: ChampErreur) => erreurDe(champ) ? { 'aria-invalid': true, 'aria-describedby': `analyse-erreur-${champ}` } : {}
  const erreurSous = (champ: ChampErreur) => erreurDe(champ) && (
    <p id={`analyse-erreur-${champ}`} role="alert" tabIndex={-1} className="mt-1 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erreurDe(champ)}</p>
  )

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.nom.trim()) { setError({ champ: 'nom', message: t.newAnalysis.nameRequired }); return }
    if (!form.organisation.trim()) { setError({ champ: 'organisation', message: t.newAnalysis.orgRequired }); return }
    if (!form.secteur) { setError({ champ: 'secteur', message: t.newAnalysis.sectorRequired }); return }
    if (!form.patternsArchi.length) { setError({ champ: 'patterns', message: t.patternsArchi.required }); return }
    setLoading(true)
    setError(null)

    const res = await fetch('/api/analyses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, sousSecteur: form.sousSecteurs[0], tags: parseTagsInput(form.tags), methode, qualification, ...(socleId ? { socleId } : {}), ...(projetId ? { projetSourceId: projetId } : {}) }),
    })

    const data = await res.json()
    if (!res.ok) { setError({ champ: 'envoi', message: apiErrorMessage(data.error, t, t.error) }); setLoading(false); return }

    // Risques proposés/imposés par la qualification : traduits et filtrés côté
    // serveur. Méthodes à saisie directe → proposition immédiate ; EBIOS RM → atelier 5.
    if (Object.keys(qualification).length > 0 && qualificationRiskChannel(methode) === 'DIRECT') {
      const d = await fetch(`/api/analyses/${data.analyse.id}/qualification-risks`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null)).catch(() => null)
      const pending = ((d?.proposals ?? []) as QualificationProposal[]).filter(p => !p.alreadyCreated)
      if (pending.length > 0) { setPendingProposals(pending); setCreatedAnalyseId(data.analyse.id); return }
    }
    router.push(`/analyses/${data.analyse.id}/atelier/1`)
  }

  const finishCreation = () => { if (createdAnalyseId) router.push(`/analyses/${createdAnalyseId}/atelier/1`) }

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <div className="mx-auto max-w-4xl">
        <EnTetePage titre={t.newAnalysis.title} sousTitre={t.newAnalysis.subtitle} />

        <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3 mb-6">
          <h2 className="font-semibold text-indigo-900 mb-1"><Lightbulb size={18} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.newAnalysis.howTitle}</h2>
          <p className="text-sm text-indigo-800">{(t.newAnalysis.howDescByMethode as Record<string, string>)?.[methode] ?? t.newAnalysis.howDesc}</p>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="space-y-6">
          <section aria-labelledby="analyse-section-identite" className="card space-y-5 p-4 sm:p-6">
          <h2 id="analyse-section-identite" className="text-xl font-semibold text-gray-900">{t.newAnalysis.sectionIdentite}</h2>
          <ProjetSourcePicker projets={projets} value={projetId} onChange={choisirProjet} />
          <div>
            <label className="label" htmlFor="analyse-nom">{t.newAnalysis.name} <span className="text-red-600">*</span></label>
            <input id="analyse-nom" type="text" required value={form.nom}
              onChange={e => setForm({ ...form, nom: e.target.value })}
              className="input" placeholder={t.newAnalysis.namePh} {...aria('nom')} />
            {erreurSous('nom')}
            <p className="mt-1 text-sm text-gray-600">{t.newAnalysis.nameHint}</p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="analyse-organisation">{t.newAnalysis.org} <span className="text-red-600">*</span></label>
            <AutocompleteInput id="analyse-organisation" field="organisation" value={form.organisation}
              onChange={v => setForm({ ...form, organisation: v })}
              className="input" placeholder={t.newAnalysis.orgPh} {...aria('organisation')} />
            {erreurSous('organisation')}
          </div>

          <div>
            <label className="label" htmlFor="analyse-secteur">{t.newAnalysis.sector} <span className="text-red-600">*</span></label>
            <select id="analyse-secteur" value={form.secteur} required
              onChange={e => setForm({ ...form, secteur: e.target.value, sousSecteurs: normalizeSousSecteurs(e.target.value, form.sousSecteurs) })}
              className="input" {...aria('secteur')}>
              <option value="">{t.newAnalysis.sectorPh}</option>
              {secteursVisibles(SECTEURS_ACTIVITE, hiddenSecteurs, form.secteur).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            {erreurSous('secteur')}
            <p className="mt-1 text-sm text-gray-600">{t.newAnalysis.sectorHint}</p>
          </div>
          </div>

          {/* Sous-secteurs (optionnels) — seulement ceux cohérents avec le secteur, plus les interconnexions */}
          <SousSecteursPicker secteur={form.secteur} value={form.sousSecteurs} onChange={v => setForm({ ...form, sousSecteurs: v })} />
          {/* Note de périmètre OT/IT pour les secteurs industriels */}
          {/(énergie|energie|industrie|industry|transport|eau|utilities|scada|manufactur|agro|agricol)/i.test(form.secteur) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-800">
              <Factory size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.newAnalysis.otNote}
            </div>
          )}
          </section>

          <section className="card p-4 sm:p-6">
            <PatternsArchiPicker value={form.patternsArchi} max={patternsMax} hiddenCodes={hiddenPatterns} required repliable error={erreurDe('patterns')} onChange={changerPatterns} />
          </section>

          {/* Champs facultatifs : repliés, toujours montés (saisies conservées et envoyées). */}
          <SectionRepliable titre={t.newAnalysis.sectionComplements} resume={t.newAnalysis.sectionComplementsResume}>
          <div className="space-y-5">
          <div>
            <label className="label" htmlFor="analyse-tags">{t.newAnalysis.tagsLabel}</label>
            <input id="analyse-tags" value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })}
              placeholder={t.newAnalysis.tagsPlaceholder} className="input" />
            <p className="mt-1 text-sm text-gray-600">{t.newAnalysis.tagsHint}</p>
          </div>

          <div>
            <label className="label" htmlFor="analyse-mention">{t.mentionProtection.label}</label>
            <select id="analyse-mention" value={form.mentionProtection}
              onChange={e => setForm({ ...form, mentionProtection: e.target.value })}
              className="input">
              {MENTIONS_PROTECTION.map(m => (
                <option key={m} value={m}>{t.mentionProtection.levels[m]}</option>
              ))}
            </select>
            <p className="mt-1 text-sm text-gray-600">{t.mentionProtection.help}</p>
          </div>

          <div>
            <label className="label" htmlFor="analyse-description">{t.newAnalysis.description}</label>
            <textarea id="analyse-description" value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
              className="input resize-none" rows={3}
              placeholder={t.newAnalysis.descPh} />
          </div>

          {/* Découvrabilité du socle (issue #107) — quand aucun socle n'existe encore,
              expliquer qu'on peut en créer un pour un groupe multi-établissements. */}
          {socles.length === 0 && sousEntites && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2">
              <p className="text-sm font-medium text-indigo-900"><Landmark size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.newAnalysis.socleDiscoverTitle}</p>
              <p className="text-xs text-indigo-800 mt-0.5">{t.newAnalysis.socleDiscoverText}</p>
            </div>
          )}

          {/* Héritage depuis un socle */}
          {socles.length > 0 && (
            <div>
              <label className="label" htmlFor="analyse-socle"><Landmark size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.socleHeritage.inheritLabel} <span className="text-gray-600 font-normal">{t.socleHeritage.optional}</span></label>
              <select
                id="analyse-socle"
                value={socleId}
                onChange={e => setSocleId(e.target.value)}
                className="input"
              >
                <option value="">{t.socleHeritage.none}</option>
                {socles.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.nom}{s.organisation ? ` — ${s.organisation}` : ''}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-sm text-gray-600">
                {t.socleHeritage.inheritHint}
              </p>
              {socleId && (
                <div className="mt-2 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2 text-xs text-indigo-800">
                  <CheckCircle2 size={15} className="inline align-[-0.15em] mr-1 text-green-600" aria-hidden="true" /> {t.socleHeritage.inheritSelected}
                </div>
              )}
            </div>
          )}

          {/* Options peu fréquentes regroupées à la fin du formulaire. */}
          <div className="border-t border-gray-100 pt-4">
            {methodes.length > 1 ? <>
              <button type="button" aria-expanded={advOpen} onClick={() => setAdvOpen(o => !o)} className="min-h-6 pointer-coarse:min-h-11 text-sm text-gray-600 hover:text-gray-800 font-medium dark:text-slate-200">
                {advOpen ? '▾' : '▸'} {t.newAnalysis.advanced}
              </button>
              <div hidden={!advOpen} className="mt-3"><label className="label" htmlFor="analyse-methode">{t.newAnalysis.methodLabel}</label><select id="analyse-methode" value={methode} onChange={e => setMethode(e.target.value)} className="input">{methodes.map(mk => <option key={mk} value={mk}>{(t.methodes as Record<string, string>)[METHODE_I18N[mk] ?? ''] ?? mk}</option>)}</select><p className="mt-1 text-sm text-gray-600">{t.newAnalysis.methodHint}</p></div>
            </> : <><p className="label mb-1">{t.newAnalysis.methodLabel}</p><p className="text-sm text-gray-600">{(t.methodes as Record<string, string>)[METHODE_I18N[methode] ?? ''] ?? methode}</p><p className="mt-1 text-sm text-gray-600">{t.newAnalysis.methodHint}</p></>}
          </div>
          </div>
          </SectionRepliable>

          <div className="rounded-xl border border-ebios-200 bg-ebios-50/60 dark:border-ebios-800 dark:bg-slate-900">
            <button type="button" aria-expanded={qualificationOpen} onClick={() => setQualificationOpen(open => !open)} className="flex w-full items-center justify-between gap-3 p-4 text-left">
              <span><span className="block text-xl font-semibold text-ebios-900 dark:text-ebios-100">{t.qualification.promptOptionalTitle} <span className="font-normal">({t.optional})</span></span><span className="mt-1 block text-sm text-ebios-800 dark:text-slate-300">{t.qualification.promptOptionalText}</span></span>
              {qualificationOpen ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
            </button>
            {qualificationOpen && <div className="border-t border-ebios-200 p-4 dark:border-ebios-800">{reprises.length > 0 && <p className="mb-3 rounded-md bg-white/70 px-3 py-2 text-xs text-ebios-800 dark:bg-ebios-900/20 dark:text-ebios-200">{t.qualification.reprisesProjetCreation.replace('{n}', String(reprises.length))}</p>}<QualificationQuestions answers={qualification} onChange={setQualification} config={qualificationConfig} labels={{ questions: t.qualification.questions as Record<string, string>, criticiteOptions: t.qualification.criticiteOptions as Record<string, string>, statutOptions: t.qualification.statutOptions as Record<string, string>, yes: t.qualification.yes, no: t.qualification.no }} /></div>}
          </div>

          {erreurSous('envoi')}
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={() => router.back()} className="btn-secondary min-h-11 max-sm:flex-1">
              {t.newAnalysis.cancelBtn}
            </button>
            <button type="submit" disabled={loading} className="btn-primary min-h-11 max-sm:flex-1">
              {loading ? t.newAnalysis.submitting : t.newAnalysis.submit}
            </button>
          </div>
        </form>
        </div>
      </main>
      {createdAnalyseId && <QualificationRisksDialog analyseId={createdAnalyseId} risks={pendingProposals} onClose={finishCreation} onDone={finishCreation} />}
    </div>
  )
}
