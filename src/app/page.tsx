'use client'

// ─── Page d'accueil publique ──────────────────────────────────────────────────
// Vitrine : hero + démonstration des 18 modules, avertissements de démonstration, plan d'action unique, catalogue des modules réels, méthodes, référentiels,
// usages, installation, FAQ. Toujours claire (tokens --color-acra-* et règles .landing de globals.css).
// Un utilisateur connecté est renvoyé vers son tableau de bord.

import { ArrowDown, ArrowRight, Check, FlaskConical, GitFork, LogIn, Plus, Server, UserPlus } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { METHOD_META } from '@/lib/methodes'
import { LANDING_METHODES, LANDING_METHODES_ILLUSTRATIONS, type LandingModuleId } from '@/lib/landing-modules'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import CatalogueModules from '@/components/landing/CatalogueModules'
import DemoModules, { RaccourcisDemo } from '@/components/landing/DemoModules'
import PlanUnique from '@/components/landing/PlanUnique'
import Referentiels from '@/components/landing/Referentiels'
import IllustrationAuDefilement from '@/components/landing/IllustrationAuDefilement'
import { useDemoModules } from '@/components/landing/useDemoModules'

const GITHUB_URL = 'https://github.com/bdudout/acra'
const GUIDE_EBIOS_URL = 'https://cyber.gouv.fr/securisation/analyse-des-risques/methode-ebios-rm/'

const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'ACRA — Augmented Cyber (& Business) Risk Analysis',
  applicationCategory: 'SecurityApplication',
  operatingSystem: 'Web',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
  description:
    'Plateforme GRC cyber open source (licence MIT). Risques, conformité, incidents, tiers : chaque constat rejoint un seul plan d’action. EBIOS RM, ISO/IEC 27005:2022.',
  url: 'https://acra-ebios.app',
  author: { '@type': 'Organization', name: 'ACRA Contributors' },
  keywords: 'GRC, EBIOS RM, ANSSI, analyse de risques, cybersécurité, ISO 27005, open source',
}

const LARGEUR = 'mx-auto w-full max-w-[1244px] px-4 sm:px-8'
const BTN = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-6 py-3 text-base font-semibold motion-safe:transition-colors'
const BTN_PRIMAIRE = `${BTN} bg-acra-primaire text-white hover:bg-acra-primaire-fonce`
const BTN_SECONDAIRE = `${BTN} border border-acra-primaire bg-acra-surface text-acra-primaire hover:bg-acra-doux`
const TITRE = 'text-3xl font-bold tracking-tight text-balance text-acra-encre sm:text-4xl'

