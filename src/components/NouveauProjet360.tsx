'use client'

// ─── Lancement d'un projet 360 (page dédiée /projets/nouveau) ────────────────
// Comme « Nouvelle analyse » : nom, périmètre, OBJECTIFS (repris dans le contexte du projet, phase 1), secteur,
// sous-secteurs et patterns d'architecture ; l'analyse PROJET_360 est créée puis peuplée côté serveur (questionnaire pré-rempli, risques
// proposés sans doublon) et l'utilisateur est conduit à la qualification pour confirmer.

import { useId, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { useEbiosData } from '@/lib/i18n/use-ebios-data'
import { secteursVisibles } from '@/lib/secteurs-masques'
import ExampleChips from '@/components/ExampleChips'
import EnTetePage from '@/components/ui/EnTetePage'
import ModuleGuide from '@/components/ModuleGuide'
import PatternsArchiPicker from '@/components/PatternsArchiPicker'
import SousSecteursPicker from '@/components/SousSecteursPicker'

const qualifHref = (id: string) => `/analyses/${id}/atelier/1?phase=qualification`
const field = 'mt-1 block min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base font-normal dark:bg-gray-800 dark:border-gray-600'
const label = 'block text-sm font-medium text-gray-700 dark:text-gray-300'
const aide = 'mt-1 block text-sm font-normal text-gray-600 dark:text-gray-300'

export default function NouveauProjet360({ maxPatterns, hiddenPatterns, hiddenSecteurs = [], analyseSourceId }: {
  maxPatterns: number; hiddenPatterns?: readonly string[]
  /** Secteurs masqués par l'organisation (libellés canoniques, lib/secteurs-masques). */
  hiddenSecteurs?: readonly string[]
  /** Analyse cyber d'où part le projet (« Associer un projet » › créer) : liée au projet après sa création. */
  analyseSourceId?: string
}) {
  const { t } = useTranslation()
  const { SECTEURS_ACTIVITE } = useEbiosData()
  const p = t.projets
  const router = useRouter()
  const [nom, setNom] = useState('')
  const [description, setDescription] = useState('')
  const [objectifs, setObjectifs] = useState('')
  const [miseEnService, setMiseEnService] = useState('')
  const [secteur, setSecteur] = useState('')
  const [sousSecteurs, setSousSecteurs] = useState<string[]>([])
  const [patternsArchi, setPatternsArchi] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const idMotif = useId()
  // Mêmes conditions que le bouton « Créer » : ce qui manque est nommé à côté de lui.
  const manquants = [!nom.trim() && p.nom, !secteur && t.newAnalysis.sector, !patternsArchi.length && t.patternsArchi.title].filter(Boolean)

  async function create() {
    setBusy(true); setMsg(null)
    const res = await fetch('/api/analyses', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nom: nom.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(objectifs.trim() ? { objectifsEtude: objectifs.trim() } : {}),
        ...(miseEnService ? { dateEcheance: miseEnService } : {}),
        secteur, ...(sousSecteurs.length ? { sousSecteurs } : {}), patternsArchi, methode: 'PROJET_360',
      }),
    }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    if (!res || !res.ok || !d?.analyse?.id) { setBusy(false); setMsg(p.error.replace('{error}', String(d?.error ?? res?.status ?? '—'))); return }
    // Lien avec l'analyse cyber d'origine (droits vérifiés côté serveur ; un échec n'empêche pas d'ouvrir le projet).
    if (analyseSourceId) await fetch(`/api/projets/${d.analyse.id}/analyses`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ analyseId: analyseSourceId }) }).catch(() => null)
    router.push(qualifHref(d.analyse.id))
  }

  return (
    <div className="mx-auto max-w-4xl">
      <EnTetePage titre={p.newTitle} sousTitre={p.newSubtitle} avant={<Link href="/projets" className="text-ebios-700 hover:underline">{p.back}</Link>} />
      <div className="space-y-4">
      <ModuleGuide guide={p.guide} replie />
      {/* Barre de création collée en bas : les champs focalisés s'arrêtent au-dessus d'elle. */}
      <section className="card space-y-5 px-4 pt-4 sm:px-6 sm:pt-6 [&_:is(input,textarea,select,button)]:scroll-mb-36 [&_:is(input,textarea,select,button)]:scroll-mt-32" aria-label={p.newTitle}>
        <ExampleChips items={p.examples.map((e, i) => ({ id: String(i), label: e.nom }))}
          onPick={id => { const e = p.examples[Number(id)]; if (e) { setNom(e.nom); setDescription(e.description) } }} />
        <label className={label}>{p.nom}
          <input aria-label={p.nom} value={nom} maxLength={200} placeholder={p.nomPlaceholder} onChange={e => setNom(e.target.value)} className={field} />
        </label>
        <label className={label}>{p.description}
          <textarea aria-label={p.description} rows={3} maxLength={1000} value={description} onChange={e => setDescription(e.target.value)} className={field} />
        </label>
        <label className={label}>{p.objectifs}
          <textarea aria-label={p.objectifs} rows={2} maxLength={2000} value={objectifs} placeholder={p.objectifsPlaceholder} onChange={e => setObjectifs(e.target.value)} className={field} />
          <span className={aide}>{p.objectifsHint}</span>
        </label>
        <label className={label}>{p.miseEnService}
          <input type="date" aria-label={p.miseEnService} value={miseEnService} onChange={e => setMiseEnService(e.target.value)} className={`${field} max-w-52`} />
          <span className={aide}>{p.miseEnServiceHint}</span>
        </label>
        <label htmlFor="projet-secteur" className={label}>{t.newAnalysis.sector} <span className="text-red-700">*</span>
          <select id="projet-secteur" required value={secteur} onChange={e => { setSecteur(e.target.value); setSousSecteurs([]) }} className={field}>
            <option value="">{t.newAnalysis.sectorPh}</option>
            {secteursVisibles(SECTEURS_ACTIVITE, hiddenSecteurs).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        {/* Sous-secteurs cohérents avec le secteur : affinent les risques types proposés au projet. */}
        <SousSecteursPicker secteur={secteur} value={sousSecteurs} onChange={setSousSecteurs} />
        <PatternsArchiPicker value={patternsArchi} onChange={setPatternsArchi} max={maxPatterns} hiddenCodes={hiddenPatterns ? [...hiddenPatterns] : []} required repliable compteur={p.compteurPatterns} />
        <p className="text-sm text-gray-600">{p.createHint}</p>
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-b-xl border-t border-gray-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6">
          <button type="button" disabled={busy || !nom.trim() || !secteur || !patternsArchi.length} onClick={create} aria-describedby={manquants.length ? idMotif : undefined} className="btn-primary min-h-10 text-sm disabled:opacity-50">{p.create}</button>
          <Link href="/projets" className="btn-secondary min-h-10 text-sm">{p.cancel}</Link>
          {manquants.length > 0 && <p id={idMotif} className="text-sm text-gray-600">{p.aCompleter.replace('{champs}', manquants.join(', '))}</p>}
          {msg && <span role="alert" className="text-sm text-red-700">{msg}</span>}
        </div>
      </section>
      </div>
    </div>
  )
}
