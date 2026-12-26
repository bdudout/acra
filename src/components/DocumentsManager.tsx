'use client'

// ─── GED : documents & preuves ────────────────────────────────────────────────
//
// Gestion documentaire : documents typés (politique, procédure, preuve…) et
// portés (organisation, référentiel, risque…), créés depuis un modèle
// (lib/document-templates) ou téléversés. Upload/téléchargement, versions,
// dates de revue. Cf. lib/document et /api/.../documents.

import { Plus, Trash2, Download, AlertTriangle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import ConfirmDialog from '@/components/ConfirmDialog'
import EnTetePage from '@/components/ui/EnTetePage'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { DOCUMENT_TYPES, DOCUMENT_PORTEES } from '@/lib/document'
import { DOCUMENT_TEMPLATES } from '@/lib/document-templates'
import Pagination from '@/components/Pagination'
import { useListePaginee } from '@/lib/use-liste-paginee'
import type { MetaPagination } from '@/lib/pagination'
import Illustration from '@/components/ui/Illustration'

interface Doc {
  id: string; titre: string; type: string; portee: string; referentielCode: string | null; risqueId: string | null
  version: string | null; description: string | null; dateDocument: string | null; dateRevue: string | null
  fichierNom: string; mime: string; taille: number; createdAt: string
}
interface ReponseDocuments { documents: Doc[]; pagination?: MetaPagination; synthese?: { total: number; titresModeles: string[] } }
interface RefLite { code: string; nom: string; source: string }
interface RiskLite { id: string; intitule: string }

const emptyForm = { titre: '', type: 'PSSI', portee: 'ORG', referentielId: '', risqueId: '', version: '', description: '', dateDocument: '', dateRevue: '' }

/** Taille dans la langue de l'utilisateur (« 85 o », « 12 Ko » ou « 12 kB », « 1,5 Mo »). */
function humanSize(n: number, locale: string): string {
  const [valeur, unit] = n < 1024 ? [n, 'byte'] : n < 1024 * 1024 ? [Math.round(n / 1024), 'kilobyte'] : [n / 1024 / 1024, 'megabyte']
  const nom = new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: unit === 'byte' ? 'narrow' : 'short' }).formatToParts(valeur).find(p => p.type === 'unit')?.value ?? ''
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(valeur)}\u00a0${nom}`
}

export default function DocumentsManager({ canManage }: { canManage: boolean }) {
  const { t, locale } = useTranslation()
  const d = t.documents
  // Lot V1 : liste paginée côté serveur (recherche, filtre de type, tri et page dans l'URL).
  const liste = useListePaginee<ReponseDocuments>('/api/documents')
  const docs = liste.data?.documents ?? []
  const synthese = liste.data?.synthese ?? null
  const [refs, setRefs] = useState<RefLite[]>([])
  const [risks, setRisks] = useState<RiskLite[]>([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ ...emptyForm })
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)

  // Libellés des rattachements (référentiels, risques) : chargés une fois.
  useEffect(() => {
    Promise.all([
      fetch('/api/referentiels').then(x => x.ok ? x.json() : null).catch(() => null),
      fetch('/api/risk-items?vue=options').then(x => x.ok ? x.json() : null).catch(() => null),
    ]).then(([rr, qq]) => {
      setRefs(rr?.referentiels ?? [])
      setRisks((qq?.risks ?? []).map((r: RiskLite) => ({ id: r.id, intitule: r.intitule })))
    })
  }, [])
  const reload = () => liste.recharger()
  const loading = liste.loading && !liste.data

  function openCreate() { setForm({ ...emptyForm }); setFile(null); setErr(null); setShowForm(true) }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!file) { setErr(d.errorFile); return }
    setBusy(true); setErr(null)
    const fd = new FormData()
    fd.append('file', file)
    fd.append('titre', form.titre); fd.append('type', form.type); fd.append('portee', form.portee)
    if (form.portee === 'REFERENTIEL') fd.append('referentielId', form.referentielId)
    if (form.portee === 'RISQUE') fd.append('risqueId', form.risqueId)
    fd.append('version', form.version); fd.append('description', form.description)
    if (form.dateDocument) fd.append('dateDocument', form.dateDocument)
    if (form.dateRevue) fd.append('dateRevue', form.dateRevue)
    const res = await fetch('/api/documents', { method: 'POST', body: fd })
    setBusy(false)
    if (!res.ok) {
      const j = await res.json().catch(() => ({}))
      const map: Record<string, string> = {
        titre_requis: d.errorRequired, fichier_requis: d.errorFile, fichier_trop_gros: d.errorTooBig,
        mime_interdit: d.errorMime, referentiel_requis: d.errorRefRequired, risque_requis: d.errorRisqueRequired,
      }
      setErr(map[j.error] ?? apiErrorMessage(j.error, t, 'Erreur'))
      return
    }
    setShowForm(false); reload()
  }
  async function del(id: string) { await fetch(`/api/documents/${id}`, { method: 'DELETE' }); setConfirmDel(null); reload() }

  // Modèles d'annexes (PAS, DPA, réversibilité…) : insertion en un clic comme document éditable.
  const [insertingTpl, setInsertingTpl] = useState<string | null>(null)
  // « Déjà ajouté » : calculé par le serveur sur toute la bibliothèque (pas sur la seule page).
  const docTitres = new Set(synthese?.titresModeles ?? [])
  async function insertTemplate(id: string) {
    setInsertingTpl(id); setErr(null)
    const res = await fetch('/api/documents/template', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ templateId: id }),
    })
    setInsertingTpl(null)
    if (!res.ok && res.status !== 409) { const j = await res.json().catch(() => ({})); setErr(apiErrorMessage(j.error, t, 'Erreur')) }
    reload()
  }

  const inputCls = 'w-full min-h-10 px-3 py-2 text-base border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-ebios-500'
  const jour = (s: string | null) => (s ? new Date(s).toLocaleDateString(locale) : '—')
  // Tableau : une carte par document sur téléphone, avec le nom de chaque champ.
  const cellule = 'px-4 py-3 align-top max-sm:block max-sm:px-0 max-sm:py-0.5'
  const etiquette = (nom: string) => <span className="mr-1 text-sm text-gray-600 sm:hidden">{nom} :</span>
  const refLabel = (code: string | null) => (code ? (refs.find(r => r.code === code)?.nom ?? code) : '—')

  if (loading) return <div className="text-center py-12 text-gray-500">{t.loading}</div>

  return (
    <div className="space-y-6">
      <EnTetePage titre={d.title} sousTitre={<p className="max-w-3xl">{d.subtitle}</p>} actions={canManage && (
        <button type="button" onClick={openCreate} className="btn-primary inline-flex items-center gap-2 text-sm"><Plus size={16} aria-hidden="true" /> {d.add}</button>
      )} />

      {!canManage && (
        <p className="text-sm text-gray-600">{d.readOnly}</p>
      )}

      {/* Modèles d'annexes contractuelles classiques — insérables en un clic. */}
      {canManage && !showForm && (
        <SectionRepliable titre={d.templates.title} niveau={2}>
              <p className="mb-3 text-sm text-gray-600">{d.templates.hint}</p>
              {err && <p role="alert" className="mb-3 text-sm text-red-700">{err}</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                {DOCUMENT_TEMPLATES.map(tpl => {
                  const deja = docTitres.has(tpl.titre)
                  return (
                    <div key={tpl.id} className="flex items-start justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-base font-medium text-gray-900">{tpl.titre}</div>
                        <div className="mt-0.5 text-sm text-gray-600">{tpl.description}</div>
                      </div>
                      {deja ? (
                        <span className="mt-0.5 whitespace-nowrap text-sm text-green-700">{d.templates.added}</span>
                      ) : (
                        <button onClick={() => insertTemplate(tpl.id)} disabled={insertingTpl === tpl.id}
                          className="min-h-6 whitespace-nowrap text-sm font-medium text-ebios-700 hover:underline disabled:opacity-50 pointer-coarse:min-h-11">
                          {insertingTpl === tpl.id ? d.templates.inserting : d.templates.insert}
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
        </SectionRepliable>
      )}

      {showForm && canManage && (
        <form onSubmit={save} className="card p-5 space-y-4">
          {err && <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 rounded-lg px-3 py-2 text-sm"><AlertTriangle size={14} className="inline align-[-0.15em] mr-1" aria-hidden="true" /> {err}</div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.fichier}</span>
              <input type="file" onChange={e => setFile(e.target.files?.[0] ?? null)} className={`mt-1 ${inputCls}`} required />
              <span className="mt-1 block text-sm text-gray-600">{d.fichierHint}</span></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.titre}</span>
              <input className={`mt-1 ${inputCls}`} value={form.titre} onChange={e => setForm({ ...form, titre: e.target.value })} required /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.type}</span>
              <select className={`mt-1 ${inputCls}`} value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
                {DOCUMENT_TYPES.map(ty => <option key={ty} value={ty}>{d.typeOpt[ty]}</option>)}
              </select></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.portee}</span>
              <select className={`mt-1 ${inputCls}`} value={form.portee} onChange={e => setForm({ ...form, portee: e.target.value })}>
                {DOCUMENT_PORTEES.map(p => <option key={p} value={p}>{d.porteeOpt[p]}</option>)}
              </select></label>
            {['PSSI', 'POLITIQUE'].includes(form.type) && form.portee !== 'REFERENTIEL' && (
              <p className="text-sm text-gray-700">{d.linkRefHint}</p>
            )}
            {form.portee === 'REFERENTIEL' && (
              <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.referentiel}</span>
                <select className={`mt-1 ${inputCls}`} value={form.referentielId} onChange={e => setForm({ ...form, referentielId: e.target.value })} required>
                  <option value="">—</option>
                  {refs.map(r => <option key={r.code} value={r.code}>{r.nom}{r.source === 'CUSTOM' ? '' : ' ·'}</option>)}
                </select></label>
            )}
            {form.portee === 'RISQUE' && (
              <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.risque}</span>
                <select className={`mt-1 ${inputCls}`} value={form.risqueId} onChange={e => setForm({ ...form, risqueId: e.target.value })} required>
                  <option value="">—</option>
                  {risks.map(r => <option key={r.id} value={r.id}>{r.intitule}</option>)}
                </select></label>
            )}
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.version}</span>
              <input className={`mt-1 ${inputCls}`} value={form.version} onChange={e => setForm({ ...form, version: e.target.value })} placeholder="v1.0" /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.dateDocument}</span>
              <input type="date" className={`mt-1 ${inputCls}`} value={form.dateDocument} onChange={e => setForm({ ...form, dateDocument: e.target.value })} /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.dateRevue}</span>
              <input type="date" className={`mt-1 ${inputCls}`} value={form.dateRevue} onChange={e => setForm({ ...form, dateRevue: e.target.value })} /></label>
            <label className="block sm:col-span-2"><span className="text-sm text-gray-700 dark:text-gray-300">{d.champ.description}</span>
              <input className={`mt-1 ${inputCls}`} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn-primary text-sm">{busy ? d.uploading : t.save}</button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary text-sm py-2 px-4">{t.cancel}</button>
          </div>
        </form>
      )}

      {(synthese?.total ?? 0) > 0 && (
        <div className="flex flex-wrap gap-2 items-center">
          <input value={liste.recherche} onChange={e => liste.setRecherche(e.target.value)} placeholder={t.search} aria-label={t.search} className="min-h-10 rounded-lg border border-gray-300 bg-white px-3 py-2 text-base pointer-coarse:min-h-11 dark:bg-gray-800 dark:border-gray-600 min-w-[200px] max-sm:w-full" />
          <select value={liste.param('type')} onChange={e => liste.definir({ type: e.target.value })} aria-label={d.champ.type} className="min-h-10 rounded-lg border border-gray-300 bg-white px-3 py-2 text-base pointer-coarse:min-h-11 dark:bg-gray-800 dark:border-gray-600">
            <option value="">{d.champ.type}</option>
            {DOCUMENT_TYPES.map(ty => <option key={ty} value={ty}>{d.typeOpt[ty]}</option>)}
          </select>
          <select value={liste.param('portee')} onChange={e => liste.definir({ portee: e.target.value })} aria-label={d.champ.portee} className="min-h-10 rounded-lg border border-gray-300 bg-white px-3 py-2 text-base pointer-coarse:min-h-11 dark:bg-gray-800 dark:border-gray-600">
            <option value="">{d.champ.portee}</option>
            {DOCUMENT_PORTEES.map(p => <option key={p} value={p}>{d.porteeOpt[p]}</option>)}
          </select>
          {(liste.recherche || liste.param('type') || liste.param('portee')) && (
            <button onClick={() => { liste.setRecherche(''); liste.definir({ q: null, type: null, portee: null }) }} className="min-h-6 text-sm text-ebios-700 hover:underline pointer-coarse:min-h-11">✕ {t.filtres.reset}</button>
          )}
        </div>
      )}

      {(synthese?.total ?? 0) === 0 ? (
        <div className="card p-10 text-center text-base text-gray-600"><Illustration id="V6" />{d.empty}</div>
      ) : (
        <div className="card sm:overflow-x-auto">
          <table className="w-full text-base max-sm:block">
            <thead className="border-b border-gray-200 text-sm text-gray-600 max-sm:hidden">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-semibold">{d.col.titre}</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">{d.col.revue}</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">{d.col.type}</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">{d.col.rattachement}</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">{d.col.taille}</th>
                <td></td>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 max-sm:block">
              {docs.map(x => (
                <tr key={x.id} className="max-sm:block max-sm:px-4 max-sm:py-3">
                  <td className={cellule}>
                    <div className="text-gray-900 wrap-break-word"><span className="font-semibold">{x.titre}</span>{x.version && <span className="ml-2 text-sm text-gray-600">{x.version}</span>}</div>
                    <div className="text-sm text-gray-600 break-all">{x.fichierNom}</div>
                  </td>
                  <td className={`${cellule} whitespace-nowrap tabular-nums text-gray-900`}>{etiquette(d.col.revue)}<span>{jour(x.dateRevue)}</span></td>
                  <td className={`${cellule} text-gray-700`}>{etiquette(d.col.type)}<span>{d.typeOpt[x.type as keyof typeof d.typeOpt] ?? x.type}</span></td>
                  <td className={`${cellule} text-gray-700`}>
                    {etiquette(d.col.rattachement)}<span>{x.portee === 'REFERENTIEL' ? refLabel(x.referentielCode) : x.portee === 'RISQUE' ? (risks.find(r => r.id === x.risqueId)?.intitule ?? d.porteeOpt.RISQUE) : d.porteeOpt.ORG}</span>
                  </td>
                  <td className={`${cellule} whitespace-nowrap tabular-nums text-gray-700 sm:text-right`}>{etiquette(d.col.taille)}<span>{humanSize(x.taille, locale)}</span></td>
                  <td className={`${cellule} max-sm:pt-2`}>
                    <div className="flex items-center gap-1 max-sm:-ml-2 sm:justify-end">
                      <a href={`/api/documents/${x.id}/download`} aria-label={`${d.download} — ${x.titre}`}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ebios-700 hover:bg-gray-100 pointer-coarse:min-h-11"><Download size={16} aria-hidden="true" /> {d.download}</a>
                      {canManage && <button type="button" onClick={() => setConfirmDel(x.id)} aria-label={`${t.delete} — ${x.titre}`} title={t.delete}
                        className="inline-flex size-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 hover:text-red-700 pointer-coarse:size-11"><Trash2 size={16} aria-hidden="true" /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-gray-200 px-4"><Pagination pagination={liste.pagination} onPage={page => liste.definir({ page })} onTaille={taille => liste.definir({ taille })} /></div>
        </div>
      )}

      {confirmDel && (
        <ConfirmDialog message={d.deleteConfirm} confirmLabel={t.delete} onConfirm={() => del(confirmDel)} onCancel={() => setConfirmDel(null)} />
      )}
    </div>
  )
}
