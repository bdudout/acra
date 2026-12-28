'use client'

// ─── Registre des traitements (RGPD / ROPA) ───────────────────────────────────
//
// Registre des activités de traitement (art. 30 RGPD) : finalité, base légale
// (lib/ropa), catégories de personnes/données, destinataires, transferts hors
// UE, durée de conservation, mesures de sécurité. Évalue la complétude et le
// besoin d'AIPD (PIA). Cf. /api/.../ropa.

import { Fragment, useEffect, useState } from 'react'
import Link from 'next/link'
import AipdSuiviPanel from '@/components/AipdSuiviPanel'
import { ShieldCheck, AlertTriangle, CheckCircle2, Plus, Download } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { BASES_LEGALES, CRITERES_AIPD, type CritereAipd } from '@/lib/ropa'
import { detectRgpdArt9, detectPersonnesVulnerables } from '@/lib/rgpd-sensitive'
import RopaCataloguePanel from '@/components/RopaCataloguePanel'
import RevuePeriodiqueChamp from '@/components/RevuePeriodiqueChamp'
import RopaIdentiteCard, { type DonneesIdentite } from '@/components/RopaIdentiteCard'
import EnTetePage from '@/components/ui/EnTetePage'
import MenuActions from '@/components/ui/MenuActions'
import { useFocusFormulaire } from '@/lib/use-focus-formulaire'
import Illustration from '@/components/ui/Illustration'

interface Evaluation { complet: boolean; champsManquants: string[]; pia: { requis: boolean; niveau?: 'REQUISE' | 'A_EXAMINER' | 'NON'; motifs: string[] }; alerteAipd?: 'A_LANCER' | 'JUSTIFICATION_REQUISE' | null }
interface Traitement {
  id: string; nom: string; finalite: string; baseLegale: string
  categoriesPersonnes: string[]; categoriesDonnees: string[]; destinataires: string[]
  transfertHorsUE: boolean; paysTransfert?: string; garantiesTransfert?: string
  dureeConservation: string; mesuresSecurite: string[]
  grandeEchelle?: boolean; surveillanceSystematique?: boolean; criteresAipd?: string[]
  // Suivi de l'AIPD (art. 35-36).
  aipdStatut?: string | null; aipdAnalyseId?: string | null; aipdDate?: string | null; aipdJustification?: string; aipdConsultationPrealable?: boolean
  aipdAnalyse?: { id: string; nom: string } | null
  // Revue périodique (lib/revues).
  derniereRevue?: string | null; createdAt?: string
  evaluation: Evaluation
}
type Form = {
  nom: string; finalite: string; baseLegale: string
  categoriesPersonnes: string; categoriesDonnees: string; destinataires: string; mesuresSecurite: string
  dureeConservation: string; transfertHorsUE: boolean; paysTransfert: string; garantiesTransfert: string
  grandeEchelle: boolean; surveillanceSystematique: boolean; criteresAipd: string[]
  derniereRevue: string
}
const EMPTY: Form = {
  nom: '', finalite: '', baseLegale: '', categoriesPersonnes: '', categoriesDonnees: '', destinataires: '',
  mesuresSecurite: '', dureeConservation: '', transfertHorsUE: false, paysTransfert: '', garantiesTransfert: '',
  grandeEchelle: false, surveillanceSystematique: false, criteresAipd: [], derniereRevue: '',
}
const toArr = (s: string) => s.split(/[,;\n]/).map(x => x.trim()).filter(Boolean)
const toStr = (a: string[]) => (a ?? []).join(', ')

