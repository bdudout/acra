'use client'

// ─── Registre des traitements : identité du responsable (RGPD art. 30 §1 a) ───
// Responsable du traitement, représentant (art. 27) et délégué à la protection des données. Le DPO désigné dans ACRA
// (rôle DPO) est repris automatiquement ; sinon, saisie libre. API : /api/ropa/identite.
import { useEffect, useState } from 'react'
import { Building2 } from 'lucide-react'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useTranslation } from '@/lib/i18n/context'
import type { IdentiteEffective, IdentiteSaisie, Personne } from '@/lib/ropa-identite'

export interface DonneesIdentite { saisie: IdentiteSaisie; designes: Personne[]; effective: IdentiteEffective }

/** `onCharge` : données lues au premier affichage (jamais après un enregistrement : la carte ne change pas de place en cours de saisie).
 *  `initiales` : données déjà lues ; la carte, complète, s'affiche alors repliée. */
export default function RopaIdentiteCard({ onCharge, initiales }: { onCharge?: (d: DonneesIdentite) => void; initiales?: DonneesIdentite } = {}) {
  const { t } = useTranslation()
  const r = t.ropa.identite
  const [data, setData] = useState<DonneesIdentite | null>(initiales ?? null)
  const [form, setForm] = useState<IdentiteSaisie | null>(initiales?.saisie ?? null)
  const [statut, setStatut] = useState<string | null>(null)

  useEffect(() => {
    if (initiales) return
    fetch('/api/ropa/identite').then(x => (x.ok ? x.json() : null)).then((d: DonneesIdentite | null) => { if (d) { setData(d); setForm(d.saisie); onCharge?.(d) } }).catch(() => {})
    // Lecture unique au montage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function enregistrer() {
    if (!form) return
    setStatut(null)
    const res = await fetch('/api/ropa/identite', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }).catch(() => null)
    if (!res?.ok) { setStatut(t.ropa.err_generic); return }
    const d = (await res.json()) as DonneesIdentite
    setData(d); setForm(d.saisie); setStatut(r.enregistre)
  }

  if (!data || !form) return null
  const champ = 'mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-base dark:bg-gray-900 dark:border-gray-600'
  const label = 'text-sm text-gray-700 dark:text-gray-200'
  const saisir = (k: keyof IdentiteSaisie, libelle: string) => (
    <label className={label}>{libelle}<input aria-label={libelle} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} className={champ} /></label>
  )

  const manquant = data.effective.manquants.length > 0
  const contenu = <div className="space-y-4">
      <p className="text-sm text-gray-600 dark:text-gray-300">{r.aide}</p>
      {manquant && <p role="status" className="rounded-sm bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">{r.manque}</p>}
      <div className="grid gap-3 md:grid-cols-3">
        {saisir('responsableNom', r.responsable)}
        {saisir('responsableAdresse', r.adresse)}
        {saisir('responsableContact', r.contact)}
        {saisir('representantNom', r.representant)}
        {saisir('representantContact', r.representantContact)}
      </div>
      {/* DPO désigné dans ACRA : repris automatiquement ; sinon saisie libre. */}
      {data.designes.length > 0
        ? <p className="text-sm text-gray-700 wrap-break-word dark:text-gray-200">{r.dpoDesigne.replace('{noms}', data.designes.map(d => `${d.nom} (${d.contact})`).join(', '))}</p>
        : <div className="space-y-2">
            <p className="text-sm text-gray-600 dark:text-gray-300">{r.dpoLibre}</p>
            <div className="grid gap-3 md:grid-cols-2">{saisir('dpoNom', r.dpo)}{saisir('dpoContact', r.dpoContact)}</div>
          </div>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={enregistrer} className="btn-secondary text-sm">{r.enregistrer}</button>
        {statut && <span role="status" className="text-sm text-gray-600 dark:text-gray-300">{statut}</span>}
      </div>
    </div>

  if (initiales) return <SectionRepliable className="mt-6" titre={r.titre} resume={data.saisie.responsableNom} erreur={manquant}>{contenu}</SectionRepliable>
  return (
    <section className="card mb-6 space-y-2 p-4 sm:p-6" aria-labelledby="ropa-identite-titre">
      <h2 id="ropa-identite-titre" className="flex items-center gap-2 text-xl font-semibold text-gray-900 dark:text-gray-100"><Building2 size={20} className="shrink-0" aria-hidden="true" />{r.titre}</h2>
      {contenu}
    </section>
  )
}
