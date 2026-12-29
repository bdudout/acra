'use client'

import { Fragment, useEffect, useState, useCallback } from 'react'
import { Download } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Navbar from '@/components/Navbar'
import EspaceParametres from '@/components/EspaceParametres'
import IntegriteJournal from '@/components/IntegriteJournal'
import RetentionJournal from '@/components/RetentionJournal'
import EnTetePage from '@/components/ui/EnTetePage'
import { CARTES } from '@/components/tableau-cartes'
import { isAdminRole } from '@/lib/permissions'
import { libelleActionAudit, libelleCibleAudit, libelleRoleAudit } from '@/lib/audit-libelles'
import { useTranslation } from '@/lib/i18n/context'
import Illustration from '@/components/ui/Illustration'

interface AuditLog {
  id: string
  action: string
  userId: string | null
  userEmail: string | null
  userRole: string | null
  targetId: string | null
  targetType: string | null
  ip: string | null
  details: string | null
  createdAt: string
}

// Libellé d'abord, puis le code exact : c'est lui que portent le filtre et l'export.
function ActionJournal({ action, libelle }: { action: string; libelle: string | null }) {
  return <>
    {libelle && <span className="block font-medium text-gray-900 wrap-break-word">{libelle}</span>}
    <code className="font-mono text-xs text-gray-600 break-all">{action}</code>
  </>
}

const LOCALE_BCP47: Record<string, string> = { fr: 'fr-FR', en: 'en-GB', de: 'de-DE', es: 'es-ES', it: 'it-IT' }

