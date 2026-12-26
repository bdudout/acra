'use client'

// ─── Rapports GRC : éditions figées ──────────────────────────────────────────
// Liste des éditions de l'organisation active et génération d'un brouillon
// (rapport × période × langue des libellés). La validation se fait sur la page de
// l'édition (cycle relu → validé → diffusé, quatre-yeux).

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import EnTetePage from '@/components/ui/EnTetePage'
import { CARTES } from '@/components/tableau-cartes'
import ModuleGuide from '@/components/ModuleGuide'
import RapportsGabaritsEditor from '@/components/RapportsGabaritsEditor'
import { PERIODE_PRESETS, periodePreset } from '@/lib/rapport-model'
import { AXES, FREQUENCES, presetPourFrequence, PAGE_EXPORT, type AxeRapport, type FrequenceRapport, type LigneCatalogue } from '@/lib/rapport-catalogue'
import type { ObjetBloquantLien } from '@/lib/rapport-arretes'
import RapportBloquants from '@/components/RapportBloquants'
import Illustration from '@/components/ui/Illustration'

interface EditionRow { id: string; code: string; statut: string; periodeDebut: string; periodeFin: string; createdAt: string }
const inp = 'min-h-10 w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm font-normal dark:bg-gray-900 dark:border-gray-600'
const lbl = 'text-sm font-medium text-gray-700 dark:text-gray-300'
// Mêmes largeurs pour les trois axes du catalogue.
const COLONNES = ['26%', '18%', '17%', '14%', '12%', '13%']
const EDITIONS_VISIBLES = 6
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
  const [toutesEditions, setToutesEditions] = useState(false)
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
    <div>
      <EnTetePage titre={r.title} sousTitre={r.subtitle} actions={canWrite && !open && (
        <button type="button" onClick={() => setOpen(true)} className="btn-primary text-sm inline-flex min-h-10 items-center gap-1.5"><Plus size={16} aria-hidden="true" />{r.generer}</button>
      )} />
      <div className="space-y-5">
      <ModuleGuide guide={r.guide} replie />
      {!loading && !canWrite && <p className="text-sm text-gray-600 dark:text-gray-300">{r.lecteur}</p>}
      {open && (
        <section className="card space-y-4 p-4 sm:p-6" aria-label={r.generer}>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{r.generer}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className={lbl}>{r.choisir}
              <select aria-label={r.choisir} value={code} onChange={e => setCode(e.target.value)} className={`${inp} block mt-1`}>
                {disponibles.map(d => <option key={d.code} value={d.code}>{catalogue[d.code]?.titre ?? d.code}</option>)}
              </select>
            </label>
            <label className={lbl}>{r.periode}
              <select aria-label={r.periode} value={preset} onChange={e => setPreset(e.target.value)} className={`${inp} block mt-1`}>
                {[...PERIODE_PRESETS, 'PERSO'].map(p => <option key={p} value={p}>{presets[p]}</option>)}
              </select>
            </label>
            {preset === 'PERSO' && (<>
              <label className={lbl}>{r.debut}<input type="date" aria-label={r.debut} value={debut} onChange={e => setDebut(e.target.value)} className={`${inp} block mt-1`} /></label>
              <label className={lbl}>{r.fin}<input type="date" aria-label={r.fin} value={fin} onChange={e => setFin(e.target.value)} className={`${inp} block mt-1`} /></label>
            </>)}
            <label className={lbl}>{r.langue}
              <select aria-label={r.langue} value={langue} onChange={e => setLangue(e.target.value)} className={`${inp} block mt-1`}>
                {LANGS.map(l => <option key={l} value={l}>{l.toUpperCase()}</option>)}
              </select>
            </label>
          </div>
          {catalogue[code] && <p className="text-sm text-gray-600 dark:text-gray-300">{catalogue[code].desc}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy || !code} onClick={() => generer()} className="btn-primary text-sm disabled:opacity-50">{r.generate}</button>
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary text-sm">{r.cancel}</button>
            {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
          </div>
          <RapportBloquants bloquants={bloquants} />
        </section>
      )}
      {/* Éditions avant le catalogue : ce sont elles que l'on vient relire ; les plus récentes d'abord. */}
      <section className="card" aria-label={r.editionsTitre}>
        <h2 className="px-4 pt-4 text-xl font-semibold text-gray-900 dark:text-gray-100 sm:px-6 sm:pt-6">{r.editionsTitre}</h2>
        {loading ? <p role="status" className="p-4 text-base text-gray-600 sm:p-6">{t.pagination.chargement}</p> : editions.length === 0 ? <div className="p-4 text-center text-base text-gray-600 sm:p-6"><Illustration id="V10" />{r.empty}</div> : (
          <table className={`${CARTES.table} mt-2`}>
            <thead className="border-b border-gray-200 text-left text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300 max-lg:hidden"><tr>
              <th scope="col" className="py-2 pr-3 pl-6 font-semibold">{r.colRapport}</th><th scope="col" className="px-3 py-2 font-semibold">{r.colPeriode}</th><th scope="col" className="px-3 py-2 font-semibold">{r.colStatut}</th><th scope="col" className="px-3 py-2 font-semibold">{r.colCree}</th><th scope="col" className="px-3 py-2 font-semibold"><span className="sr-only">{cv.action}</span></th>
            </tr></thead>
            <tbody className={CARTES.tbody}>
              {(toutesEditions ? editions : editions.slice(0, EDITIONS_VISIBLES)).map(e => (
                <tr key={e.id} className={CARTES.tr}>
                  <td className={`${CARTES.td} ${CARTES.large} text-base font-medium text-gray-900 dark:text-gray-100 lg:pl-6`}>{catalogue[e.code]?.titre ?? e.code}</td>
                  <td data-libelle={r.colPeriode} className={`${CARTES.td} ${CARTES.libelle} tabular-nums`}>{day(e.periodeDebut)} → {day(e.periodeFin)}</td>
                  <td data-libelle={r.colStatut} className={`${CARTES.td} ${CARTES.libelle}`}><span className={`inline-block rounded-full px-2.5 py-0.5 text-sm font-medium ${STATUT_BADGE[e.statut] ?? STATUT_BADGE.BROUILLON}`}>{(r.statuts as Record<string, string>)[e.statut] ?? e.statut}</span></td>
                  <td data-libelle={r.colCree} className={`${CARTES.td} ${CARTES.libelle} text-gray-600 dark:text-gray-300`}>{new Date(e.createdAt).toLocaleDateString(locale)}</td>
                  <td className={`${CARTES.td} lg:pr-6 lg:text-right`}><Link href={`/rapports/${e.id}`} className="inline-flex min-h-6 items-center font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11">{r.actions.voir}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {editions.length > EDITIONS_VISIBLES && (
          <div className="border-t border-gray-200 px-4 py-3 dark:border-gray-700 sm:px-6">
            <button type="button" aria-expanded={toutesEditions} onClick={() => setToutesEditions(o => !o)} className="btn-secondary text-sm">{toutesEditions ? r.editionsMoins : r.editionsToutes.replace('{n}', String(editions.length))}</button>
          </div>
        )}
      </section>
      {lignes && (
        <section className="card space-y-4 p-4 sm:p-6" aria-label={cv.titre}>
          <button type="button" aria-expanded={catOuvert} onClick={() => setCatOuvert(o => !o)} aria-label={catOuvert ? cv.replier : cv.deplier} className="flex min-h-11 items-center gap-1.5 text-left">
            {catOuvert ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{cv.titre}</h2>
          </button>
          {catOuvert && (<>
            <p className="text-sm text-gray-600 dark:text-gray-300">{cv.desc}</p>
            {AXES.every(a => lignes[a].length === 0) && <p className="text-base text-gray-600">{cv.vide}</p>}
            {AXES.filter(a => lignes[a].length > 0).map(axe => (
              <div key={axe}>
                <h3 className="mb-1 text-base font-semibold text-gray-800 dark:text-gray-100">{(rc.axes as Record<string, string>)[axe]}</h3>
                <table className={`${CARTES.table} lg:table-fixed`}>
                  <colgroup>{COLONNES.map((l, i) => <col key={i} style={{ width: l }} />)}</colgroup>
                  <thead className="border-b border-gray-200 text-left text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300 max-lg:hidden"><tr>
                    {[cv.rapport, cv.dest, cv.freq, cv.der, cv.pro, cv.action].map(c => <th key={c} scope="col" className="px-3 py-2 align-bottom font-semibold">{c}</th>)}
                  </tr></thead>
                  <tbody className={CARTES.tbody}>
                    {lignes[axe].map(l => {
                      const libelle = (rc.libelles as Record<string, string>)[l.code] ?? l.code
                      const freqs = rc.frequences as Record<string, string>
                      return (
                        <tr key={l.code} className={`${CARTES.tr} max-lg:px-0`}>
                          <td className={`${CARTES.td} ${CARTES.large} font-medium text-gray-900 dark:text-gray-100 max-lg:text-base wrap-break-word`}>{libelle}</td>
                          <td data-libelle={cv.dest} className={`${CARTES.td} ${CARTES.libelle}`}>{l.destinataires.map(d => (rc.destinataires as Record<string, string>)[d] ?? d).join(', ')}</td>
                          <td data-libelle={cv.freq} className={`${CARTES.td} ${CARTES.libelle}`}>
                            {isAdmin ? (
                              <select aria-label={`${cv.freqLabel} ${libelle}`} value={l.frequence} onChange={e => void changerFrequence(l.code, e.target.value as FrequenceRapport)} className={inp}>
                                {FREQUENCES.map(f => <option key={f} value={f}>{freqs[f]}</option>)}
                              </select>
                            ) : freqs[l.frequence]}
                          </td>
                          <td data-libelle={cv.der} className={`${CARTES.td} ${CARTES.libelle}`}>
                            {l.derniereEdition ? (
                              <Link href={`/rapports/${l.derniereEdition.id}`} className="text-ebios-700 hover:underline">
                                {new Date(l.derniereEdition.createdAt).toLocaleDateString(locale, { timeZone: 'UTC' })} · {(r.statuts as Record<string, string>)[l.derniereEdition.statut] ?? l.derniereEdition.statut}
                              </Link>
                            ) : l.editionCode ? cv.aucune : cv.aucuneEcheance}
                          </td>
                          <td data-libelle={cv.pro} className={`${CARTES.td} ${CARTES.libelle} tabular-nums`}>{l.prochaineEcheance ? new Date(l.prochaineEcheance).toLocaleDateString(locale, { timeZone: 'UTC' }) : cv.aucuneEcheance}</td>
                          <td className={`${CARTES.td} ${CARTES.large}`}>
                            {l.arretable
                              ? (canWrite && <button type="button" disabled={busy} onClick={() => arreter(l)} aria-label={`${cv.arreter} — ${libelle}`} className="btn-secondary whitespace-nowrap px-3! text-sm disabled:opacity-50 pointer-coarse:min-h-11">{cv.arreter}</button>)
                              : (PAGE_EXPORT[l.code] && <Link href={PAGE_EXPORT[l.code]} className="text-ebios-700 hover:underline">{cv.exporter}</Link>)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ))}
            {freqErreur && <p role="alert" className="text-sm text-red-700">{freqErreur}</p>}
            {!open && error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {!open && <RapportBloquants bloquants={bloquants} />}
          </>)}
        </section>
      )}
      {livrableDora && (
        <section className="card flex flex-wrap items-end justify-between gap-4 p-4 sm:p-6" aria-label={r.livrableDora.titre}>
          <div className="max-w-2xl">
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{r.livrableDora.titre}</h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{r.livrableDora.desc}</p>
          </div>
          <div className="flex items-end gap-2">
            <label className={lbl}>{r.livrableDora.annee}
              <input type="number" min={2023} max={2100} value={anneeDora} onChange={e => setAnneeDora(Number(e.target.value) || new Date().getUTCFullYear())} className={`${inp} block mt-1 w-28!`} />
            </label>
            <a href={`/api/reglementaire/reexamen-dora?annee=${anneeDora}`} className="btn-secondary text-sm">{r.livrableDora.telecharger}</a>
          </div>
        </section>
      )}
      <RapportsGabaritsEditor codes={disponibles.map(d => d.code)} />
      </div>
    </div>
  )
}
