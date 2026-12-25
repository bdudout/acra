'use client'

// ─── Édition d'un rapport : contenu figé + cycle de validation ───────────────
// Rend les sections (indicateurs, tableaux) dans la langue du lecteur ; les actions
// (relire, valider, diffuser, régénérer, supprimer) dépendent du statut et des droits.
// Imprimable en PDF depuis le navigateur ; export Excel côté serveur.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Download, Printer } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import { STATUT_BADGE } from '@/components/RapportsManager'
import { resoudreCellule, titreSection, libelleKpi, libelleColonne, formaterKpi } from '@/lib/rapport-render'
import type { RapportContenu } from '@/lib/rapport-model'
import { appliquerGabarit, masquerContenu, type GabaritRapport } from '@/lib/rapport-masquage'
import type { DeltaKpi, ObjetBloquantLien } from '@/lib/rapport-arretes'
import EnTetePage from '@/components/ui/EnTetePage'
import RapportBloquants from '@/components/RapportBloquants'

interface Edition {
  id: string; code: string; statut: string; periodeDebut: string; periodeFin: string; createdById: string; canWrite: boolean
  destinataires?: { nom: string; statut?: string; envoye?: boolean }[]; contenu: RapportContenu; diffuseLe?: string | null
  // Comparaison N vs N-1 (lot G3b) : édition précédente validée ou diffusée et écarts par indicateur (« section.cle »).
  precedente?: { id: string; statut: string; periodeDebut: string; periodeFin: string } | null; deltas?: Record<string, DeltaKpi>
}

