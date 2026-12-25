'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslation } from '@/lib/i18n/context'

type AdminTab = 'dashboard' | 'users' | 'security' | 'smtp' | 'journalisation' | 'audit' | 'recovery' | 'organizations' | 'instance' | 'storage' | 'demo'

/**
 * Navigation interne de l'espace d'administration (composant partagé).
 * Libellés seuls : dix entrées tiennent alors sur une ligne dans le cadre commun (refonte 2026-12).
 */
export default function AdminNav({ active }: { active: AdminTab }) {
  const { t } = useTranslation()
  const { data: session } = useSession()
  const isSuperAdmin = (session?.user as any)?.role === 'SUPER_ADMIN'
  // Onglet « Démo » : uniquement sur une instance de démo (statut renvoyé par l'API).
  const [isDemo, setIsDemo] = useState(false)
  useEffect(() => {
    fetch('/api/demo/status').then(r => r.ok ? r.json() : null).then(s => setIsDemo(!!s?.demo)).catch(() => {})
  }, [])

  const items = [
    { key: 'dashboard', href: '/admin',          label: t.admin.navDashboard },
    { key: 'users',     href: '/admin/users',    label: t.admin.navUsers },
    // Gestion des organisations — réservée au super-administrateur (multi-organisation).
    ...(isSuperAdmin ? [{ key: 'organizations', href: '/admin/organizations', label: t.admin.navOrganizations }] : []),
    // Paramètres d'instance (identité, activation des modules, clés d'API, webhooks) — super-admin.
    ...(isSuperAdmin ? [{ key: 'instance', href: '/admin/instance', label: t.admin.navInstance }] : []),
    { key: 'storage', href: '/admin/storage', label: t.admin.navStorage },
    // Sécurité (politique mdp, SMTP, SSO) et SMTP = réglages d'INSTANCE → super-admin uniquement.
    ...(isSuperAdmin ? [{ key: 'security', href: '/admin/security', label: t.admin.navSecurity }] : []),
    ...(isSuperAdmin ? [{ key: 'smtp',     href: '/admin/smtp',     label: t.admin.navSmtp }] : []),
    // Journalisation & SIEM (transfert des journaux de sécurité) = réglage d'instance.
    ...(isSuperAdmin ? [{ key: 'journalisation', href: '/admin/journalisation', label: t.admin.navJournalisation }] : []),
    // Journal d'audit : scopé par organisation → visible aussi par les ADMIN
    // (leur périmètre) ; le SUPER_ADMIN voit tout, événements d'instance inclus.
    { key: 'audit', href: '/admin/audit', label: t.admin.navAudit },
    { key: 'recovery',  href: '/admin/recovery', label: t.admin.navRecovery },
    // Réglages du site de démonstration — super-administrateur + instance de démo.
    ...(isSuperAdmin && isDemo ? [{ key: 'demo', href: '/admin/demo', label: t.admin.navDemo }] : []),
  ] as const

  return (
    <nav className="mb-6 flex flex-wrap gap-1 border-b border-gray-200 pb-2 dark:border-gray-700" aria-label={t.a11y.adminNav}>
      {items.map(({ key, href, label }) => {
        const isActive = key === active
        return (
          <Link
            key={key}
            href={href}
            aria-current={isActive ? 'page' : undefined}
            className={`inline-flex min-h-9 items-center rounded-lg px-2.5 py-1.5 text-sm font-medium pointer-coarse:min-h-11 ${
              isActive ? 'bg-ebios-100 text-ebios-700' : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
