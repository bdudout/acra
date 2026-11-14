'use client'

// ─── Rapports GRC : éditions figées ──────────────────────────────────────────
// Liste des éditions de l'organisation active et génération d'un brouillon
// (rapport × période × langue des libellés). La validation se fait sur la page de
// l'édition (cycle relu → validé → diffusé, quatre-yeux).

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronRight, FileBarChart, Plus } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import ModuleGuide from '@/components/ModuleGuide'
import RapportsGabaritsEditor from '@/components/RapportsGabaritsEditor'
import { PERIODE_PRESETS, periodePreset } from '@/lib/rapport-model'
import { AXES, FREQUENCES, presetPourFrequence, PAGE_EXPORT, type AxeRapport, type FrequenceRapport, type LigneCatalogue } from '@/lib/rapport-catalogue'
import type { ObjetBloquantLien } from '@/lib/rapport-arretes'
import RapportBloquants from '@/components/RapportBloquants'

interface EditionRow { id: string; code: string; statut: string; periodeDebut: string; periodeFin: string; createdAt: string }
const inp = 'px-2 py-1.5 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm'
type CatalogueData = Record<AxeRapport, LigneCatalogue[]>
const LANGS = ['fr', 'en', 'de', 'es', 'it']

export const STATUT_BADGE: Record<string, string> = {
  BROUILLON: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  RELU: 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
  VALIDE: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  DIFFUSE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
}