function formatDate(iso: string, locale?: string) {
  // Locale BCP 47 explicite (corrige l'affichage au format système du runtime)
  return new Date(iso).toLocaleString((locale && LOCALE_BCP47[locale]) || 'fr-FR', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
}

export default function AuditLogPage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const { t, locale } = useTranslation()
  const [logs, setLogs]               = useState<AuditLog[]>([])
  const [total, setTotal]             = useState(0)
  const [pages, setPages]             = useState(1)
  const [availableActions, setAvailableActions] = useState<string[]>([])
  const [loading, setLoading]         = useState(false)
  const [expanded, setExpanded]       = useState<string | null>(null)

  // Filters
  const [page, setPage]               = useState(1)
  const [filterAction, setFilterAction] = useState('')
  const [filterFrom, setFilterFrom]   = useState('')
  const [filterTo, setFilterTo]       = useState('')

  const userRole = (session?.user as any)?.role

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/auth/signin')
    if (status === 'authenticated' && !isAdminRole(userRole)) router.push('/dashboard')
  }, [status, userRole, router])

  const fetchLogs = useCallback(async () => {
    setLoading(true)
    const params = new URLSearchParams({ page: String(page), limit: '50' })
    if (filterAction) params.set('action', filterAction)
    if (filterFrom)   params.set('from',   filterFrom)
    if (filterTo)     params.set('to',     filterTo)

    try {
      const res = await fetch(`/api/admin/audit-log?${params}`)
      const data = await res.json()
      setLogs(data.logs ?? [])
      setTotal(data.total ?? 0)
      setPages(data.pages ?? 1)
      if (data.availableActions?.length) setAvailableActions(data.availableActions)
    } finally {
      setLoading(false)
    }
  }, [page, filterAction, filterFrom, filterTo])

  useEffect(() => {
    if (status === 'authenticated' && isAdminRole(userRole)) {
      fetchLogs()
    }
  }, [fetchLogs, status, userRole])

  function resetFilters() {
    setFilterAction('')
    setFilterFrom('')
    setFilterTo('')
    setPage(1)
  }

  if (status !== 'authenticated' || !isAdminRole(userRole)) return null

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" tabIndex={-1} className="cadre py-8">

      <EspaceParametres actif="audit">

      <EnTetePage illustration="G9" titre={t.parametres.entrees.audit.nom} sousTitre={t.audit.eventsCount.replace('{n}', total.toLocaleString((LOCALE_BCP47[locale]) || 'fr-FR'))} />
      {/* Intégrité du journal (chaîne d'empreintes) : vérification réservée au super-administrateur. */}
      {(session?.user as { role?: string } | undefined)?.role === 'SUPER_ADMIN' && <div className="grid gap-x-6 lg:grid-cols-2"><IntegriteJournal /><RetentionJournal /></div>}

      {/* Filters */}
      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-end">
        <div className="flex min-w-0 max-w-full flex-col gap-1">
          <label htmlFor="audit-filtre-action" className="text-sm font-medium text-gray-700">{t.audit.filterAction}</label>
          <select
            id="audit-filtre-action"
            value={filterAction}
            onChange={e => { setFilterAction(e.target.value); setPage(1) }}
            className="champ-filtre"
          >
            <option value="">{t.audit.filterAll}</option>
            {availableActions.map(a => (
              <option key={a} value={a}>{libelleActionAudit(t, a) ? `${libelleActionAudit(t, a)} (${a})` : a}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="audit-filtre-du" className="text-sm font-medium text-gray-700">{t.audit.filterFrom}</label>
          <input
            id="audit-filtre-du"
            type="datetime-local"
            value={filterFrom}
            onChange={e => { setFilterFrom(e.target.value); setPage(1) }}
            className="champ-filtre"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="audit-filtre-au" className="text-sm font-medium text-gray-700">{t.audit.filterTo}</label>
          <input
            id="audit-filtre-au"
            type="datetime-local"
            value={filterTo}
            onChange={e => { setFilterTo(e.target.value); setPage(1) }}
            className="champ-filtre"
          />
        </div>

        <button
          onClick={resetFilters}
          className="btn-secondary text-sm"
        >
          {t.audit.reset}
        </button>

        <button
          onClick={fetchLogs}
          disabled={loading}
          className="btn-secondary text-sm disabled:opacity-50"
        >
          {loading ? t.audit.loading : t.audit.refresh}
        </button>

        <a
          href={(() => {
            const params = new URLSearchParams()
            if (filterAction) params.set('action', filterAction)
            if (filterFrom)   params.set('from', filterFrom)
            if (filterTo)     params.set('to', filterTo)
            return `/api/admin/audit-log/export?${params}`
          })()}
          download
          className="btn-secondary inline-flex items-center gap-1.5 text-sm"
        >
          <Download size={16} aria-hidden="true" /> {t.audit.exportCsv}
        </a>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="lg:overflow-x-auto">
          <table className={CARTES.table}>
            <thead className={CARTES.thead(false)}>
              <tr>
                <th scope="col" className="px-3 py-3 font-semibold whitespace-nowrap">{t.audit.colDate}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t.audit.colAction}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t.audit.colUser}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t.audit.colRole}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t.audit.colIp}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t.audit.colTarget}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t.audit.colDetails}</th>
              </tr>
            </thead>
            <tbody className={CARTES.tbody}>
              {logs.length === 0 ? (
                <tr className="max-lg:block">
                  <td colSpan={7} className="text-center py-12 text-gray-600 max-lg:block">
                    {loading ? t.audit.loading : <><Illustration id={filterAction || filterFrom || filterTo ? 'V12' : 'V31'} />{t.audit.empty}</>}
                  </td>
                </tr>
              ) : logs.map(log => {
                const isExpanded = expanded === log.id
                let detailsObj: Record<string, unknown> | null = null
                try {
                  if (log.details) detailsObj = JSON.parse(log.details)
                } catch {}

                return (
                  <Fragment key={log.id}>
                  <tr className={`${CARTES.tr} hover:bg-gray-50`}>
                    <td className={`${CARTES.td} ${CARTES.libelle} text-gray-600 whitespace-nowrap tabular-nums max-lg:whitespace-normal`} data-libelle={t.audit.colDate}>
                      {formatDate(log.createdAt, locale)}
                    </td>
                    <td className={`${CARTES.td} ${CARTES.large} max-lg:order-first`}>
                      <ActionJournal action={log.action} libelle={libelleActionAudit(t, log.action, log.details)} />
                    </td>
                    <td className={`${CARTES.td} ${CARTES.libelle} text-gray-700 wrap-anywhere lg:max-w-64`} data-libelle={t.audit.colUser}>
                      {log.userEmail ?? log.userId ?? <span className="text-gray-500">—</span>}
                    </td>
                    <td className={`${CARTES.td} ${CARTES.libelle}`} data-libelle={t.audit.colRole}>
                      {log.userRole ? (
                        <span className="text-gray-700">{libelleRoleAudit(t, log.userRole)}</span>
                      ) : <span className="text-gray-500">—</span>}
                    </td>
                    <td className={`${CARTES.td} ${CARTES.libelle} text-gray-600 tabular-nums wrap-anywhere`} data-libelle={t.audit.colIp}>
                      {log.ip ?? <span className="text-gray-500">—</span>}
                    </td>
                    <td className={`${CARTES.td} ${CARTES.libelle} text-gray-700`} data-libelle={t.audit.colTarget}>
                      {log.targetType && log.targetId
                        ? <span>{libelleCibleAudit(t, log.targetType)}</span>
                        : <span className="text-gray-500">—</span>}
                    </td>
                    <td className={`${CARTES.td} ${CARTES.libelle}`} data-libelle={t.audit.colDetails}>
                      {detailsObj ? (
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => setExpanded(isExpanded ? null : log.id)}
                          className="inline-flex min-h-6 items-center text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11"
                        >
                          {isExpanded ? t.audit.hide : t.audit.show}
                        </button>
                      ) : <span className="text-gray-500">—</span>}
                    </td>
                  </tr>
                  {isExpanded && detailsObj && (
                    <tr className="max-lg:block">
                      <td colSpan={7} className="px-3 pb-3 max-lg:block max-lg:px-4">
                        <pre className="rounded-lg bg-gray-100 p-3 text-sm text-gray-700 whitespace-pre-wrap wrap-anywhere">
                          {JSON.stringify(detailsObj, null, 2)}
                        </pre>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pages > 1 && (
          <div className="border-t border-gray-100 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-gray-600">
              {t.audit.pageOf.replace('{page}', String(page)).replace('{pages}', String(pages))}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(p => p - 1)}
                className="btn-secondary text-sm disabled:opacity-40"
              >
                ← {t.audit.prev}
              </button>
              <button
                disabled={page >= pages}
                onClick={() => setPage(p => p + 1)}
                className="btn-secondary text-sm disabled:opacity-40"
              >
                {t.audit.next} →
              </button>
            </div>
          </div>
        )}
      </div>
      </EspaceParametres>
      </main>
    </div>
  )
}
