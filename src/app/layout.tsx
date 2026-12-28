import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { Providers } from './providers'
import Footer from '@/components/Footer'
import SkipLink from '@/components/SkipLink'
import CookieBanner from '@/components/CookieBanner'
import DemoBanner from '@/components/DemoBanner'
import { isDemoInstance } from '@/lib/demo-server'
import { THEME_SCRIPT } from '@/lib/theme-script'
import { headers } from 'next/headers'
import { getServerT } from '@/lib/i18n'
import { urlPublique } from '@/lib/url-publique'
import { getBranding } from '@/lib/branding.server'
import { BrandingProvider } from '@/components/BrandingProvider'
import SignalementErreursApi from '@/components/SignalementErreursApi'

const inter = Inter({ subsets: ['latin'] })

const BASE_URL = urlPublique()

// Couleur de la barre du navigateur (mobile) + color-scheme natif, assortis au thème
export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
    { media: '(prefers-color-scheme: dark)',  color: '#10192a' },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: {
    default: 'ACRA — Augmented Cyber (& Business) Risk Analysis',
    template: '%s | ACRA',
  },
  description:
    "Risques, conformité, incidents : un seul plan d’action. Plateforme GRC open source, avec analyse de risques guidée EBIOS RM (ANSSI) et ISO/IEC 27005.",
  keywords: [
    'GRC', 'plan d’action', 'EBIOS RM', 'ANSSI', 'analyse de risques', 'cybersécurité', 'ISO 27005',
    'risk management', 'RSSI', 'scénarios de risque', 'ACRA',
  ],
  authors: [{ name: 'ACRA Contributors' }],
  creator: 'ACRA',
  openGraph: {
    type: 'website',
    locale: 'fr_FR',
    url: BASE_URL,
    siteName: 'ACRA — Augmented Cyber (& Business) Risk Analysis',
    title: 'ACRA — Risques, conformité, incidents : un seul plan d’action',
    description:
      "Chaque constat rejoint l’action déjà prévue. Plateforme GRC open source, EBIOS RM et ISO/IEC 27005.",
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'ACRA — Augmented Cyber (& Business) Risk Analysis',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ACRA — Risques, conformité, incidents : un seul plan d’action',
    description:
      "Chaque constat rejoint l’action déjà prévue. Plateforme GRC open source, EBIOS RM et ISO/IEC 27005.",
    images: ['/og-image.png'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-snippet': -1 },
  },
  // Favicons servis par la convention App Router (src/app/icon.png + apple-icon.png).
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Nonce CSP (issue #108) posé par le proxy (src/proxy.ts) en production — appliqué au
  // script de thème inline pour qu'il soit autorisé sans `'unsafe-inline'`.
  const nonce = (await headers()).get('x-nonce') ?? undefined
  // Bandeau démo : uniquement sur une instance de démo PROUVÉE (env + marqueur figé).
  const demo = await isDemoInstance()
  // Identité de l'app (nom configurable, repli sur les libellés i18n).
  const t = await getServerT()
  const branding = await getBranding({ nom: t.auth.appName, baseline: t.auth.appSubtitle })
  return (
    // lang="fr" par défaut — mis à jour dynamiquement côté client via LanguageSwitcher
    // suppressHydrationWarning : le script anti-FOUC pose la classe `dark` sur
    // <html> AVANT l'hydratation ; sans ça React signale un mismatch attendu
    // (le serveur ne connaît pas le thème de l'utilisateur).
    <html lang="fr" suppressHydrationWarning>
      <head>
        {/* Script anti-FOUC : applique le thème AVANT que React n'hydrate */}
        {/* eslint-disable-next-line @next/next/no-before-interactive-script-outside-document */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className={`${inter.className} flex flex-col min-h-screen`}>
        <Providers>
          {/* Lien d'évitement — RGAA 12.6 : permet aux utilisateurs clavier de sauter la
              navigation ; traduit, avec repli sur <main>/<h1> si une page n'a pas #main-content. */}
          <SkipLink />
          <BrandingProvider value={branding}>
            <div className="flex flex-col min-h-screen">
              {demo && <DemoBanner />}
              {children}
              <Footer />
              <CookieBanner />
              {/* Erreurs serveur des appels d'API : proposition de signalement GitHub (rien n'est envoyé par ACRA). */}
              <SignalementErreursApi />
            </div>
          </BrandingProvider>
        </Providers>
      </body>
    </html>
  )
}