/** Écart signé (signe moins typographique), sans décimales superflues. */
const signe = (d: number, locale: string) => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Math.abs(d))}`

export default function RapportView({ id }: { id: string }) {
  const { t, locale } = useTranslation()
  const r = t.rapports
  const router = useRouter()
  const [e, setE] = useState<Edition | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bloquants, setBloquants] = useState<ObjetBloquantLien[]>([])
  const [dest, setDest] = useState('')
  const [masque, setMasque] = useState(false)
  const [gabarits, setGabarits] = useState<Record<string, GabaritRapport>>({})
  const tr = useCallback((key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], t) as string | undefined, [t])
  const catalogue = { ...r.catalogue, ...r.catalogueCtl, ...r.catalogueAud } as Record<string, { titre: string; desc: string }>

  const load = useCallback(() => { fetch(`/api/rapports/${id}`).then(x => (x.ok ? x.json() : null)).then(d => setE(d)).catch(() => setE(null)) }, [id])
  useEffect(() => { load() }, [load])
  useEffect(() => { fetch('/api/rapports/config').then(x => (x.ok ? x.json() : null)).then(d => setGabarits(d?.config?.gabarits ?? {})).catch(() => {}) }, [])

  async function agir(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true); setError(null); setBloquants([])
    const res = await fetch(`/api/rapports/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setBusy(false)
    if (!res || !res.ok) { setError((r.errors as Record<string, string>)[d?.error] ?? apiErrorMessage(d?.error, t, String(res?.status ?? '—'))); setBloquants(Array.isArray(d?.bloquants) ? d.bloquants : []); return }
    load()
  }
  async function supprimer() {
    if (!confirm(`${r.actions.supprimer} ?`)) return
    const res = await fetch(`/api/rapports/${id}`, { method: 'DELETE' }).catch(() => null)
    if (res?.ok) router.push('/rapports')
  }

  if (!e) return <p role="status" className="text-base text-gray-600">{t.pagination.chargement}</p>
  const gabarit = gabarits[e.code]
  const base = appliquerGabarit(e.contenu, gabarit)
  const c = masque ? masquerContenu(base) : base
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { timeZone: 'UTC' })
  const figee = e.statut !== 'BROUILLON'
  const btn = 'btn-secondary inline-flex min-h-10 items-center gap-1.5 text-sm disabled:opacity-50'

  return (
    <article className="space-y-5">
      <EnTetePage className="mb-0!" titre={gabarit?.titre ?? catalogue[e.code]?.titre ?? e.code}
        avant={<span className="print:hidden"><Link href="/rapports" className="inline-flex items-center gap-1 text-ebios-700 hover:underline"><ArrowLeft size={16} aria-hidden="true" />{r.actions.retour}</Link></span>}
        sousTitre={<>
          <p>
            {day(e.periodeDebut)} → {day(e.periodeFin)} · <span className={`rounded-full px-2.5 py-0.5 text-sm font-medium ${STATUT_BADGE[e.statut] ?? STATUT_BADGE.BROUILLON}`}>{(r.statuts as Record<string, string>)[e.statut] ?? e.statut}</span>
            {figee && <span className="ml-2 text-sm">{r.figee}</span>}
          </p>
          {c.qualite && c.qualite.total > 0 && (
            <p className="mt-1 text-sm" title={r.qualiteArr.titre}>
              {r.qualiteArr.part.replace('{p}', String(c.qualite.pourcentBrouillon)).replace('{n}', String(c.qualite.brouillon)).replace('{total}', String(c.qualite.total))}
              {c.qualite.contestees > 0 && ` · ${r.qualiteArr.contestees.replace('{n}', String(c.qualite.contestees))}`}
            </p>
          )}
          {e.precedente && <p className="mt-1 text-sm">{r.precedenteArr.replace('{debut}', day(e.precedente.periodeDebut)).replace('{fin}', day(e.precedente.periodeFin))}</p>}
          {e.diffuseLe && e.destinataires && e.destinataires.length > 0 && <p className="mt-1 text-sm">{e.destinataires.map(d => `${d.nom}${d.statut === 'HORS_ORGANISATION' ? ` (${r.destExterne})` : d.statut === 'A_ENVOYER' ? ` (${d.envoye ? r.destEnvoye : r.destNonEnvoye})` : ''}`).join(', ')}</p>}
        </>} />

      {e.canWrite && (
        <div className="print:hidden space-y-2">
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <RapportBloquants bloquants={bloquants} />
          <div className="flex flex-wrap items-center gap-2">
            {e.statut === 'BROUILLON' && <>
              <button type="button" disabled={busy} onClick={() => agir('RELU')} className="btn-primary min-h-10 text-sm disabled:opacity-50">{r.actions.relire}</button>
              <button type="button" disabled={busy} onClick={() => agir('REGENERER')} className={btn}>{r.actions.regenerer}</button>
              <button type="button" disabled={busy} onClick={supprimer} className="min-h-10 px-3 text-sm font-medium text-red-700 hover:underline dark:text-red-300 sm:ml-4">{r.actions.supprimer}</button>
            </>}
            {e.statut === 'RELU' && <>
              <button type="button" disabled={busy} onClick={() => agir('VALIDE')} className="btn-primary min-h-10 text-sm disabled:opacity-50">{r.actions.valider}</button>
              <button type="button" disabled={busy} onClick={() => agir('BROUILLON')} className={btn}>{r.actions.renvoyer}</button>
            </>}
            {e.statut === 'VALIDE' && (
              <div className="flex flex-wrap items-end gap-2">
                <label className="w-full text-sm text-gray-700 dark:text-gray-300 sm:w-96">{r.destinataires}
                  <input aria-label={r.destinataires} value={dest} onChange={ev => setDest(ev.target.value)} className="mt-1 block min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:bg-gray-900 dark:border-gray-600" />
                </label>
                <button type="button" disabled={busy} onClick={() => agir('DIFFUSE', { destinataires: dest.split(',').map(x => x.trim()).filter(Boolean) })} className="btn-primary min-h-10 text-sm disabled:opacity-50">{r.actions.diffuser}</button>
              </div>
            )}
          </div>
          {e.statut === 'VALIDE' && <p className="text-sm text-gray-600 dark:text-gray-300">{r.diffuseHint} {r.diffuseEmailHint}</p>}
        </div>
      )}

      {/* Anonymisation et sorties ensemble, juste au-dessus du document ; rien de cette barre ne s'imprime. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800 print:hidden">
        <label className="mr-auto inline-flex min-h-10 items-center gap-2 text-sm text-gray-700 dark:text-gray-200" title={r.masquerHint}><input type="checkbox" className="size-4" checked={masque} onChange={ev => setMasque(ev.target.checked)} />{r.masquer}</label>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/rapports/${id}/export?lang=${locale}${masque ? '&masque=1' : ''}`} className={btn}><Download size={16} aria-hidden="true" />{r.actions.excel}</a>
          <a href={`/api/rapports/${id}/export?format=pdf&lang=${locale}${masque ? '&masque=1' : ''}`} className={btn}><Download size={16} aria-hidden="true" />{r.actions.pdf}</a>
          <button type="button" onClick={() => window.print()} className={btn}><Printer size={16} aria-hidden="true" />{r.actions.imprimer}</button>
        </div>
      </div>

      {gabarit?.introduction && <p className="max-w-3xl text-base text-gray-700 dark:text-gray-300 whitespace-pre-line">{gabarit.introduction}</p>}

      {c.sections.map(s => (
        <section key={s.id} className="card break-inside-avoid p-4 sm:p-6" aria-label={titreSection(s.id, tr)}>
          <h2 className="mb-4 text-xl font-semibold text-gray-900 dark:text-gray-100">{titreSection(s.id, tr)}</h2>
          {s.blocs.map((b, i) => b.type === 'kpis' ? (
            <dl key={i} className="grid grid-cols-2 gap-4 sm:grid-cols-4 not-last:mb-4">
              {b.items.map(k => {
                const d = e.deltas?.[`${s.id}.${k.cle}`]
                return (
                  <div key={k.cle}><dt className="text-sm text-gray-600 dark:text-gray-300">{libelleKpi(k.cle, tr)}</dt>
                    <dd className={`text-2xl font-bold tabular-nums ${k.alerte ? 'text-red-700 dark:text-red-300' : 'text-gray-800 dark:text-gray-100'}`}>{formaterKpi(k, c.deviseReference, locale, tr)}
                      {d && <span className="ml-1.5 text-sm font-normal text-gray-600 dark:text-gray-300" title={r.deltaArr}>{signe(d.delta, locale)}</span>}</dd></div>
                )
              })}
            </dl>
          ) : b.type === 'tableau' ? (
            <div key={i} className="overflow-x-auto">
              {b.lignes.length === 0 ? <p className="text-sm text-gray-600">—</p> : (
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-sm text-gray-600 dark:text-gray-300 border-b border-gray-200 dark:border-gray-700">
                    {b.colonnes.map(col => <th key={col} scope="col" className="py-2 pr-4 align-bottom font-semibold">{libelleColonne(col, tr)}</th>)}
                  </tr></thead>
                  <tbody>
                    {b.lignes.map((l, k) => (
                      <tr key={k} className="border-b border-gray-100 dark:border-gray-800">
                        {l.map((cell, j) => <td key={j} className="py-2 pr-4 align-top tabular-nums">{resoudreCellule(cell, tr)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : <p key={i} className="text-sm text-amber-700 dark:text-amber-300">{tr(b.cle) ?? b.cle}</p>)}
        </section>
      ))}
      <p className="text-sm text-gray-600 dark:text-gray-300">{new Date(c.genereLe).toLocaleString(locale)}</p>
    </article>
  )
}