export default function RopaManager() {
  const { t, locale } = useTranslation()
  const r = t.ropa
  // Libellés des champs de l'art. 30 (codes renvoyés par lib/ropa) et des motifs d'AIPD (art. 35).
  const libelleChamp: Record<string, string> = {
    nom: r.fNom, finalite: r.fFinalite, categoriesPersonnes: r.fPersonnes, categoriesDonnees: r.fDonnees, destinataires: r.fDestinataires,
    dureeConservation: r.fDuree, mesuresSecurite: r.fMesures, garantiesTransfert: r.fGaranties,
  }
  const libelleMotif = (m: string) => (r.criteres as Record<string, string>)[m] ?? m
  const [items, setItems] = useState<Traitement[]>([])
  const [synthese, setSynthese] = useState({ total: 0, complets: 0, piaRequis: 0, aipdALancer: 0 })
  const [suiviId, setSuiviId] = useState<string | null>(null)
  const [peutCreerAnalyse, setPeutCreerAnalyse] = useState(false)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<Form>(EMPTY)
  const [editId, setEditId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const formRef = useFocusFormulaire<HTMLDivElement>(showForm ? editId ?? 'nouveau' : null)
  const [identite, setIdentite] = useState<DonneesIdentite | null>(null)
  const identiteComplete = identite?.effective.manquants.length === 0
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    const d = await fetch('/api/ropa').then(x => x.ok ? x.json() : { traitements: [] }).catch(() => ({ traitements: [] }))
    setItems(d.traitements ?? []); setSynthese({ aipdALancer: 0, ...(d.synthese ?? { total: 0, complets: 0, piaRequis: 0 }) }); setPeutCreerAnalyse(!!d.peutCreerAnalyse); setLoading(false)
  }
  useEffect(() => { reload() }, [])

  const inp = 'px-2 py-1.5 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-base w-full'
  // Sous 1024 px, chaque traitement devient une carte : les rôles ARIA gardent la structure de tableau.
  const cellule = 'block py-1 lg:table-cell lg:px-3 lg:py-3'
  const intitule = (texte: string) => <span className="mr-1 text-gray-600 lg:hidden dark:text-gray-300">{texte} :</span>

  function openCreate() { setForm(EMPTY); setEditId(null); setError(null); setShowForm(true) }
  function openEdit(x: Traitement) {
    setEditId(x.id); setError(null); setShowForm(true)
    setForm({
      nom: x.nom, finalite: x.finalite, baseLegale: x.baseLegale,
      categoriesPersonnes: toStr(x.categoriesPersonnes), categoriesDonnees: toStr(x.categoriesDonnees),
      destinataires: toStr(x.destinataires), mesuresSecurite: toStr(x.mesuresSecurite),
      dureeConservation: x.dureeConservation, transfertHorsUE: !!x.transfertHorsUE, paysTransfert: x.paysTransfert ?? '',
      garantiesTransfert: x.garantiesTransfert ?? '', grandeEchelle: !!x.grandeEchelle, surveillanceSystematique: !!x.surveillanceSystematique, criteresAipd: x.criteresAipd ?? [],
      derniereRevue: x.derniereRevue ? x.derniereRevue.slice(0, 10) : '',
    })
  }

  // Catégories particulières (art. 9) détectées dans les catégories de données saisies : critère « données sensibles » déduit.
  const sensiblesDetectees = detectRgpdArt9(toArr(form.categoriesDonnees).map(nom => ({ nom }))).length > 0
  // Personnes vulnérables (WP248 critère 7 : patients, mineurs, salariés, personnes âgées…) déduites des catégories de personnes.
  const vulnerablesDetectees = detectPersonnesVulnerables(toArr(form.categoriesPersonnes))
  function basculerCritere(c: CritereAipd, actif: boolean) {
    if (c === 'GRANDE_ECHELLE') return setForm(f => ({ ...f, grandeEchelle: actif }))
    if (c === 'SURVEILLANCE') return setForm(f => ({ ...f, surveillanceSystematique: actif }))
    setForm(f => ({ ...f, criteresAipd: actif ? [...f.criteresAipd.filter(x => x !== c), c] : f.criteresAipd.filter(x => x !== c) }))
  }

  async function submit() {
    if (!form.nom.trim()) { setError(r.err_nom); return }
    setBusy(true); setError(null)
    const payload = {
      nom: form.nom, finalite: form.finalite, baseLegale: form.baseLegale,
      categoriesPersonnes: toArr(form.categoriesPersonnes), categoriesDonnees: toArr(form.categoriesDonnees),
      destinataires: toArr(form.destinataires), mesuresSecurite: toArr(form.mesuresSecurite),
      dureeConservation: form.dureeConservation, transfertHorsUE: form.transfertHorsUE,
      paysTransfert: form.paysTransfert, garantiesTransfert: form.garantiesTransfert,
      grandeEchelle: form.grandeEchelle, surveillanceSystematique: form.surveillanceSystematique,
      // Grande échelle et surveillance restent portées par leurs champs ; les autres critères WP248 sont listés.
      criteresAipd: form.criteresAipd.filter(c => c !== 'GRANDE_ECHELLE' && c !== 'SURVEILLANCE'),
      derniereRevue: form.derniereRevue,
    }
    const res = await fetch(editId ? `/api/ropa/${editId}` : '/api/ropa', {
      method: editId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    })
    setBusy(false)
    if (!res.ok) { setError(r.err_generic); return }
    setForm(EMPTY); setEditId(null); setShowForm(false); reload()
  }
  async function remove(id: string) {
    if (!confirm(r.deleteConfirm)) return
    await fetch(`/api/ropa/${id}`, { method: 'DELETE' }); reload()
  }

  return (
    <div>
      <EnTetePage
        titre={<><ShieldCheck size={28} className="mr-2 inline align-[-0.05em]" aria-hidden="true" />{r.title}</>}
        sousTitre={r.subtitle}
        actions={<>
          {/* Art. 30 §4 : le registre est mis à la disposition de l'autorité de contrôle sur demande. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- téléchargement servi par une route API, pas une page */}
          {items.length > 0 && <a href="/api/ropa/export" className="btn-secondary inline-flex items-center gap-1.5 text-sm"><Download size={16} aria-hidden="true" />{r.exporter}</a>}
          {!showForm && <button type="button" onClick={openCreate} className="btn-primary inline-flex items-center gap-1.5 text-sm"><Plus size={16} aria-hidden="true" />{r.add}</button>}
        </>}
      />

      {/* Mention obligatoire (art. 30 §1 a) : avant le registre tant qu'elle est incomplète, repliée après lui ensuite. */}
      {!identiteComplete && <RopaIdentiteCard onCharge={setIdentite} />}

      {/* Synthèse */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([[r.kTotal, synthese.total], [r.kComplets, synthese.complets], [r.kPia, synthese.piaRequis], [r.aipd.kALancer, synthese.aipdALancer]] as const).map(([libelle, n], i) => (
          <div key={libelle} className="card p-4">
            <div className={`text-2xl font-bold tabular-nums ${i === 3 && n > 0 ? 'text-red-700 dark:text-red-300' : 'text-gray-900 dark:text-gray-100'}`}>{n}</div>
            <div className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">{libelle}</div>
          </div>
        ))}
      </div>

      <RopaCataloguePanel onImported={reload} />

      {/* Formulaire */}
      {showForm && (
        <div ref={formRef} className="card mb-6 scroll-mt-28 space-y-4 p-4 sm:p-6">
          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="text-sm text-gray-700 dark:text-gray-200">{r.fNom}<input value={form.nom} onChange={e => setForm(f => ({ ...f, nom: e.target.value }))} className={`${inp} mt-1`} /></label>
            <label className="text-sm text-gray-700 dark:text-gray-200">{r.fBase}
              <select value={form.baseLegale} onChange={e => setForm(f => ({ ...f, baseLegale: e.target.value }))} className={`${inp} mt-1`}>
                <option value="">—</option>
                {BASES_LEGALES.map(b => <option key={b} value={b}>{(r.bases as Record<string, string>)[b] ?? b}</option>)}
              </select>
            </label>
          </div>
          <label className="text-sm text-gray-700 dark:text-gray-200 block">{r.fFinalite}<textarea value={form.finalite} onChange={e => setForm(f => ({ ...f, finalite: e.target.value }))} rows={2} className={`${inp} mt-1`} /></label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="text-sm text-gray-700 dark:text-gray-200">{r.fPersonnes}<input value={form.categoriesPersonnes} onChange={e => setForm(f => ({ ...f, categoriesPersonnes: e.target.value }))} placeholder={r.csvHint} className={`${inp} mt-1`} /></label>
            <label className="text-sm text-gray-700 dark:text-gray-200">{r.fDonnees}<input value={form.categoriesDonnees} onChange={e => setForm(f => ({ ...f, categoriesDonnees: e.target.value }))} placeholder={r.csvHint} className={`${inp} mt-1`} /></label>
            <label className="text-sm text-gray-700 dark:text-gray-200">{r.fDestinataires}<input value={form.destinataires} onChange={e => setForm(f => ({ ...f, destinataires: e.target.value }))} placeholder={r.csvHint} className={`${inp} mt-1`} /></label>
            <label className="text-sm text-gray-700 dark:text-gray-200">{r.fMesures}<input value={form.mesuresSecurite} onChange={e => setForm(f => ({ ...f, mesuresSecurite: e.target.value }))} placeholder={r.csvHint} className={`${inp} mt-1`} /></label>
            <label className="text-sm text-gray-700 dark:text-gray-200">{r.fDuree}<input value={form.dureeConservation} onChange={e => setForm(f => ({ ...f, dureeConservation: e.target.value }))} className={`${inp} mt-1`} /></label>
            <RevuePeriodiqueChamp valeur={form.derniereRevue} creeLe={items.find(x => x.id === editId)?.createdAt} onChange={v => setForm(f => ({ ...f, derniereRevue: v }))} />
          </div>
          <div className="flex flex-wrap gap-4 text-sm text-gray-600 dark:text-gray-300">
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={form.transfertHorsUE} onChange={e => setForm(f => ({ ...f, transfertHorsUE: e.target.checked }))} />{r.fTransfert}</label>
            {/* Critères de risque élevé des lignes directrices WP248 rév. 01 : AIPD en principe requise dès deux critères. */}
            <fieldset className="w-full">
              <legend className="text-sm font-medium text-gray-600 dark:text-gray-300">{r.criteresTitre}</legend>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-1">{r.aideCriteres}</p>
              <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1">
                {CRITERES_AIPD.map(c => {
                  const deduit = (c === 'DONNEES_SENSIBLES' && sensiblesDetectees) || (c === 'PERSONNES_VULNERABLES' && vulnerablesDetectees)
                  const coche = c === 'GRANDE_ECHELLE' ? form.grandeEchelle : c === 'SURVEILLANCE' ? form.surveillanceSystematique : deduit || form.criteresAipd.includes(c)
                  return (
                    <label key={c} className="inline-flex items-start gap-1.5 text-sm text-gray-700 dark:text-gray-200">
                      <input type="checkbox" className="mt-0.5" aria-label={r.criteres[c]} checked={coche} disabled={deduit} onChange={e => basculerCritere(c, e.target.checked)} />
                      <span>{r.criteres[c]}{deduit && <span className="text-gray-600 dark:text-gray-300"> ({r.deduit})</span>}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
          </div>
          {form.transfertHorsUE && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="text-sm text-gray-700 dark:text-gray-200">{r.fPays}<input value={form.paysTransfert} onChange={e => setForm(f => ({ ...f, paysTransfert: e.target.value }))} className={`${inp} mt-1`} /></label>
              <label className="text-sm text-gray-700 dark:text-gray-200">{r.fGaranties}<input value={form.garantiesTransfert} onChange={e => setForm(f => ({ ...f, garantiesTransfert: e.target.value }))} className={`${inp} mt-1`} /></label>
            </div>
          )}
          <div className="flex gap-2">
            <button onClick={submit} disabled={busy} className="btn-primary text-sm disabled:opacity-50">{editId ? r.save : r.create}</button>
            <button onClick={() => { setShowForm(false); setEditId(null); setError(null) }} className="btn-secondary text-sm">{r.cancel}</button>
          </div>
        </div>
      )}

      {/* Liste */}
      {loading ? <p className="text-sm text-gray-600 dark:text-gray-300">…</p>
        : items.length === 0 ? <div className="py-6 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id="V14" />{r.empty}</div>
        : (
          <div className="card">
            <table role="table" aria-label={r.title} className="block w-full text-sm lg:table">
              <thead role="rowgroup" className="hidden border-b border-gray-200 text-left text-gray-600 lg:table-header-group dark:border-gray-700 dark:text-gray-300"><tr role="row">
                {[r.fNom, r.fBase, r.colStatus, r.colPia, `${r.colPia} · ${r.aipd.statut}`].map(c => <th key={c} role="columnheader" scope="col" className="px-3 py-2 font-medium">{c}</th>)}
                <th role="columnheader" scope="col" className="px-3 py-2"><span className="sr-only">{r.edit}</span></th>
              </tr></thead>
              <tbody role="rowgroup" className="block divide-y divide-gray-200 lg:table-row-group dark:divide-gray-700">
                {items.map(x => {
                  const niveau = x.evaluation.pia.niveau ?? (x.evaluation.pia.requis ? 'REQUISE' : 'NON')
                  const suivable = (x.evaluation.pia.niveau ?? 'NON') !== 'NON' || !!x.aipdStatut
                  return (
                  <Fragment key={x.id}>
                  <tr role="row" className="block p-4 align-top lg:table-row lg:p-0">
                    <td role="cell" className={`${cellule} text-base font-medium text-gray-900 wrap-break-word dark:text-gray-100`}>{x.nom}</td>
                    <td role="cell" className={`${cellule} text-gray-700 dark:text-gray-200`}>{intitule(r.fBase)}{(r.bases as Record<string, string>)[x.baseLegale] ?? <span className="text-amber-800 dark:text-amber-300">{r.baseManquante}</span>}</td>
                    <td role="cell" className={cellule}>
                      {intitule(r.colStatus)}
                      {x.evaluation.complet
                        ? <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-green-800 dark:bg-green-500/15 dark:text-green-300"><CheckCircle2 size={14} aria-hidden="true" />{r.complet}</span>
                        : <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"><AlertTriangle size={14} aria-hidden="true" />{r.incomplet} ({x.evaluation.champsManquants.length})</span>}
                      {!x.evaluation.complet && <span className="mt-1 block text-gray-600 dark:text-gray-300">{r.manque.replace('{champs}', x.evaluation.champsManquants.map(c => libelleChamp[c] ?? c).join(', '))}</span>}
                    </td>
                    {/* Obligation d'AIPD (art. 35) : ce que dit l'évaluation des critères. Neutre : ce n'est pas un retard. */}
                    <td role="cell" className={`${cellule} lg:max-w-xs`}>
                      {niveau !== 'NON' ? <>
                        <span className="inline-block rounded-full bg-gray-100 px-2 py-0.5 text-gray-800 dark:bg-gray-700 dark:text-gray-100">{r.niveaux[niveau]}</span>
                        <span className="mt-1 block text-gray-600 dark:text-gray-300">{x.evaluation.pia.motifs.map(libelleMotif).join(' ; ')}</span>
                      </> : <>{intitule(r.colPia)}<span className="text-gray-600 dark:text-gray-300">—</span></>}
                    </td>
                    {/* Avancement de l'AIPD : statut, analyse rattachée, point d'attention. */}
                    <td role="cell" className={cellule}>
                      {x.evaluation.alerteAipd && <span className="block font-medium text-red-700 dark:text-red-300">{x.evaluation.alerteAipd === 'A_LANCER' ? r.aipd.alerteALancer : r.aipd.alerteJustification}</span>}
                      {x.aipdStatut && <span className="block text-gray-700 dark:text-gray-200">{(r.aipd.statuts as Record<string, string>)[x.aipdStatut] ?? x.aipdStatut}{x.aipdDate ? ` · ${new Date(x.aipdDate).toLocaleDateString(locale, { timeZone: 'UTC' })}` : ''}{x.aipdConsultationPrealable ? ` · ${r.aipd.consultation.split(' (')[0]}` : ''}</span>}
                      {x.aipdAnalyse && <Link href={`/analyses/${x.aipdAnalyse.id}`} className="block text-ebios-700 underline dark:text-ebios-300">{x.aipdAnalyse.nom}</Link>}
                      {suivable && <button type="button" onClick={() => setSuiviId(suiviId === x.id ? null : x.id)} aria-expanded={suiviId === x.id} aria-label={`${r.aipd.suivre} ${x.nom}`} className="min-h-6 text-ebios-700 hover:underline pointer-coarse:min-h-11 dark:text-ebios-300">{r.aipd.suivre}</button>}
                    </td>
                    <td role="cell" className={cellule}>
                      <div className="flex items-center gap-1 lg:justify-end">
                        <button type="button" onClick={() => openEdit(x)} aria-label={`${r.edit} — ${x.nom}`} className="btn-secondary text-sm">{r.edit}</button>
                        <MenuActions variante="icone" libelle={t.nav.plusActionsDe.replace('{nom}', x.nom)} actions={[{ libelle: r.delete, danger: true, onSelect: () => void remove(x.id) }]} />
                      </div>
                    </td>
                  </tr>
                  {suiviId === x.id && (
                    <tr role="row" className="block lg:table-row"><td role="cell" colSpan={6} className="block px-3 pb-3 lg:table-cell">
                      <AipdSuiviPanel peutCreerAnalyse={peutCreerAnalyse} onAnnuler={() => setSuiviId(null)} onEnregistre={() => { setSuiviId(null); reload() }}
                        traitement={{ id: x.id, nom: x.nom, aipdStatut: x.aipdStatut ?? null, aipdAnalyseId: x.aipdAnalyseId ?? null, aipdDate: x.aipdDate ?? null, aipdJustification: x.aipdJustification ?? '', aipdConsultationPrealable: !!x.aipdConsultationPrealable }} />
                    </td></tr>
                  )}
                  </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

      {identite && identiteComplete && <RopaIdentiteCard initiales={identite} />}
    </div>
  )
}