export default function HomePage() {
  const { status } = useSession()
  const router = useRouter()
  const { t, locale } = useTranslation()
  const l = t.landing

  // Mode démo : affiche un encart expliquant les règles (données jetables, etc.).
  const [isDemo, setIsDemo] = useState(false)
  useEffect(() => {
    fetch('/api/demo/status').then(r => r.ok ? r.json() : null).then(s => setIsDemo(!!s?.demo)).catch(() => {})
  }, [])

  useEffect(() => {
    if (status === 'authenticated') router.push('/dashboard')
  }, [status, router])

  const demo = useDemoModules()
  const ouvrirExemple = (id: LandingModuleId) => {
    demo.choisir(id)
    document.getElementById('demo')?.scrollIntoView({ block: 'center' })
    document.getElementById('demo-choix')?.focus({ preventScroll: true })
  }

  // Rendue aussi pendant la lecture de la session : la page existe ainsi sans JavaScript et pour les moteurs.
  if (status === 'authenticated') return null

  const sections = [
    { href: '#plan-action', nom: l.nav.plan },
    { href: '#modules', nom: l.nav.modules },
    { href: '#methodes', nom: l.nav.methodes },
    { href: '#installation', nom: l.nav.openSource },
  ]

  return (
    <div data-testid="landing-shell" className="landing bg-acra-fond text-acra-encre">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />

      <header data-testid="landing-header" className="border-b border-acra-bordure bg-acra-surface">
        <div className={`${LARGEUR} flex items-center justify-between gap-2 py-3`}>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Image src="/logo-head.png" alt="" width={365} height={384} priority className="h-9 w-auto sm:h-10" />
            <span className="text-xl font-bold tracking-tight sm:text-2xl">ACRA</span>
          </div>
          <nav aria-label={l.nav.label} className="ml-auto hidden lg:block">
            <ul className="flex gap-1">
              {sections.map(s => (
                <li key={s.href}><a href={s.href} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-acra-encre hover:bg-acra-doux">{s.nom}</a></li>
              ))}
            </ul>
          </nav>
          <div data-testid="landing-actions" className="flex shrink-0 items-center gap-1 sm:gap-2">
            <div className="landing-langue"><LanguageSwitcher /></div>
            <Link href="/auth/signin" aria-label={l.connect} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sm font-semibold text-acra-encre hover:bg-acra-doux sm:px-3">
              <LogIn size={20} className="sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">{l.connect}</span>
            </Link>
            <Link href="/auth/register" aria-label={t.auth.register.submit} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-acra-primaire text-sm font-semibold text-white hover:bg-acra-primaire-fonce sm:px-4">
              <UserPlus size={20} className="sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">{t.auth.register.submit}</span>
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content">
        <div className="landing-hero">
          <div aria-hidden="true" className="landing-fond" style={{ animationPlayState: demo.lecture ? 'running' : 'paused' }} />
          <div className={`${LARGEUR} relative pt-10 pb-6 sm:pt-14 lg:pt-16`}>
            <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-10">
              <div>
                <p className="mb-4 text-xs font-bold tracking-[0.12em] text-acra-primaire uppercase">{l.surtitre}</p>
                <h1 className="text-[clamp(2.2rem,3.4vw,3.1rem)] leading-[1.08] font-extrabold tracking-[-0.045em]">
                  {l.heroLine1}{' '}<span className="block text-acra-primaire">{l.heroLine2}</span>
                </h1>
                <p className="mt-6 max-w-[45ch] text-lg leading-relaxed text-acra-secondaire sm:text-[1.19rem]">{l.description}</p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <a href="#modules" className={BTN_PRIMAIRE}>{l.explore}<ArrowDown size={18} aria-hidden="true" /></a>
                  <a href="#methodes" className={BTN_SECONDAIRE}>{l.voirAteliers}</a>
                </div>
                <ul aria-label={l.qualites.label} className="mt-7 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-acra-secondaire">
                  {l.qualites.items.map(q => <li key={q}>{q}</li>)}
                </ul>
              </div>
              <DemoModules demo={demo} />
            </div>
            <RaccourcisDemo demo={demo} />
          </div>
        </div>

        {/* Avertissements de démonstration : après le bouton principal, qu'ils ne doivent pas repousser hors de l'écran. */}
        {isDemo && (
          <div className={`${LARGEUR} pt-10`}>
            <section data-testid="demo-notice" aria-labelledby="demo-titre" className="rounded-xl border border-amber-300 bg-[#fff8e6] p-5 text-acra-encre">
              <h2 id="demo-titre" className="flex items-center gap-2 font-bold"><FlaskConical size={20} className="shrink-0" aria-hidden="true" />{t.demo.homeTitle}</h2>
              <ul className="mt-3 grid gap-x-8 gap-y-2 text-sm leading-relaxed md:grid-cols-2">
                {[t.demo.homeRule1, t.demo.homeRule2, t.demo.homeRule3, t.demo.homeRule4].map(r => (
                  <li key={r} className="flex gap-2"><Check size={16} className="mt-1 shrink-0" aria-hidden="true" />{r}</li>
                ))}
              </ul>
            </section>
          </div>
        )}

        <PlanUnique className={LARGEUR} classeTitre={TITRE} />

        <section id="modules" aria-labelledby="modules-titre" className={`${LARGEUR} py-14 sm:py-20`}>
          <div className="mb-10 max-w-3xl">
            <h2 id="modules-titre" className={TITRE}>{l.modules.title}</h2>
            <p className="mt-3 text-lg text-acra-secondaire">{l.modules.intro}</p>
          </div>
          <CatalogueModules onExemple={ouvrirExemple} />
        </section>

        <section id="methodes" data-testid="landing-methodes" aria-labelledby="methodes-titre" className="bg-acra-surface">
          <div className="landing-inverse bg-acra-encre text-white">
            <div className={`${LARGEUR} py-14 sm:py-20`}>
              <p data-testid="method-badge" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-200">
                {locale === 'fr' && (
                  <svg data-testid="fr-method-flag" width="16" height="11" viewBox="0 0 3 2" aria-hidden="true" className="shrink-0 rounded-[1px]">
                    <rect width="1" height="2" x="0" fill="#0055A4" />
                    <rect width="1" height="2" x="1" fill="#FFFFFF" />
                    <rect width="1" height="2" x="2" fill="#EF4135" />
                  </svg>
                )}
                {l.badge}
              </p>
              <h2 id="methodes-titre" className="text-3xl font-bold tracking-tight text-balance text-white sm:text-4xl">{l.methodes.title}</h2>
              <p className="mt-3 max-w-3xl text-lg text-slate-200">{l.methodes.intro}</p>
              <ol data-testid="landing-workshops" className="mt-10 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
                {t.ateliersMeta.map((a, i) => (
                  <li key={a.titre} className="border-t-2 border-indigo-300 pt-4">
                    <IllustrationAuDefilement nom={`A${i + 1}-sombre`} largeur={96} hauteur={72} delai={i * 360} className="mb-3" />
                    <span className="text-sm font-semibold text-indigo-200">{l.methodes.atelier.replace('{n}', String(i + 1))}</span>
                    <h3 className="mt-1 text-lg font-semibold text-white">{a.titre}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-200">{a.sousTitre}</p>
                    <div className="mt-4 rounded-lg bg-white/10 p-3 text-sm leading-relaxed text-white">
                      <span className="block font-semibold text-indigo-200">{l.methodes.exemple}</span>
                      <p>{l.methodes.exemples[i]}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <div className={`${LARGEUR} py-14`}>
            <p className="mb-2 text-sm font-semibold text-acra-primaire">{l.methodes.autresSurtitre}</p>
            <h2 className={TITRE}>{l.methodes.autresTitle}</h2>
            <p className="mt-3 max-w-3xl text-lg text-acra-secondaire">{l.methodes.autresIntro}</p>
            <ul className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {LANDING_METHODES.map(m => (
                <li key={m} className="rounded-2xl border border-acra-bordure bg-acra-surface p-4 max-sm:flex max-sm:items-center max-sm:gap-3 sm:p-5">
                  <IllustrationAuDefilement nom={LANDING_METHODES_ILLUSTRATIONS[m]} className="aspect-4/3 w-24 shrink-0 sm:mx-auto sm:mb-4 sm:w-[120px]" />
                  <div className="min-w-0">
                    <h3 className="font-semibold">{m === 'PROJET_360' ? l.modules.items.projets.nom : METHOD_META[m].standard}</h3>
                    <p className="mt-1.5 text-[15px] leading-normal text-acra-secondaire">{l.methodes.autres[m]}</p>
                  </div>
                </li>
              ))}
            </ul>
            <Referentiels classeTitre={TITRE} />
          </div>
        </section>

        <section aria-labelledby="usages-titre" className={`${LARGEUR} py-14 sm:py-20`}>
          <h2 id="usages-titre" className={TITRE}>{l.usages.title}</h2>
          <p className="mt-3 text-lg text-acra-secondaire">{l.usages.subtitle}</p>
          <ul className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {l.usages.items.map((u, i) => (
              <li key={u.titre} className="flex items-start gap-5 max-sm:flex-col max-sm:gap-3">
                <IllustrationAuDefilement nom={`U${i + 1}`} largeur={128} hauteur={96} />
                <div>
                <h3 className="text-lg font-semibold">{u.titre}</h3>
                <p className="mt-1 leading-relaxed text-acra-secondaire">{u.texte}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section id="installation" aria-labelledby="installation-titre" className="border-y border-acra-bordure bg-acra-bande">
          <div className={`${LARGEUR} grid gap-8 py-14 sm:py-16 lg:grid-cols-2 lg:gap-16`}>
            <div>
              <h2 id="installation-titre" className={TITRE}>{l.deploiement.title}</h2>
              <p className="mt-4 text-lg leading-relaxed text-acra-secondaire">{l.deploiement.desc}</p>
              <IllustrationAuDefilement nom="D1" largeur={420} hauteur={280} className="mt-6 max-lg:hidden" />
            </div>
            <div className="lg:pt-2">
              <ul className="space-y-3">
                {l.deploiement.points.map(p => (
                  <li key={p} className="flex gap-2"><Check size={20} className="mt-0.5 shrink-0 text-acra-primaire" aria-hidden="true" />{p}</li>
                ))}
              </ul>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Link href="/deployer" className={BTN_PRIMAIRE}><Server size={18} aria-hidden="true" />{l.deploiement.cta}</Link>
                <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={BTN_SECONDAIRE}><GitFork size={18} aria-hidden="true" />{l.deploiement.code}</a>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="faq-titre" className={`${LARGEUR} grid gap-8 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]`}>
          <h2 id="faq-titre" className={TITRE}>{l.faq.title}</h2>
          <div className="border-t border-acra-bordure">
            {l.faq.items.map(item => (
              <details key={item.q} className="group border-b border-acra-bordure">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold hover:text-acra-primaire [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <Plus size={20} className="shrink-0 text-acra-primaire group-open:rotate-45 motion-safe:transition-transform" aria-hidden="true" />
                </summary>
                <p className="max-w-3xl pb-5 leading-relaxed text-acra-secondaire">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <div className={`${LARGEUR} pb-14 sm:pb-20`}>
          <div className="flex flex-col items-start justify-between gap-6 rounded-xl bg-acra-doux p-6 sm:p-10 lg:flex-row lg:items-center">
            <h2 className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">{l.ctaFinal}</h2>
            <div className="relative ml-auto shrink-0 max-lg:hidden">
              <IllustrationAuDefilement nom="D2" largeur={240} hauteur={133} />
              <Image src="/logo-mark.png" alt="" width={334} height={384} className="absolute top-12 left-2 h-[53px] w-auto" />
            </div>
            <Link href="/auth/register" className={`${BTN_PRIMAIRE} shrink-0`}>{l.startFree}<ArrowRight size={18} aria-hidden="true" /></Link>
          </div>
        </div>
      </main>

      {/* Mentions propres à la vitrine ; copyright et liens légaux suivent dans le pied de page global (Footer). */}
      <div className="border-t border-acra-bordure">
        <div className={`${LARGEUR} flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-5 text-sm text-acra-secondaire`}>
          <p>{l.footerMethod}</p>
          <p>{l.footerDisclaim}</p>
          <a href={GUIDE_EBIOS_URL} target="_blank" rel="noopener noreferrer" className="text-acra-primaire underline underline-offset-2">{l.footerGuideLink}</a>
        </div>
      </div>
    </div>
  )
}
