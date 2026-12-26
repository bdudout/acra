'use client'

// ─── Pied de page global ──────────────────────────────────────────────────────
// Copyright + liens légaux (mentions, confidentialité). Présent sur toute l'app.

import Link from 'next/link'
import { useTranslation } from '@/lib/i18n/context'

export default function Footer() {
  const { t } = useTranslation()
  return (
    <footer className="border-t border-gray-200 bg-white mt-auto">
      <div className="cadre py-4 flex items-center justify-between flex-wrap gap-3 text-sm text-gray-600">
        <span>© {new Date().getFullYear()} ACRA — Augmented Cyber (& Business) Risk Analysis</span>
        <div className="flex gap-4">
          <Link href="/legal/privacy" className="hover:text-gray-900 hover:underline transition-colors">
            {t.legal.mentions.footerPrivacy}
          </Link>
          <Link href="/legal/mentions" className="hover:text-gray-900 hover:underline transition-colors">
            {t.legal.privacy.footerMentions}
          </Link>
        </div>
      </div>
    </footer>
  )
}
