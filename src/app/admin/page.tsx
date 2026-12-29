'use client'

import { AlertTriangle, CheckCircle2, ClipboardList, Download, FileText, KeyRound, Lock, LockOpen, Pin, Server, ShieldCheck, Trash2, UserPlus, Users, XCircle, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import EspaceParametres from '@/components/EspaceParametres'
import VersionCard from '@/components/VersionCard'
import EnTetePage from '@/components/ui/EnTetePage'
import { type UserRole, isAdminRole, ROLES_ATTRIBUABLES } from '@/lib/permissions'
import { useTranslation } from '@/lib/i18n/context'
import { formatDateTime } from '@/lib/format'
import { libelleActionAudit } from '@/lib/audit-libelles'

interface Stats {
  totalUsers:    number
  activeUsers:   number
  suspendedUsers:number
  byRole:        Record<string, number>
  recentEvents:  RecentEvent[]
  totalAnalyses: number
}

interface RecentEvent {
  id:        string
  action:    string
  userEmail: string | null
  createdAt: string
  details?:  string | null
}

const ACTION_ICONS: Record<string, LucideIcon> = {
  LOGIN_SUCCESS:    CheckCircle2,
  LOGIN_FAILED:     AlertTriangle,
  REGISTER:         UserPlus,
  ROLE_CHANGED:     KeyRound,
  USER_DELETED:     Trash2,
  USER_SUSPENDED:   Lock,
  USER_ACTIVATED:   LockOpen,
  ANALYSE_CREATED:  FileText,
  ANALYSE_APPROVED: CheckCircle2,
  ANALYSE_REJECTED: XCircle,
  EXPORT:           Download,
}

export default function AdminDashboardPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const { t, locale } = useTranslation()
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)

  const currentRole = (session?.user as any)?.role ?? 'ANALYSTE'
  const superAdmin = currentRole === 'SUPER_ADMIN'

  useEffect(() => {
    if (status === 'loading') return
    if (!session?.user || !isAdminRole(currentRole)) {
      router.replace('/dashboard')
    }
  }, [session, status, currentRole, router])

  useEffect(() => {
    if (!isAdminRole(currentRole)) return

    // Fetch users + audit log in parallel
    Promise.all([
      fetch('/api/admin/users').then(r => r.json()),
      fetch('/api/admin/audit-log?limit=5').then(r => r.json()),
    ]).then(([usersData, auditData]) => {
      const users: Array<{ role: UserRole; isActive: boolean }> = usersData.users ?? []
      const byRole: Record<string, number> = {}
      for (const u of users) {
        byRole[u.role] = (byRole[u.role] ?? 0) + 1
      }
      setStats({
        totalUsers:     users.length,
        activeUsers:    users.filter(u => u.isActive).length,
        suspendedUsers: users.filter(u => !u.isActive).length,
        byRole,
        recentEvents:   auditData.logs ?? [],
        totalAnalyses:  0, // not tracked here
      })
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [currentRole])

  if (status === 'loading' || loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin w-8 h-8 border-4 border-ebios-500 border-t-transparent rounded-full" />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">

        <EspaceParametres actif="plateforme">

        <EnTetePage illustration="G1" titre={t.parametres.entrees.plateforme.nom} sousTitre={t.adminDashboard.subtitle} />

        {/* Version & mises à jour (super-admin) */}
        {currentRole === 'SUPER_ADMIN' && <VersionCard />}

        {/* KPIs principaux */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="card p-4">
            <div className="text-2xl font-bold text-gray-900 tabular-nums">{stats?.totalUsers ?? 0}</div>
            <div className="text-sm text-gray-600 mt-1">{t.adminDashboard.kpiTotalUsers}</div>
          </div>
          <div className="card p-4">
            <div className="text-2xl font-bold text-gray-900 tabular-nums">{stats?.activeUsers ?? 0}</div>
            <div className="text-sm text-gray-600 mt-1">{t.adminDashboard.kpiActiveUsers}</div>
          </div>
          <div className="card p-4">
            <div className="text-2xl font-bold text-gray-900 tabular-nums">{stats?.suspendedUsers ?? 0}</div>
            <div className="text-sm text-gray-600 mt-1">{t.adminDashboard.kpiSuspended}</div>
          </div>
          <Link href="/admin/audit" className="card p-4 hover:border-ebios-300">
            <div className="flex h-8 items-center text-ebios-700"><ClipboardList size={24} aria-hidden="true" /></div>
            <div className="text-sm text-gray-600 mt-1">{t.adminDashboard.kpiAudit}</div>
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Répartition par rôle */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-gray-900">{t.adminDashboard.rolesTitle}</h2>
              <Link href="/admin/users" className="inline-flex min-h-6 items-center text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11">{t.adminDashboard.manage} →</Link>
            </div>
            <div className="space-y-2">
              {([...ROLES_ATTRIBUABLES] as UserRole[]).map(role => {
                const count = stats?.byRole[role] ?? 0
                const total = stats?.totalUsers ?? 1
                const pct   = total > 0 ? Math.round(count / total * 100) : 0
                return (
                  <div key={role} className="flex items-center gap-3">
                    <span className="w-40 shrink-0 text-sm text-gray-700">
                      {t.roles[role]}
                    </span>
                    <div className="flex-1 bg-gray-100 rounded-full h-2" aria-hidden="true">
                      <div
                        className="bg-ebios-500 h-2 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-sm font-semibold text-gray-700 min-w-6 text-right tabular-nums">{count}</span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Activité récente */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-gray-900">{t.adminDashboard.recentTitle}</h2>
              <Link href="/admin/audit" className="inline-flex min-h-6 items-center text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11">{t.adminDashboard.seeAll} →</Link>
            </div>
            <div className="space-y-2">
              {(stats?.recentEvents ?? []).length === 0 ? (
                <p className="text-sm text-gray-500 italic text-center py-4">{t.adminDashboard.noEvents}</p>
              ) : stats?.recentEvents.map(ev => (
                <div key={ev.id} className="flex items-start gap-3 py-1.5 border-b border-gray-100 last:border-0">
                  {(() => { const AI = ACTION_ICONS[ev.action] ?? Pin; return <span className="shrink-0 text-gray-500"><AI size={16} aria-hidden="true" /></span> })()}
                  <div className="flex-1 min-w-0">
                    {/* Libellé d'abord ; le code exact reste lisible pour la recherche et l'export. */}
                    {libelleActionAudit(t, ev.action, ev.details) && <div className="text-sm font-medium text-gray-800">{libelleActionAudit(t, ev.action, ev.details)}</div>}
                    <code className="block font-mono text-xs text-gray-600 break-all">{ev.action}</code>
                    <div className="text-sm text-gray-600 wrap-anywhere">
                      {ev.userEmail ?? '—'} · {formatDateTime(ev.createdAt, locale)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* Raccourcis */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          <Link href="/admin/users" className="card p-4 hover:border-ebios-300 flex items-start gap-3">
            <span className="shrink-0 text-ebios-700"><Users size={24} aria-hidden="true" /></span>
            <div>
              <div className="font-semibold text-gray-900">{t.adminDashboard.scUsers}</div>
              <div className="text-sm text-gray-600">{t.adminDashboard.scUsersDesc}</div>
            </div>
          </Link>
          {superAdmin && (
          <Link href="/admin/security" className="card p-4 hover:border-ebios-300 flex items-start gap-3">
            <span className="shrink-0 text-ebios-700"><ShieldCheck size={24} aria-hidden="true" /></span>
            <div>
              <div className="font-semibold text-gray-900">{t.adminDashboard.scSecurity}</div>
              <div className="text-sm text-gray-600">{t.adminDashboard.scSecurityDesc}</div>
            </div>
          </Link>
          )}
          <Link href="/admin/audit" className="card p-4 hover:border-ebios-300 flex items-start gap-3">
            <span className="shrink-0 text-ebios-700"><ClipboardList size={24} aria-hidden="true" /></span>
            <div>
              <div className="font-semibold text-gray-900">{t.adminDashboard.scAudit}</div>
              <div className="text-sm text-gray-600">{t.adminDashboard.scAuditDesc}</div>
            </div>
          </Link>
          {superAdmin && (
          <Link href="/admin/instance" className="card p-4 hover:border-ebios-300 flex items-start gap-3">
            <span className="shrink-0 text-ebios-700"><Server size={24} aria-hidden="true" /></span>
            <div>
              <div className="font-semibold text-gray-900">{t.adminDashboard.scInstance}</div>
              <div className="text-sm text-gray-600">{t.adminDashboard.scInstanceDesc}</div>
            </div>
          </Link>
          )}
        </div>

      </EspaceParametres>

      </main>
    </div>
  )
}
