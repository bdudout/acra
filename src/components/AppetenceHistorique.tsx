'use client'

// ─── Historique d'appétence : instantanés mensuels et tendance ───────────────────────────────────────────────────────
// Résumés d'agrégats figés chaque mois (cron + action manuelle) ; la tendance compare chaque mois au précédent.
import { useCallback, useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import type { Tendance } from '@/lib/appetit-historique'
import Illustration from '@/components/ui/Illustration'

export default function AppetenceHistorique() {
  const { t, locale } = useTranslation()
  const h = t.appetence.historique
  const [data, setData] = useState<{ canWrite: boolean; tendances: Tendance[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(() => { fetch('/api/appetence/historique').then(r => (r.ok ? r.json() : null)).then(setData).catch(() => {}) }, [])
  useEffect(() => { load() }, [load])
  async function figer() {
    setBusy(true); setMsg(null)
    const res = await fetch('/api/appetence/historique', { method: 'POST' }).catch(() => null)
    setBusy(false)
    if (res?.ok) { setMsg(h.saved); load() } else setMsg(h.failed)
  }
  if (!data) return null
  const sens = h.sens as Record<string, string>
  const voyants = t.appetence.voyants as Record<string, string>
  /** « 2026-11 » → « novembre 2026 ». */
  const mois = (p: string) => (/^\d{4}-\d{2}$/.test(p) ? new Date(`${p}-01T00:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }) : p)
  const lignes = [...data.tendances].reverse()
  return (
    <section className="card p-4 sm:p-6" aria-labelledby="appetence-historique">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="appetence-historique" className="text-xl font-semibold text-gray-900">{h.title}</h2>
        {lignes.length > 0 && <a href={`/api/appetence/historique?format=xlsx&lang=${locale}`} className="inline-flex min-h-6 items-center gap-1.5 text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11"><Download size={16} aria-hidden="true" />{h.export}</a>}
      </div>
      {/* Création d'un instantané, à part des mois déjà figés. */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
        <p className="max-w-2xl text-sm text-gray-600">{h.hint}</p>
        {data.canWrite && <button type="button" disabled={busy} onClick={figer} className="btn-secondary text-sm">{h.capture}</button>}
        {msg && <p role="status" className="w-full text-sm text-gray-700">{msg}</p>}
      </div>
      {lignes.length === 0 ? <div className="mt-4 text-center text-base text-gray-600"><Illustration id="V27" />{h.empty}</div> : (
        <div role="region" aria-label={h.title} tabIndex={0} className="mt-2 overflow-x-auto">
          <table className="w-full text-base" aria-label={h.title}>
            <thead><tr className="border-b border-gray-200 text-left text-sm text-gray-600">
              <th className="py-2 pr-3">{h.periode}</th><th className="py-2 px-2">{h.globalLabel}</th><th className="py-2 px-2 text-right">{h.hors}</th><th className="py-2 px-2 text-right">{h.kri}</th><th className="py-2 px-2 text-right">{h.maturite}</th><th className="py-2 pl-2">{h.sensCol}</th>
            </tr></thead>
            <tbody>
              {lignes.map(x => (
                <tr key={x.periode} className="border-b border-gray-200 last:border-b-0">
                  <td className="py-2 pr-3 whitespace-nowrap">{mois(x.periode)}</td>
                  <td className="py-2 px-2">{voyants[x.resume.global] ?? x.resume.global}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{x.resume.appetit ? `${x.resume.appetit.horsAppetit}/${x.resume.appetit.evalues}` : '—'}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{x.resume.kri ? x.resume.kri.alerte + x.resume.kri.critique : '—'}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{x.resume.maturite.length ? x.resume.maturite.reduce((n, m) => n + m.belowTarget, 0) : '—'}</td>
                  <td className="py-2 pl-2">{x.sens ? <span className={x.sens === 'DEGRADATION' ? 'text-red-700' : x.sens === 'AMELIORATION' ? 'text-green-700' : 'text-gray-700'}>{x.sens === 'AMELIORATION' ? '↗ ' : x.sens === 'DEGRADATION' ? '↘ ' : '→ '}{sens[x.sens]}</span> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
