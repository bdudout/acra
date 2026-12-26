'use client'

// ─── Gestion des référentiels de conformité ───────────────────────────────────
//
// Référentiels (PSSI, politique, réglementaire, standard, custom) et leurs
// exigences : import/édition, activation, domaines (lib/referentiel-domaines),
// couverture (exigences couvertes par des contrôles) et application par analyse.
// Contenu réglementaire : terminologie officielle EUR-Lex/ISO (cf. CLAUDE.md).

import { Plus, Trash2, Pencil, AlertTriangle, Lock, Gauge, ShieldCheck, Power, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import ConfirmDialog from '@/components/ConfirmDialog'
import FenetreModale from '@/components/FenetreModale'
import EnTetePage from '@/components/ui/EnTetePage'
import MenuActions from '@/components/ui/MenuActions'
import { parseExigences, parseMissions, REFERENTIEL_TYPES } from '@/lib/referentiel'
import { DOMAINES, DOMAINE_META } from '@/lib/referentiel-domaines'
import Illustration from '@/components/ui/Illustration'

interface CouvExigence { ref: string; nom: string; statut: string; nbControles: number; nbAnomaliesAudit: number }
interface CouvSynthese { total: number; couverts: number; conformes: number; anomalies: number; nonCouverts: number; tauxCouverture: number; tauxConformite: number }
interface AppAnalyse { analyseId: string; nom: string; etat: string }
interface AppSynthese { total: number; appliques: number; partiels: number; nonAppliques: number; analyses: AppAnalyse[] }

interface Ref {
  id?: string; code: string; nom: string; source: 'BUILTIN' | 'CUSTOM'
  type: string; domaine: string; version: string | null; nbExigences: number; actif: boolean
}
interface RefDetail { id: string; code: string; nom: string; type: string; domaine?: string; version: string | null; description: string | null; exigences: { ref: string; nom: string; categorie?: string; type?: string }[]; missions?: { intitule: string; description?: string }[] }

const emptyForm = { code: '', nom: '', type: 'PSSI', domaine: 'SECURITE_SI', version: '', description: '', exigencesText: '', missionsText: '' }

export default function ReferentielsManager({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation()
  const r = t.referentiels
  const [refs, setRefs] = useState<Ref[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState({ ...emptyForm })
  const [err, setErr] = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [couv, setCouv] = useState<{ code: string; nom: string; parExigence: CouvExigence[]; synthese: CouvSynthese; application?: AppSynthese } | null>(null)
  const [couvLoading, setCouvLoading] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [filterDomaine, setFilterDomaine] = useState<string>('')

  const exigencesParsed = useMemo(() => parseExigences(form.exigencesText), [form.exigencesText])

  async function openCouverture(code: string, nom: string) {
    setCouv({ code, nom, parExigence: [], synthese: { total: 0, couverts: 0, conformes: 0, anomalies: 0, nonCouverts: 0, tauxCouverture: 0, tauxConformite: 0 } })
    setCouvLoading(true)
    const d = await fetch(`/api/referentiels/couverture?code=${encodeURIComponent(code)}`).then(x => x.ok ? x.json() : null).catch(() => null)
    setCouvLoading(false)
    // Fenêtre fermée (ou autre référentiel ouvert) avant la réponse : ne pas la rouvrir.
    if (d?.active) setCouv(c => (c?.code === code ? { code, nom, parExigence: d.parExigence ?? [], synthese: d.synthese, application: d.application } : c))
  }

  async function reload() {
    const d = await fetch('/api/referentiels').then(x => x.ok ? x.json() : null).catch(() => null)
    setRefs(d?.referentiels ?? [])
    setLoading(false)
  }

  // Active/désactive un référentiel (BUILTIN ou CUSTOM) pour l'organisation — ex.
  // écarter les référentiels bancaires quand ils ne s'appliquent pas.
  const [toggling, setToggling] = useState<string | null>(null)
  async function toggleActif(ref: Ref) {
    setToggling(ref.code)
    await fetch('/api/referentiels', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: ref.code, actif: !ref.actif }),
    }).catch(() => {})
    setToggling(null)
    reload()
  }
  useEffect(() => { reload() }, [])

  function openCreate() { setEditing(null); setForm({ ...emptyForm }); setErr(null); setShowForm(true) }
  async function openEdit(id: string) {
    const ref = await fetch(`/api/referentiels/${id}`).then(x => x.ok ? x.json() : null).catch(() => null) as RefDetail | null
    if (!ref) return
    setEditing(id)
    setForm({
      code: ref.code, nom: ref.nom, type: ref.type, domaine: ref.domaine ?? 'SECURITE_SI', version: ref.version ?? '', description: ref.description ?? '',
      exigencesText: (ref.exigences ?? []).map(e => [e.ref, e.nom, e.categorie ?? '', e.type ?? ''].filter(Boolean).join(' | ')).join('\n'),
      missionsText: (ref.missions ?? []).map(m => [m.intitule, m.description ?? ''].filter(Boolean).join(' | ')).join('\n'),
    })
    setErr(null); setShowForm(true)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const url = editing ? `/api/referentiels/${editing}` : '/api/referentiels'
    const res = await fetch(url, {
      method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: form.code, nom: form.nom, type: form.type, domaine: form.domaine, version: form.version, description: form.description, exigences: exigencesParsed, missions: parseMissions(form.missionsText) }),
    })
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      const map: Record<string, string> = { code_requis: r.errorRequired, nom_requis: r.errorRequired, code_existant: r.errorCode }
      setErr(map[d.error] ?? apiErrorMessage(d.error, t, 'Erreur'))
      return
    }
    setShowForm(false); reload()
  }
  async function del(id: string) { await fetch(`/api/referentiels/${id}`, { method: 'DELETE' }); setConfirmDel(null); reload() }

  async function seedPolitiqueDefaut() {
    setSeeding(true); setErr(null)
    const res = await fetch('/api/referentiels/politique-defaut', { method: 'POST' })
    setSeeding(false)
    if (!res.ok && res.status !== 409) { const d = await res.json().catch(() => ({})); setErr(apiErrorMessage(d.error, t, 'Erreur')) }
    reload()
  }

  const inputCls = 'w-full min-h-10 px-3 py-2 text-base border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-ebios-500'

  if (loading) return <div className="text-center py-12 text-gray-500">{t.loading}</div>
  const byDomaine = (x: Ref) => !filterDomaine || x.domaine === filterDomaine
  const customs = refs.filter(x => x.source === 'CUSTOM' && byDomaine(x))
  const builtins = refs.filter(x => x.source === 'BUILTIN' && byDomaine(x))
  // Domaines réellement présents dans le catalogue de l'org (pour le filtre).
  const domainesPresents = DOMAINES.filter(d => refs.some(x => x.domaine === d))
  const hasPolitique = refs.some(x => x.source === 'CUSTOM' && (x.type === 'PSSI' || x.type === 'POLITIQUE'))

  // Libellé localisé d'un domaine (fallback sur le libellé canonique FR).
  const dLabel = (d: string) => (r.domaines as Record<string, string> | undefined)?.[d]
    ?? DOMAINE_META[d as keyof typeof DOMAINE_META]?.label ?? d

  // Nature d'un cadre livré : les codes du catalogue GRC empruntent les libellés des types ; les cadres cyber portent
  // déjà un texte (public visé).
  const typeLabel = (type: string) => (type === 'REGLEMENTATION' ? r.typeOpt.REGLEMENTAIRE : r.typeOpt[type as keyof typeof r.typeOpt] ?? type)

  // Même tableau pour les deux listes ; sur téléphone, chaque ligne devient une carte.
  const cellule = 'px-4 py-3 align-top max-sm:block max-sm:px-0 max-sm:py-0.5'
  const commande = 'inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ebios-700 hover:bg-gray-100 disabled:opacity-50 pointer-coarse:min-h-11'
  const tableau = (liste: Ref[]) => (
    <div className="card sm:overflow-x-auto">
      <table className="w-full text-base max-sm:block">
        <thead className="border-b border-gray-200 text-sm text-gray-600 max-sm:hidden">
          <tr>
            <th scope="col" className="px-4 py-3 text-left font-semibold">{r.col.nom}</th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">{r.champ.domaine}</th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">{r.col.version}</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">{r.col.exigences}</th>
            <td></td>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200 max-sm:block">
          {liste.map(x => (
            <tr key={x.id ?? x.code} onClick={() => openCouverture(x.code, x.nom)} className="cursor-pointer hover:bg-gray-50 max-sm:block max-sm:px-4 max-sm:py-3">
              <td className={cellule}>
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className="font-semibold text-gray-900">{x.nom}</span>
                  {!x.actif && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-sm font-medium text-gray-700">{r.inactif}</span>}
                </div>
                <div className="flex flex-wrap gap-x-2 text-sm text-gray-600"><span>{typeLabel(x.type)}</span>{x.source === 'CUSTOM' && <span className="font-mono">{x.code}</span>}</div>
              </td>
              <td className={`${cellule} text-sm text-gray-700`}>{dLabel(x.domaine ?? 'SECURITE_SI')}</td>
              <td className={`${cellule} text-sm text-gray-700`}><span className="mr-1 text-gray-600 sm:hidden">{r.col.version} :</span><span>{x.version ?? '—'}</span></td>
              <td className={`${cellule} tabular-nums text-gray-900 sm:text-right`}><span className="mr-1 text-sm text-gray-600 sm:hidden">{r.col.exigences} :</span><span>{x.nbExigences}</span></td>
              <td className={`${cellule} cursor-auto max-sm:pt-2`} onClick={e => e.stopPropagation()}>
                <div className="flex flex-wrap items-center gap-1 max-sm:-ml-2 sm:flex-nowrap sm:justify-end">
                  <button type="button" onClick={() => openCouverture(x.code, x.nom)} className={commande}><Gauge size={16} aria-hidden="true" /> {r.couverture}</button>
                  {canManage && x.source === 'BUILTIN' && (
                    <button type="button" onClick={() => toggleActif(x)} disabled={toggling === x.code} className={commande}><Power size={16} aria-hidden="true" /> {x.actif ? r.desactiver : r.activer}</button>
                  )}
                  {canManage && x.source === 'CUSTOM' && <>
                    <button type="button" onClick={() => x.id && openEdit(x.id)} className={commande}><Pencil size={16} aria-hidden="true" /> {t.edit}</button>
                    <MenuActions variante="icone" libelle={t.nav.plusActionsDe.replace('{nom}', x.nom)} actions={[
                      toggling === x.code ? { libelle: x.actif ? r.desactiver : r.activer, Icone: Power, disabled: true } : { libelle: x.actif ? r.desactiver : r.activer, Icone: Power, onSelect: () => { toggleActif(x) } },
                      { libelle: t.delete, Icone: Trash2, danger: true, onSelect: () => { if (x.id) setConfirmDel(x.id) } },
                    ]} />
                  </>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <div className="space-y-6">
      <EnTetePage titre={r.title} sousTitre={<p className="max-w-3xl">{r.subtitle}</p>} actions={canManage && (
        <button type="button" onClick={openCreate} className="btn-primary inline-flex items-center gap-2 text-sm"><Plus size={16} aria-hidden="true" /> {r.add}</button>
      )} />

      {!canManage && (
        <p className="text-sm text-gray-600">{r.readOnly}</p>
      )}

      {/* Filtre par filière (domaine) — cyber, LCB-FT, gel des avoirs, comptable… */}
      {domainesPresents.length > 1 && (
        <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-gray-700">
          <span>{r.champ.domaine}</span>
          <select className="min-h-10 max-w-full px-3 py-2 text-base font-normal pointer-coarse:min-h-11 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
            value={filterDomaine} onChange={e => setFilterDomaine(e.target.value)}>
            <option value="">{r.tousDomaines}</option>
            {domainesPresents.map(d => <option key={d} value={d}>{dLabel(d)}</option>)}
          </select>
        </label>
      )}

      {/* Aucune politique/stratégie : proposer d'initialiser le socle par défaut */}
      {canManage && !hasPolitique && !showForm && (
        <div className="card px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={18} className="text-ebios-600 dark:text-ebios-300 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-base font-semibold text-gray-900">{r.aucunePolitique}</p>
              <p className="mt-0.5 max-w-2xl text-sm text-gray-600">{r.aucunePolitiqueDetail}</p>
            </div>
          </div>
          <button onClick={seedPolitiqueDefaut} disabled={seeding}
            className="btn-secondary inline-flex shrink-0 items-center gap-2 text-sm disabled:opacity-50">
            <ShieldCheck size={16} aria-hidden="true" /> {seeding ? r.initialisation : r.initialiserPolitique}
          </button>
        </div>
      )}

      {showForm && canManage && (
        <form onSubmit={save} className="card p-5 space-y-4">
          {err && <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 rounded-lg px-3 py-2 text-sm"><AlertTriangle size={14} className="inline align-[-0.15em] mr-1" aria-hidden="true" /> {err}</div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.code}</span>
              <input className={`mt-1 ${inputCls}`} value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="PSSI-2026" required /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.nom}</span>
              <input className={`mt-1 ${inputCls}`} value={form.nom} onChange={e => setForm({ ...form, nom: e.target.value })} required /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.type}</span>
              <select className={`mt-1 ${inputCls}`} value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
                {REFERENTIEL_TYPES.map(ty => <option key={ty} value={ty}>{r.typeOpt[ty]}</option>)}
              </select></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.domaine}</span>
              <select className={`mt-1 ${inputCls}`} value={form.domaine} onChange={e => setForm({ ...form, domaine: e.target.value })}>
                {DOMAINES.map(d => <option key={d} value={d}>{dLabel(d)}</option>)}
              </select></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.version}</span>
              <input className={`mt-1 ${inputCls}`} value={form.version} onChange={e => setForm({ ...form, version: e.target.value })} placeholder="v1.0" /></label>
            <label className="block sm:col-span-2"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.description}</span>
              <input className={`mt-1 ${inputCls}`} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
            <label className="block sm:col-span-2">
              <span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.missions}</span>
              <span className="mb-1 block text-sm text-gray-600">{r.missionsHint}</span>
              <textarea className={`mt-1 ${inputCls}`} rows={4} value={form.missionsText}
                onChange={e => setForm({ ...form, missionsText: e.target.value })}
                placeholder={'Protéger le DIC des données et services clients | objectif premier\nAssurer la résilience opérationnelle (DORA)'} />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.exigences}</span>
              <span className="mb-1 block text-sm text-gray-600">{r.exigencesHint}</span>
              <textarea className={`mt-1 ${inputCls} font-mono`} rows={8} value={form.exigencesText}
                onChange={e => setForm({ ...form, exigencesText: e.target.value })}
                placeholder={'PSSI-1 | Politique validée par la direction | Gouvernance | ORGANISATIONNELLE\nPSSI-2 | Chiffrement des postes | Protection | TECHNOLOGIQUE'} />
              <span className="mt-1 block text-sm text-gray-600">{r.exigencesCount.replace('{n}', String(exigencesParsed.length))}</span>
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary text-sm">{t.save}</button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary text-sm py-2 px-4">{t.cancel}</button>
          </div>
        </form>
      )}

      {/* Référentiels propres à l'organisation */}
      <section aria-labelledby="refs-propres">
        <h2 id="refs-propres" className="mb-3 text-xl font-semibold text-gray-900">{r.yours}</h2>
        {customs.length === 0
          ? <div className="card p-6 text-center text-base text-gray-600"><Illustration id="V6" />{r.empty}</div>
          : tableau(customs)}
      </section>

      {/* Cadres livrés (lecture seule) */}
      <section aria-labelledby="refs-livres">
        <h2 id="refs-livres" className="mb-3 flex items-center gap-2 text-xl font-semibold text-gray-900"><Lock size={18} aria-hidden="true" /> {r.builtin}</h2>
        {tableau(builtins)}
      </section>

      {couv && (
        <FenetreModale titre={r.couvertureTitle} onClose={() => setCouv(null)} className="max-w-2xl flex flex-col">
          <div className="flex items-start justify-between gap-3 p-5 pb-3 border-b border-gray-100 dark:border-gray-700">
            <div>
              <p className="flex items-center gap-2 text-xl font-semibold text-gray-900"><Gauge size={18} aria-hidden="true" /> {r.couvertureTitle}</p>
              <p className="mt-0.5 text-base text-gray-600">{couv.nom}</p>
            </div>
            <button onClick={() => setCouv(null)} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 pointer-coarse:size-11" aria-label={t.close}><X size={18} aria-hidden="true" /></button>
          </div>
          <div className="p-5 overflow-y-auto" role="region" aria-label={couv.nom} tabIndex={0}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
              <div className="card p-3"><div className="text-xl font-bold tabular-nums">{couv.synthese.couverts}/{couv.synthese.total}</div><div className="text-sm text-gray-600">{r.covKpi.couverts}</div></div>
              <div className="card p-3"><div className="text-xl font-bold tabular-nums text-gray-900">{couv.synthese.conformes}</div><div className="text-sm text-gray-600">{r.covKpi.conformes}</div></div>
              <div className="card p-3"><div className={`text-xl font-bold tabular-nums ${couv.synthese.anomalies > 0 ? 'text-red-600 dark:text-red-400' : ''}`}>{couv.synthese.anomalies}</div><div className="text-sm text-gray-600">{r.covKpi.anomalies}</div></div>
              <div className="card p-3"><div className="text-xl font-bold tabular-nums">{couv.synthese.tauxCouverture}%</div><div className="text-sm text-gray-600">{r.covKpi.taux}</div></div>
            </div>
            {/* Jointure visible : application du référentiel dans les analyses de risques */}
            {couv.application && !couvLoading && (
              <div className="mb-4 border border-gray-100 dark:border-gray-700 rounded-lg p-3">
                <p className="mb-1.5 text-base font-semibold text-gray-900">{r.covApp.title}</p>
                {couv.application.total === 0 ? (
                  <p className="text-sm text-gray-600">{r.covApp.none}</p>
                ) : (
                  <>
                    <div className="flex flex-wrap mb-2 gap-1.5 text-sm">
                      <span className="px-2 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300">{r.covApp.applique} · {couv.application.appliques}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">{r.covApp.partiel} · {couv.application.partiels}</span>
                      <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">{r.covApp.nonApplique} · {couv.application.nonAppliques}</span>
                    </div>
                    <div className="space-y-1">
                      {couv.application.analyses.map(a => (
                        <div key={a.analyseId} className="flex items-center gap-2 text-sm">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${APP_DOT[a.etat] ?? 'bg-gray-300'}`} aria-hidden="true" />
                          <span className="min-w-0 flex-1 text-gray-700 wrap-break-word">{a.nom}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
            {couvLoading ? <div className="py-6 text-center text-base text-gray-600">{t.loading}</div>
              : couv.parExigence.length === 0 ? <div className="py-6 text-center text-base text-gray-600">{r.covEmpty}</div>
              : (
                <div className="space-y-1">
                  {couv.parExigence.map(e => (
                    <div key={e.ref} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-gray-200 py-2 text-sm last:border-b-0">
                      <span className="w-16 shrink-0 font-mono text-gray-600">{e.ref}</span>
                      <span className="min-w-0 flex-1 basis-40 text-gray-900 wrap-break-word">{e.nom}</span>
                      {e.nbControles > 0 && <span className="shrink-0 text-gray-600">{r.covControles.replace('{n}', String(e.nbControles))}</span>}
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-sm font-medium ${COV_BADGE[e.statut] ?? COV_BADGE.NON_COUVERT}`}>{r.covStatut[e.statut as keyof typeof r.covStatut] ?? e.statut}</span>
                    </div>
                  ))}
                </div>
              )}
          </div>
        </FenetreModale>
      )}

      {confirmDel && (
        <ConfirmDialog message={r.deleteConfirm} confirmLabel={t.delete} onConfirm={() => del(confirmDel)} onCancel={() => setConfirmDel(null)} />
      )}
    </div>
  )
}

const COV_BADGE: Record<string, string> = {
  NON_COUVERT: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
  CONFORME: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  PARTIEL: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  ANOMALIE: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
}

// Pastille d'état d'application d'un référentiel dans une analyse (socle).
const APP_DOT: Record<string, string> = {
  APPLIQUE: 'bg-green-500',
  PARTIEL: 'bg-amber-500',
  NON_APPLIQUE: 'bg-red-500',
}
