'use client'
// Rétention du journal d'audit (super-administrateur) : durée en mois (vide = illimitée) et dernières purges archivées.
// i18n ×5 (t.auditRetention). cf. lib/audit-retention, lib/audit-purge.server.
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import ConfirmDialog from '@/components/ConfirmDialog'

type Purge = { id: string; nb: number; jusquaSeq: string; avant: string; archiveCle: string; archiveSha256: string; createdAt: string }
type Etat = { retentionMois: number | null; min: number; max: number; purges: Purge[] }

export default function RetentionJournal() {
  const { t, locale } = useTranslation()
  const l = t.auditRetention
  const [etat, setEtat] = useState<Etat | null>(null)
  const [saisie, setSaisie] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null)
  const [erreur, setErreur] = useState(false)
  const [confirmation, setConfirmation] = useState<number | null>(null)

  const charger = useCallback(async () => {
    setErreur(false)
    const r = await fetch('/api/admin/audit-log/retention').catch(() => null)
    const d: Etat | null = r?.ok ? await r.json().catch(() => null) : null
    if (!d) { setErreur(true); return }
    setEtat(d); setSaisie(d.retentionMois == null ? '' : String(d.retentionMois))
  }, [])
  useEffect(() => { void charger() }, [charger])

  async function envoyer(valeur: number | null) {
    setMessage(null)
    const r = await fetch('/api/admin/audit-log/retention', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ retentionMois: valeur }) }).catch(() => null)
    if (r?.ok) { setMessage({ ok: true, texte: l.enregistre }); void charger(); return }
    const d = r ? await r.json().catch(() => ({})) : {}
    setMessage({ ok: false, texte: d?.error === 'retention_hors_bornes' ? l.horsBornes.replace('{min}', String(etat?.min ?? 12)).replace('{max}', String(etat?.max ?? 240)) : l.erreurEnregistrement })
  }
  // Une baisse de durée (ou le passage d'« illimitée » à une durée) peut déclencher des purges : confirmation.
  function enregistrer() {
    const valeur = saisie.trim() === '' ? null : Number(saisie)
    const actuelle = etat?.retentionMois ?? null
    const baisse = valeur != null && (actuelle == null || valeur < actuelle)
    if (baisse) setConfirmation(valeur); else void envoyer(valeur)
  }
  if (erreur) return (
    <section aria-label={l.titre} className="card mb-6 p-4 text-sm">
      <h2 className="font-semibold text-gray-900 dark:text-gray-100">{l.titre}</h2>
      <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 text-red-700 dark:text-red-300">
        <span>{l.erreurChargement}</span>
        <button type="button" className="btn-secondary text-sm" onClick={() => void charger()}>{l.reessayer}</button>
      </div>
    </section>
  )
  if (!etat) return <p role="status" className="mb-6 text-sm text-gray-600 dark:text-gray-300">{t.pagination.chargement}</p>
  return (
    <section aria-label={l.titre} className="card mb-6 p-4 text-sm">
      <h2 className="font-semibold text-gray-900 dark:text-gray-100">{l.titre}</h2>
      <p className="text-gray-600 dark:text-gray-300">{l.aide}</p>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="text-xs text-gray-700 dark:text-gray-200">{l.duree.replace('{min}', String(etat.min)).replace('{max}', String(etat.max))}
          <input type="number" min={etat.min} max={etat.max} className="input mt-1 block w-32 text-sm" placeholder={l.illimitee} value={saisie} onChange={e => setSaisie(e.target.value)} />
        </label>
        <button type="button" className="btn-secondary text-sm" onClick={enregistrer}>{l.enregistrer}</button>
      </div>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`mt-1 ${message.ok ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>{message.texte}</p>}
      <p className="mt-2 text-gray-600 dark:text-gray-300">{etat.retentionMois == null ? l.actuelleIllimitee : l.actuelle.replace('{n}', String(etat.retentionMois))}</p>
      {etat.purges.length > 0 && (
        <ul aria-label={l.purges} className="mt-2 space-y-1 text-xs text-gray-700 dark:text-gray-200">
          {etat.purges.map(p => (
            <li key={p.id}>{l.purge.replace('{date}', new Date(p.createdAt).toLocaleString(locale)).replace('{n}', p.nb.toLocaleString(locale)).replace('{seq}', p.jusquaSeq)} — <code className="break-all">{p.archiveCle}</code> <span className="text-gray-600 dark:text-gray-400">(SHA-256 {p.archiveSha256.slice(0, 16)}…)</span></li>
          ))}
        </ul>
      )}
      {confirmation != null && (
        <ConfirmDialog variant="warning" title={l.confirmerBaisseTitre} confirmLabel={l.confirmerBaisseBtn}
          message={l.confirmerBaisse.replace('{ancienne}', etat.retentionMois == null ? l.illimitee : l.moisN.replace('{n}', String(etat.retentionMois))).replace('{nouvelle}', l.moisN.replace('{n}', String(confirmation)))}
          onConfirm={() => { const v = confirmation; setConfirmation(null); void envoyer(v) }} onCancel={() => setConfirmation(null)} />
      )}
    </section>
  )
}
