'use client'

// ─── Stratégies cyber / IT / résilience : liste et création (lot S1b) ────────
// Stratégies de l'organisation active (type, période, statut, version, référence interne) ; création réservée aux
// rédacteurs (peutRedigerStrategie). API : /api/strategies. Spec : docs/specs/strategie-cyber-it-resilience.md.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import EnTetePage from '@/components/ui/EnTetePage'
import { CARTES } from '@/components/tableau-cartes'
import { useTranslation } from '@/lib/i18n/context'
import { STRATEGIE_TYPES, type StrategieType } from '@/lib/strategie'
import { droitsStrategie, messageErreurStrategie } from '@/lib/strategie-ui'
import type { UserRole } from '@/lib/permissions'
import { strategieTypes, type CleModele } from '@/lib/strategie-modeles'
import StrategieDepart, { type Depart } from './StrategieDepart'
import IdentifiantsEditor, { identifiantsPourApi, type IdentifiantsSaisie } from './IdentifiantsEditor'
import Illustration from '@/components/ui/Illustration'

interface StrategieResume {
  id: string; titre: string; type: string; statut: string; version: number
  periodeDebut: string | null; periodeFin: string | null; referenceInterne: string | null
}

export const STATUT_STYLE: Record<string, string> = {
  BROUILLON: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  VALIDEE: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  ARCHIVEE: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
}

/** Période lisible « début – fin » (dates calendaires, UTC) ; rien → null. */
export function periodeLisible(debut: string | null, fin: string | null, locale: string): string | null {
  const f = (d: string | null) => (d ? new Date(d).toLocaleDateString(locale, { timeZone: 'UTC' }) : '…')
  return debut || fin ? `${f(debut)} – ${f(fin)}` : null
}

const VIDE = { titre: '', type: 'CYBER' as StrategieType, periodeDebut: '', periodeFin: '', description: '' }
/** Type et durée proposés avec chaque stratégie type (modifiables). */
const REGLAGES: Record<CleModele, { type: StrategieType; mois: number }> = { ESSENTIEL: { type: 'CYBER', mois: 12 }, CYBER: { type: 'CYBER', mois: 36 }, RESILIENCE: { type: 'RESILIENCE', mois: 24 } }

