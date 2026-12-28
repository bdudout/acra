'use client'
// ─── Registre des algorithmes et systèmes d'IA ────────────────────────────────
// Liste des systèmes de l'organisation (classement indicatif au regard du règlement (UE) 2024/1689, revue en retard,
// champs à compléter), synthèse, ajout / modification / suppression, et import de systèmes types du catalogue
// (sélection ligne par ligne : un système déjà importé n'est pas sélectionnable). Lecture seule (contrôle, audit) :
// aucune action d'écriture affichée. API : /api/registre-ia.

import { useCallback, useEffect, useState } from 'react'
import { BrainCircuit } from 'lucide-react'
import EnTetePage from '@/components/ui/EnTetePage'
import MenuActions from '@/components/ui/MenuActions'
import { useTranslation } from '@/lib/i18n/context'
import { useFocusFormulaire } from '@/lib/use-focus-formulaire'
import { DECISIONS_IA, STATUTS_IA, USAGES_IA } from '@/lib/registre-ia'
import Illustration from '@/components/ui/Illustration'

type Classe = 'HAUT_RISQUE_PROBABLE' | 'RISQUE_LIMITE' | 'A_QUALIFIER'
interface Systeme {
  id: string; nom: string; finalite: string; fournisseur: string | null; donnees: string[]; categoriesParticulieres: boolean
  typeDecision: string; interventionHumaine: string | null; usage: string; controlesBiais: string | null
  derniereRevue: string | null; analyseId: string | null; aipdReference: string | null; statut: string
  classe: Classe; revueEnRetard: boolean; manquants: string[]
}
interface Registre { canManage?: boolean; systemes: Systeme[]; analyses: { id: string; nom: string }[]; synthese: { total: number; hautRisque: number; revuesEnRetard: number; aCompleter: number } }
interface ItemCatalogue { key: string; nom: string; usage: string; classe: Classe; status: 'NEW' | 'ALREADY_IMPORTED' | 'SIMILAR' }
type Form = Omit<Systeme, 'id' | 'classe' | 'revueEnRetard' | 'manquants' | 'donnees'> & { donnees: string }

const VIDE: Form = { nom: '', finalite: '', fournisseur: '', donnees: '', categoriesParticulieres: false, typeDecision: 'AIDE', interventionHumaine: '', usage: 'AUTRE', controlesBiais: '', derniereRevue: '', analyseId: '', aipdReference: '', statut: 'EN_PROJET' }
const CLASSE_STYLE: Record<Classe, string> = {
  HAUT_RISQUE_PROBABLE: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300',
  RISQUE_LIMITE: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  A_QUALIFIER: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
}
const field = 'mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-base dark:border-gray-600 dark:bg-gray-800'