export default function RapportsManager() {
  const { t, locale } = useTranslation()
  const r = t.rapports
  const router = useRouter()
  const [editions, setEditions] = useState<EditionRow[]>([])
  const [disponibles, setDisponibles] = useState<{ code: string }[]>([])
  const [canWrite, setCanWrite] = useState(false)
  const [livrableDora, setLivrableDora] = useState(false)
  const [anneeDora, setAnneeDora] = useState(new Date().getUTCFullYear())
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [preset, setPreset] = useState<string>('TRIMESTRE_PRECEDENT')
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  const [langue, setLangue] = useState<string>(locale)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bloquants, setBloquants] = useState<ObjetBloquantLien[]>([])
  const [lignes, setLignes] = useState<CatalogueData | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [catOuvert, setCatOuvert] = useState(true)
  const [freqErreur, setFreqErreur] = useState<string | null>(null)
  const catalogue = { ...r.catalogue, ...r.catalogueCtl, ...r.catalogueAud } as Record<string, { titre: string; desc: string }>
  const presets = r.presets as Record<string, string>

  useEffect(() => {
    fetch('/api/rapports').then(x => (x.ok ? x.json() : null)).then(d => {
      if (d) { setEditions(d.editions ?? []); setDisponibles(d.disponibles ?? []); setCanWrite(!!d.canWrite); setLivrableDora(!!d.livrableDora); setLignes(d.catalogue ?? null); setIsAdmin(!!d.isAdmin); setCode(c => c || d.disponibles?.[0]?.code || '') }
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [])

  async function generer(cible?: { code: string; preset: string }) {
    const codeEff = cible?.code ?? code
    const presetEff = cible?.preset ?? preset
    const periode = presetEff === 'PERSO' ? { debut, fin } : periodePreset(presetEff as (typeof PERIODE_PRESETS)[number], new Date())
    setBusy(true); setError(null); setBloquants([])
    const res = await fetch('/api/rapports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: codeEff, periode, langue }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setBusy(false)
    if (!res || !res.ok || !d?.id) { setError((r.errors as Record<string, string>)[d?.error] ?? apiErrorMessage(d?.error, t, String(res?.status ?? '—'))); setBloquants(Array.isArray(d?.bloquants) ? d.bloquants : []); return }
    router.push(`/rapports/${d.id}`)
  }

  // Arrêt immédiat : préremplit rapport + période cohérente avec la fréquence, puis même chemin que la génération.
  function arreter(l: LigneCatalogue) {
    const p = presetPourFrequence(l.frequence)
    setCode(l.editionCode as string); setPreset(p)
    void generer({ code: l.editionCode as string, preset: p })
  }

  // PUT complet : le corps remplace gabarits et planifications, on repart donc de la configuration enregistrée.
  async function changerFrequence(entree: string, frequence: FrequenceRapport) {
    setFreqErreur(null)
    const cfg = await fetch('/api/rapports/config').then(x => (x.ok ? x.json() : null)).catch(() => null)
    if (!cfg?.config) { setFreqErreur(apiErrorMessage(undefined, t, '—')); return }
    const res = await fetch('/api/rapports/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...cfg.config, frequences: { ...(cfg.config.frequences ?? {}), [entree]: frequence } }) }).catch(() => null)
    if (!res?.ok) { setFreqErreur(apiErrorMessage(undefined, t, '—')); return }
    setLignes(prev => prev && Object.fromEntries(AXES.map(a => [a, prev[a].map(x => x.code === entree ? { ...x, frequence } : x)])) as CatalogueData)
  }

  const cv = r.catalogueVue
  const rc = t.rapportCatalogue
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { timeZone: 'UTC' })
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100"><FileBarChart size={22} className="inline align-[-0.15em] mr-2" aria-hidden="true" />{r.title}</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{r.subtitle}</p>
      </header>
      <ModuleGuide guide={r.guide} />
      {canWrite && !open && <button type="button" onClick={() => setOpen(true)} className="btn-primary text-sm inline-flex items-center gap-1.5"><Plus size={15} aria-hidden="true" />{r.generer}</button>}
      {!loading && !canWrite && <p className="text-xs text-gray-500">{r.lecteur}</p>}
      {open && (
        <section className="card p-4 space-y-3" aria-label={r.generer}>
          <div className="flex flex-wrap gap-3">
            <label className="text-xs text-gray-500">{r.choisir}
              <select aria-label={r.choisir} value={code} onChange={e => setCode(e.target.value)} className={`${inp} block mt-1`}>
                {disponibles.map(d => <option key={d.code} value={d.code}>{catalogue[d.code]?.titre ?? d.code}</option>)}
              </select>
            </label>
            <label className="text-xs text-gray-500">{r.periode}
              <select aria-label={r.periode} value={preset} onChange={e => setPreset(e.target.value)} className={`${inp} block mt-1`}>
                {[...PERIODE_PRESETS, 'PERSO'].map(p => <option key={p} value={p}>{presets[p]}</option>)}
              </select>
            </label>
            {preset === 'PERSO' && (<>
              <label className="text-xs text-gray-500">{r.debut}<input type="date" aria-label={r.debut} value={debut} onChange={e => setDebut(e.target.value)} className={`${inp} block mt-1`} /></label>
              <label className="text-xs text-gray-500">{r.fin}<input type="date" aria-label={r.fin} value={fin} onChange={e => setFin(e.target.value)} className={`${inp} block mt-1`} /></label>
            </>)}
            <label className="text-xs text-gray-500">{r.langue}
              <select aria-label={r.langue} value={langue} onChange={e => setLangue(e.target.value)} className={`${inp} block mt-1`}>
                {LANGS.map(l => <option key={l} value={l}>{l.toUpperCase()}</option>)}
              </select>
            </label>
          </div>
          {catalogue[code] && <p className="text-xs text-gray-500">{catalogue[code].desc}</p>}
          <div className="flex items-center gap-2">
            <button type="button" disabled={busy || !code} onClick={() => generer()} className="btn-primary text-sm disabled:opacity-50">{r.generate}</button>
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-gray-500 hover:underline">{r.cancel}</button>
            {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
          </div>
          <RapportBloquants bloquants={bloquants} />
        </section>
      )}
      {lignes && (
        <section className="card p-4 space-y-3" aria-label={cv.titre}>
          <button type="button" aria-expanded={catOuvert} onClick={() => setCatOuvert(o => !o)} aria-label={catOuvert ? cv.replier : cv.deplier} className="flex items-center gap-1.5 text-left">
            {catOuvert ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
            <h2 className="font-semibold text-gray-800 dark:text-gray-100">{cv.titre}</h2>
          </button>
          {catOuvert && (<>
            <p className="text-xs text-gray-500 dark:text-gray-400">{cv.desc}</p>
            {AXES.every(a => lignes[a].length === 0) && <p className="text-xs italic text-gray-400">{cv.vide}</p>}
            {AXES.filter(a => lignes[a].length > 0).map(axe => (
              <div key={axe} className="overflow-x-auto">
                <h3 className="text-xs font-semibold uppercase text-gray-500 mb-1">{(rc.axes as Record<string, string>)[axe]}</h3>
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-gray-500 border-b border-gray-200 dark:border-gray-700">
                    <th className="px-2 py-1">{cv.rapport}</th><th className="px-2 py-1">{cv.dest}</th><th className="px-2 py-1">{cv.freq}</th><th className="px-2 py-1">{cv.der}</th><th className="px-2 py-1">{cv.pro}</th><th className="px-2 py-1">{cv.action}</th>
                  </tr></thead>
                  <tbody>
                    {lignes[axe].map(l => {
                      const libelle = (rc.libelles as Record<string, string>)[l.code] ?? l.code
                      const freqs = rc.frequences as Record<string, string>
                      return (
                        <tr key={l.code} className="border-b border-gray-100 dark:border-gray-800 align-top">
                          <td className="px-2 py-1 font-medium text-gray-800 dark:text-gray-100">{libelle}</td>
                          <td className="px-2 py-1">{l.destinataires.map(d => (rc.destinataires as Record<string, string>)[d] ?? d).join(', ')}</td>
                          <td className="px-2 py-1">
                            {isAdmin ? (
                              <select aria-label={`${cv.freqLabel} ${libelle}`} value={l.frequence} onChange={e => void changerFrequence(l.code, e.target.value as FrequenceRapport)} className={inp}>
                                {FREQUENCES.map(f => <option key={f} value={f}>{freqs[f]}</option>)}
                              </select>
                            ) : freqs[l.frequence]}
                          </td>
                          <td className="px-2 py-1">
                            {l.derniereEdition ? (
                              <Link href={`/rapports/${l.derniereEdition.id}`} className="text-ebios-700 hover:underline">
                                {new Date(l.derniereEdition.createdAt).toLocaleDateString(locale, { timeZone: 'UTC' })} · {(r.statuts as Record<string, string>)[l.derniereEdition.statut] ?? l.derniereEdition.statut}
                              </Link>
                            ) : l.editionCode ? cv.aucune : cv.aucuneEcheance}
                          </td>
                          <td className="px-2 py-1 tabular-nums">{l.prochaineEcheance ? new Date(l.prochaineEcheance).toLocaleDateString(locale, { timeZone: 'UTC' }) : cv.aucuneEcheance}</td>
                          <td className="px-2 py-1">
                            {l.arretable
                              ? (canWrite && <button type="button" disabled={busy} onClick={() => arreter(l)} aria-label={`${cv.arreter} — ${libelle}`} className="btn-secondary text-xs disabled:opacity-50">{cv.arreter}</button>)
                              : (PAGE_EXPORT[l.code] && <Link href={PAGE_EXPORT[l.code]} className="text-ebios-700 hover:underline">{cv.exporter}</Link>)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ))}
            {freqErreur && <p role="alert" className="text-xs text-red-700">{freqErreur}</p>}
            {!open && error && <p role="alert" className="text-xs text-red-700">{error}</p>}
            {!open && <RapportBloquants bloquants={bloquants} />}
          </>)}
        </section>
      )}
      {livrableDora && (
        <section className="card p-4 flex flex-wrap items-end justify-between gap-3" aria-label={r.livrableDora.titre}>
          <div className="max-w-2xl">
            <h2 className="font-semibold text-gray-800 dark:text-gray-100">{r.livrableDora.titre}</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{r.livrableDora.desc}</p>
          </div>
          <div className="flex items-end gap-2">
            <label className="text-xs text-gray-500">{r.livrableDora.annee}
              <input type="number" min={2023} max={2100} value={anneeDora} onChange={e => setAnneeDora(Number(e.target.value) || new Date().getUTCFullYear())} className={`${inp} block mt-1 w-24`} />
            </label>
            <a href={`/api/reglementaire/reexamen-dora?annee=${anneeDora}`} className="btn-secondary text-sm">{r.livrableDora.telecharger}</a>
          </div>
        </section>
      )}
      <div className="card overflow-x-auto">
        {loading ? <p className="p-5 text-sm text-gray-400">…</p> : editions.length === 0 ? <p className="p-5 text-sm italic text-gray-400">{r.empty}</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase text-gray-500 border-b border-gray-200 dark:border-gray-700">
              <th className="px-4 py-2">{r.colRapport}</th><th className="px-4 py-2">{r.colPeriode}</th><th className="px-4 py-2">{r.colStatut}</th><th className="px-4 py-2">{r.colCree}</th><th className="px-4 py-2" />
            </tr></thead>
            <tbody>
              {editions.map(e => (
                <tr key={e.id} className="border-b border-gray-100 dark:border-gray-800">
                  <td className="px-4 py-2 font-medium text-gray-800 dark:text-gray-100">{catalogue[e.code]?.titre ?? e.code}</td>
                  <td className="px-4 py-2 text-xs tabular-nums">{day(e.periodeDebut)} → {day(e.periodeFin)}</td>
                  <td className="px-4 py-2"><span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${STATUT_BADGE[e.statut] ?? STATUT_BADGE.BROUILLON}`}>{(r.statuts as Record<string, string>)[e.statut] ?? e.statut}</span></td>
                  <td className="px-4 py-2 text-xs text-gray-500">{new Date(e.createdAt).toLocaleDateString(locale)}</td>
                  <td className="px-4 py-2 text-right"><Link href={`/rapports/${e.id}`} className="text-ebios-700 hover:underline text-xs">{r.actions.voir}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <RapportsGabaritsEditor codes={disponibles.map(d => d.code)} />
    </div>
  )
}