export default function StrategiesListe({ role }: { role: UserRole }) {
  const { t, locale } = useTranslation()
  const s = t.strategie
  const u = s.ui
  const router = useRouter()
  const droits = droitsStrategie(role)
  const [liste, setListe] = useState<StrategieResume[] | null>(null)
  const [form, setForm] = useState<typeof VIDE | null>(null)
  const [ids, setIds] = useState<IdentifiantsSaisie>({ referenceInterne: '', identifiantsExternes: [] })
  const [depart, setDepart] = useState<Depart>({ source: 'VIDE' })
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)

  useEffect(() => {
    fetch('/api/strategies').then(r => (r.ok ? r.json() : null)).then(d => setListe(d?.strategies ?? [])).catch(() => setListe([]))
  }, [])

  /** Choisir un modèle remplit titre, type et période, sans écraser un titre déjà écrit à la main. */
  function choisirDepart(d: Depart) {
    setDepart(d)
    if (d.source !== 'TYPE') return
    const noms: string[] = Object.values(strategieTypes(locale)).map(m => m.nom)
    const { type, mois } = REGLAGES[d.cle]
    const an = new Date().getFullYear() + 1
    setForm(f => f && { ...f, type, titre: !f.titre || noms.includes(f.titre) ? strategieTypes(locale)[d.cle].nom : f.titre,
      periodeDebut: `${an}-01-01`, periodeFin: `${an + mois / 12 - 1}-12-31` })
  }

  async function creer(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return
    setEnvoi(true); setErreur(null)
    const body = {
      titre: form.titre, type: form.type, description: form.description || null,
      periodeDebut: form.periodeDebut || null, periodeFin: form.periodeFin || null, ...identifiantsPourApi(ids),
      ...(depart.source === 'VIDE' ? {} : { modele: depart }),
    }
    const r = await fetch('/api/strategies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    setEnvoi(false)
    if (r?.ok && d?.strategie?.id) { router.push(`/strategie/${d.strategie.id}`); return }
    setErreur(messageErreurStrategie(d?.error, s.erreurs, u.erreurDefaut))
  }

  const champ = 'mt-1 block min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal dark:bg-gray-800 dark:border-gray-600'
  const lbl = 'block text-sm font-medium text-gray-700 dark:text-gray-300'

  return (
    <div>
      <EnTetePage titre={u.titre} sousTitre={u.sousTitre} actions={droits.rediger && !form && (
        <button type="button" onClick={() => { setErreur(null); setDepart({ source: 'VIDE' }); setForm(VIDE) }} className="btn-primary text-sm inline-flex min-h-10 items-center gap-1.5">
          <Plus size={16} aria-hidden="true" />{u.nouvelle}
        </button>
      )} />

      {form && (
        <form onSubmit={creer} className="card mb-6 space-y-4 p-4 sm:p-6" aria-label={u.nouvelle}>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{u.nouvelle}</h2>
          <StrategieDepart value={depart} onChange={choisirDepart} />
          <div className="grid sm:grid-cols-2 gap-3">
            <label className={lbl}>{u.champTitre}
              <input className={champ} required maxLength={200} value={form.titre} onChange={e => setForm({ ...form, titre: e.target.value })} />
            </label>
            <label className={lbl}>{u.champType}
              <select className={champ} value={form.type} onChange={e => setForm({ ...form, type: e.target.value as StrategieType })}>
                {STRATEGIE_TYPES.map(ty => <option key={ty} value={ty}>{s.types[ty]}</option>)}
              </select>
            </label>
            <label className={lbl}>{u.champDebut}
              <input type="date" className={champ} value={form.periodeDebut} onChange={e => setForm({ ...form, periodeDebut: e.target.value })} />
            </label>
            <label className={lbl}>{u.champFin}
              <input type="date" className={champ} value={form.periodeFin} min={form.periodeDebut || undefined} onChange={e => setForm({ ...form, periodeFin: e.target.value })} />
            </label>
          </div>
          <label className={lbl}>{u.champDescription}
            <textarea className={champ} rows={3} maxLength={4000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
          </label>
          <details>
            <summary className="cursor-pointer text-sm font-medium text-gray-700 dark:text-gray-300">{u.identifiantsInternes}</summary>
            <div className="mt-2"><IdentifiantsEditor value={ids} onChange={setIds} /></div>
          </details>
          {erreur && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{erreur}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={envoi || (depart.source === 'REFERENTIEL' && !depart.code)} className="btn-primary text-sm">{u.creer}</button>
            <button type="button" onClick={() => setForm(null)} className="btn-secondary text-sm">{u.annuler}</button>
          </div>
        </form>
      )}

      {liste === null ? <p className="text-sm text-gray-600 dark:text-gray-400">{u.chargement}</p> : liste.length === 0 ? !form && (
        <div className="card p-6 text-center text-base text-gray-600"><Illustration id="V13" />{u.vide}</div>
      ) : (
        <div className="card">
          <table className={CARTES.table}>
            <thead className="border-b border-gray-200 text-left text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300 max-lg:hidden">
              <tr>{[u.colTitre, u.colType, u.colPeriode, u.colVersion, u.colStatut, u.colReference].map(c => <th key={c} scope="col" className="px-3 py-3 font-semibold first:pl-4">{c}</th>)}</tr>
            </thead>
            <tbody className={CARTES.tbody}>
              {liste.map(st => (
                <tr key={st.id} className={CARTES.tr}>
                  <td className={`${CARTES.td} ${CARTES.large} lg:pl-4`}><Link href={`/strategie/${st.id}`} className="text-base font-semibold text-ebios-700 hover:underline dark:text-ebios-300 wrap-break-word">{st.titre}</Link></td>
                  <td data-libelle={u.colType} className={`${CARTES.td} ${CARTES.libelle}`}>{(s.types as Record<string, string>)[st.type] ?? st.type}</td>
                  <td data-libelle={u.colPeriode} className={`${CARTES.td} ${CARTES.libelle} lg:whitespace-nowrap`}>{periodeLisible(st.periodeDebut, st.periodeFin, locale) ?? u.periodeVide}</td>
                  <td data-libelle={u.colVersion} className={`${CARTES.td} ${CARTES.libelle}`}>{u.versionN.replace('{n}', String(st.version))}</td>
                  <td data-libelle={u.colStatut} className={`${CARTES.td} ${CARTES.libelle}`}><span className={`inline-block rounded-full px-2.5 py-0.5 text-sm ${STATUT_STYLE[st.statut] ?? ''}`}>{(s.statuts as Record<string, string>)[st.statut] ?? st.statut}</span></td>
                  <td data-libelle={u.colReference} className={`${CARTES.td} ${CARTES.libelle}`}>{st.referenceInterne ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