export default function RegistreIaManager() {
  const { t, locale } = useTranslation()
  const r = t.registreIa
  const [data, setData] = useState<Registre | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [edition, setEdition] = useState<{ id: string | null; form: Form } | null>(null)
  const formRef = useFocusFormulaire<HTMLElement>(edition ? edition.id ?? 'nouveau' : null)
  const [catalogue, setCatalogue] = useState<ItemCatalogue[] | null>(null)
  const [choix, setChoix] = useState<string[]>([])
  const [info, setInfo] = useState<string | null>(null)

  const charger = useCallback(async () => {
    const res = await fetch('/api/registre-ia', { cache: 'no-store' }).catch(() => null)
    if (res?.ok) setData(await res.json() as Registre); else setErreur(r.erreur)
  }, [r.erreur])
  useEffect(() => { void charger() }, [charger])

  async function ouvrirCatalogue() {
    if (catalogue) { setCatalogue(null); return }
    setInfo(null)
    const res = await fetch(`/api/registre-ia/catalogue?locale=${locale}`, { cache: 'no-store' }).catch(() => null)
    if (!res?.ok) { setErreur(r.erreur); return }
    const d = await res.json() as { items: ItemCatalogue[] }
    setCatalogue(d.items); setChoix(d.items.filter(i => i.status === 'NEW').map(i => i.key))
  }
  async function importer() {
    setBusy(true); setErreur(null)
    const res = await fetch('/api/registre-ia/catalogue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keys: choix, locale }) }).catch(() => null)
    setBusy(false)
    if (!res?.ok) { setErreur(r.erreur); return }
    const d = await res.json() as { created: string[] }
    setInfo(r.catalogue.importes.replace('{n}', String(d.created.length)))
    setCatalogue(null); await charger()
  }
  async function enregistrer() {
    if (!edition) return
    const f = edition.form
    if (!f.nom.trim()) { setErreur(r.nomRequis); return }
    setBusy(true); setErreur(null)
    const body = { ...f, donnees: f.donnees.split('\n').map(x => x.trim()).filter(Boolean), analyseId: f.analyseId || null, derniereRevue: f.derniereRevue || null }
    const res = await fetch(edition.id ? `/api/registre-ia/${edition.id}` : '/api/registre-ia', { method: edition.id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    setBusy(false)
    if (!res?.ok) { setErreur(r.erreur); return }
    setEdition(null); await charger()
  }
  async function supprimer(s: Systeme) {
    if (!confirm(r.form.confirmerSuppression.replace('{nom}', s.nom))) return
    setBusy(true)
    const res = await fetch(`/api/registre-ia/${s.id}`, { method: 'DELETE' }).catch(() => null)
    setBusy(false)
    if (!res?.ok) { setErreur(r.erreur); return }
    await charger()
  }
  const modifier = (s: Systeme) => { setErreur(null); setEdition({ id: s.id, form: { ...s, fournisseur: s.fournisseur ?? '', donnees: s.donnees.join('\n'), interventionHumaine: s.interventionHumaine ?? '', controlesBiais: s.controlesBiais ?? '', derniereRevue: s.derniereRevue ? s.derniereRevue.slice(0, 10) : '', analyseId: s.analyseId ?? '', aipdReference: s.aipdReference ?? '' } }) }
  const set = (patch: Partial<Form>) => setEdition(e => (e ? { ...e, form: { ...e.form, ...patch } } : e))

  const usages = r.usages as Record<string, string>
  const statuts = r.statuts as Record<string, string>
  const decisions = r.decisions as Record<string, string>
  const manquantsLib = r.manquants as Record<string, string>
  const nomAnalyse = new Map((data?.analyses ?? []).map(a => [a.id, a.nom]))

  // Sous 1024 px, chaque système devient une carte : les rôles ARIA gardent la structure de tableau.
  const cellule = 'block py-1 lg:table-cell lg:px-3 lg:py-3'
  const intitule = (texte: string) => <span className="mr-1 text-gray-600 lg:hidden dark:text-gray-300">{texte} :</span>

  return (
    <div className="space-y-6">
      <EnTetePage
        titre={<><BrainCircuit size={28} className="mr-2 inline align-[-0.05em]" aria-hidden="true" />{r.title}</>}
        sousTitre={<p className="max-w-3xl">{r.intro}</p>}
        actions={data?.canManage && <>
          <button type="button" className="btn-secondary text-sm" aria-expanded={!!catalogue} onClick={() => void ouvrirCatalogue()}>{r.importer}</button>
          <button type="button" className="btn-primary text-sm" onClick={() => { setErreur(null); setEdition({ id: null, form: VIDE }) }}>{r.ajouter}</button>
        </>}
      />
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">{r.avertissement}</p>
      {erreur && !edition && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{erreur}</p>}
      {info && <p role="status" className="text-sm text-green-700 dark:text-green-300">{info}</p>}

      {catalogue && (
        <section className="card p-4" aria-label={r.catalogue.titre}>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{r.catalogue.titre}</h2>
          <p className="mb-2 text-sm text-gray-600 dark:text-gray-300">{r.catalogue.hint}</p>
          <ul className="space-y-1">
            {catalogue.map(i => (
              <li key={i.key}>
                <label className={`flex flex-wrap items-center gap-2 text-sm ${i.status === 'ALREADY_IMPORTED' ? 'text-gray-600 dark:text-gray-300' : 'text-gray-800 dark:text-gray-100'}`}>
                  <input type="checkbox" disabled={i.status === 'ALREADY_IMPORTED' || busy} checked={i.status === 'ALREADY_IMPORTED' || choix.includes(i.key)}
                    onChange={() => setChoix(c => (c.includes(i.key) ? c.filter(k => k !== i.key) : [...c, i.key]))} />
                  {i.nom}
                  <span className="text-sm text-gray-600 dark:text-gray-300">{usages[i.usage] ?? i.usage}</span>
                  <span className={`rounded-full px-2 py-0.5 text-sm ${CLASSE_STYLE[i.classe]}`}>{r.classes[i.classe]}</span>
                  {i.status === 'ALREADY_IMPORTED' && <span className="text-sm italic">{r.catalogue.dejaImporte}</span>}
                  {i.status === 'SIMILAR' && <span className="text-sm italic text-amber-700">{r.catalogue.similaire}</span>}
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn-primary text-sm disabled:opacity-50" disabled={busy || choix.length === 0} onClick={() => void importer()}>{r.catalogue.importer.replace('{n}', String(choix.length))}</button>
            <button type="button" className="btn-secondary text-sm" onClick={() => setCatalogue(null)}>{r.catalogue.fermer}</button>
          </div>
        </section>
      )}

      {edition && (
        <section ref={formRef} className="card grid scroll-mt-28 gap-4 p-4 sm:grid-cols-2 sm:p-6" aria-label={edition.id ? r.form.modifier : r.ajouter}>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.nom}<input aria-label={r.form.nom} className={field} maxLength={200} value={edition.form.nom} onChange={e => set({ nom: e.target.value })} /></label>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.fournisseur}<input aria-label={r.form.fournisseur} className={field} maxLength={200} value={edition.form.fournisseur ?? ''} onChange={e => set({ fournisseur: e.target.value })} /></label>
          <label className="text-sm text-gray-700 sm:col-span-2 dark:text-gray-300">{r.form.finalite}<textarea aria-label={r.form.finalite} rows={2} className={field} maxLength={2000} value={edition.form.finalite} onChange={e => set({ finalite: e.target.value })} /></label>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.usage}
            <select aria-label={r.form.usage} className={field} value={edition.form.usage} onChange={e => set({ usage: e.target.value })}>{USAGES_IA.map(u => <option key={u} value={u}>{usages[u]}</option>)}</select>
          </label>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.typeDecision}
            <select aria-label={r.form.typeDecision} className={field} value={edition.form.typeDecision} onChange={e => set({ typeDecision: e.target.value })}>{DECISIONS_IA.map(d => <option key={d} value={d}>{decisions[d]}</option>)}</select>
          </label>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.donnees}<textarea aria-label={r.form.donnees} rows={3} className={field} value={edition.form.donnees} onChange={e => set({ donnees: e.target.value })} /></label>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="checkbox" checked={edition.form.categoriesParticulieres} onChange={e => set({ categoriesParticulieres: e.target.checked })} />{r.form.categoriesParticulieres}</label>
            <label className="block text-sm text-gray-700 dark:text-gray-300">{r.form.statut}
              <select aria-label={r.form.statut} className={field} value={edition.form.statut} onChange={e => set({ statut: e.target.value })}>{STATUTS_IA.map(s => <option key={s} value={s}>{statuts[s]}</option>)}</select>
            </label>
          </div>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.interventionHumaine}<textarea aria-label={r.form.interventionHumaine} rows={2} className={field} maxLength={2000} value={edition.form.interventionHumaine ?? ''} onChange={e => set({ interventionHumaine: e.target.value })} /></label>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.controlesBiais}<textarea aria-label={r.form.controlesBiais} rows={2} className={field} maxLength={2000} value={edition.form.controlesBiais ?? ''} onChange={e => set({ controlesBiais: e.target.value })} /></label>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.derniereRevue}<input type="date" aria-label={r.form.derniereRevue} className={field} value={edition.form.derniereRevue ?? ''} onChange={e => set({ derniereRevue: e.target.value })} /></label>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.analyse}
            <select aria-label={r.form.analyse} className={field} value={edition.form.analyseId ?? ''} onChange={e => set({ analyseId: e.target.value })}>
              <option value="">{r.form.aucune}</option>{(data?.analyses ?? []).map(a => <option key={a.id} value={a.id}>{a.nom}</option>)}
            </select>
          </label>
          <label className="text-sm text-gray-700 dark:text-gray-300">{r.form.aipd}<input aria-label={r.form.aipd} className={field} maxLength={200} value={edition.form.aipdReference ?? ''} onChange={e => set({ aipdReference: e.target.value })} /></label>
          {erreur && <p role="alert" className="text-sm text-red-700 sm:col-span-2 dark:text-red-300">{erreur}</p>}
          <div className="flex items-end gap-2 sm:col-span-2">
            <button type="button" className="btn-primary text-sm" disabled={busy} onClick={() => void enregistrer()}>{r.form.enregistrer}</button>
            <button type="button" className="btn-secondary text-sm" onClick={() => { setErreur(null); setEdition(null) }}>{r.form.annuler}</button>
          </div>
        </section>
      )}

      {data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([['total', data.synthese.total], ['hautRisque', data.synthese.hautRisque], ['revues', data.synthese.revuesEnRetard], ['aCompleter', data.synthese.aCompleter]] as const).map(([k, n]) => (
            <div key={k} className="card p-4"><p className="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">{n}</p><p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">{r.synthese[k]}</p></div>
          ))}
        </div>
      )}

      {data && (data.systemes.length === 0 ? <div className="py-6 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id="V15" />{r.vide}</div> : (
        <div className="card">
          <table role="table" aria-label={r.title} className="block w-full text-sm lg:table">
            <thead role="rowgroup" className="hidden border-b border-gray-200 text-left text-gray-600 lg:table-header-group dark:border-gray-700 dark:text-gray-300"><tr role="row">
              {[r.col.nom, `${r.col.usage} · ${r.col.decision}`, r.col.classe, r.col.statut, r.col.revue, r.col.analyse].map(c => <th key={c} role="columnheader" scope="col" className="px-3 py-2 font-medium">{c}</th>)}
              {data.canManage && <th role="columnheader" scope="col" className="px-3 py-2"><span className="sr-only">{r.form.modifier}</span></th>}
            </tr></thead>
            <tbody role="rowgroup" className="block divide-y divide-gray-200 lg:table-row-group dark:divide-gray-700">{data.systemes.map(s => (
              <tr key={s.id} role="row" className="block p-4 align-top lg:table-row lg:p-0">
                <td role="cell" className={cellule}>
                  <p className={`text-base font-medium wrap-break-word ${s.statut === 'RETIRE' ? 'text-gray-600 dark:text-gray-300' : 'text-gray-900 dark:text-gray-100'}`}>{s.nom}</p>
                  {s.manquants.length > 0 && <p className="text-amber-700 dark:text-amber-300">{r.aCompleterBadge.replace('{champs}', s.manquants.map(m => manquantsLib[m] ?? m).join(', '))}</p>}
                </td>
                <td role="cell" className={`${cellule} text-gray-700 dark:text-gray-200`}>
                  <p>{intitule(r.col.usage)}{usages[s.usage] ?? s.usage}</p>
                  <p className="text-gray-600 dark:text-gray-300">{intitule(r.col.decision)}{decisions[s.typeDecision] ?? s.typeDecision}</p>
                </td>
                <td role="cell" className={cellule}>{intitule(r.col.classe)}<span className={`inline-block rounded-full px-2 py-0.5 ${CLASSE_STYLE[s.classe]}`}>{r.classes[s.classe]}</span></td>
                <td role="cell" className={`${cellule} whitespace-nowrap text-gray-700 dark:text-gray-200`}>{intitule(r.col.statut)}{statuts[s.statut] ?? s.statut}</td>
                <td role="cell" className={`${cellule} text-gray-700 dark:text-gray-200`}>
                  {intitule(r.col.revue)}
                  {s.derniereRevue && <span className="whitespace-nowrap">{new Date(s.derniereRevue).toLocaleDateString(locale, { timeZone: 'UTC' })} </span>}
                  {s.revueEnRetard && <span className="inline-block whitespace-nowrap rounded-full bg-red-100 px-2 py-0.5 text-red-700 dark:bg-red-500/20 dark:text-red-300">{s.derniereRevue ? r.enRetard : r.jamais}</span>}
                </td>
                <td role="cell" className={`${cellule} text-gray-700 dark:text-gray-200`}>{intitule(r.col.analyse)}{s.analyseId ? <a href={`/analyses/${s.analyseId}`} className="text-ebios-700 hover:underline dark:text-ebios-300">{nomAnalyse.get(s.analyseId) ?? '—'}</a> : '—'}{s.aipdReference && <span className="block text-gray-600 dark:text-gray-300">{s.aipdReference}</span>}</td>
                {data.canManage && (
                  <td role="cell" className={cellule}>
                    <div className="flex items-center gap-1 lg:justify-end">
                      <button type="button" className="btn-secondary text-sm" aria-label={`${r.form.modifier} — ${s.nom}`} onClick={() => modifier(s)}>{r.form.modifier}</button>
                      <MenuActions variante="icone" libelle={t.nav.plusActionsDe.replace('{nom}', s.nom)} actions={[{ libelle: r.form.supprimer, danger: true, disabled: busy, onSelect: () => void supprimer(s) }]} />
                    </div>
                  </td>
                )}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </div>
  )
}
