'use client'

// ─── Page publique « Installer ACRA chez vous » ───────────────────────────────
// Trois parcours (essai, organisation, haute disponibilité), commandes à copier, prérequis, schéma, liste de
// contrôle. Chaque commande et chaque fichier cité existent dans le dépôt (DeployerPage.test.tsx).

import { ArrowDown, ArrowUpRight, Check, Copy } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import Illustration from '@/components/ui/Illustration'
import IllustrationAuDefilement from '@/components/landing/IllustrationAuDefilement'

const GITHUB_URL = 'https://github.com/bdudout/acra'
const GUIDE_HA_URL = `${GITHUB_URL}/blob/main/docs/deploiement-haute-disponibilite.md`
const DEMO_URL = 'https://acra-cyber.com/'
const LOCAL_URL = 'http://localhost:3000'

const PARCOURS = [{ id: 'poste', dessin: 'P1' }, { id: 'organisation', dessin: 'P2' }, { id: 'ha', dessin: 'P3' }] as const
type Parcours = (typeof PARCOURS)[number]['id']

const CMD_CLONE = `git clone ${GITHUB_URL}.git && cd acra`
const CMD_ADMIN = 'docker compose exec app node scripts/create-admin.mjs admin@example.com SUPER_ADMIN'

/** Position des légendes du schéma, en pourcentage du dessin. */
const LEGENDES = [
  { cle: 'utilisateurs', s1: [10.4, 64.8], s2: 13.8 },
  { cle: 'entree', s1: [30.6, 64.8], s2: 33.9 },
  { cle: 'acra', s1: [50, 64.8], s2: 53.7 },
  { cle: 'base', s1: [69.4, 64.8], s2: 73.4 },
  { cle: 'sauvegardes', s1: [88.75, 64.8], s2: 93.2 },
] as const

const LARGEUR = 'mx-auto w-full max-w-[1140px] px-4 sm:px-6'
const TITRE = 'text-2xl font-bold tracking-tight text-balance text-slate-900 sm:text-3xl dark:text-white'
const DISCRET = 'text-slate-600 dark:text-gray-300'
const ACCENT = 'text-ebios-700 dark:text-ebios-300'
const LIEN = `inline-flex min-h-11 items-center gap-1 font-semibold ${ACCENT} hover:underline`
const BORD = 'border-slate-200 dark:border-gray-700'

function LienExterne({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className={LIEN}>{children}<ArrowUpRight size={16} className="shrink-0" aria-hidden="true" /></a>
}

/** Commande et son bouton Copier ; si le navigateur refuse, la commande est sélectionnée. */
function Commande({ texte, numero, annoncer }: { texte: string; numero: number; annoncer: (message: string) => void }) {
  const { t } = useTranslation()
  const c = t.deployPage.copie
  const code = useRef<HTMLElement>(null)
  const [etat, setEtat] = useState<'copier' | 'copie' | 'selectionne'>('copier')

  async function copier() {
    annoncer('')
    let ok = false
    try {
      await navigator.clipboard.writeText(texte)
      ok = true
    } catch {
      const selection = window.getSelection()
      if (code.current) selection?.selectAllChildren(code.current)
      try { ok = document.execCommand('copy') } catch { /* la commande reste sélectionnée */ }
    }
    setEtat(ok ? 'copie' : 'selectionne')
    annoncer(ok ? c.reussie : c.refusee)
    setTimeout(() => setEtat('copier'), 2000)
  }

  return (
    <div className="mt-3 flex flex-col gap-2 rounded-xl border border-slate-700 bg-slate-900 p-2 pl-4 text-slate-100 sm:flex-row sm:items-center sm:justify-between dark:bg-black">
      <code ref={code} className="min-w-0 py-2 font-mono text-sm leading-relaxed wrap-anywhere">{texte}</code>
      <button type="button" onClick={copier} aria-label={c.copierEtape.replace('{n}', String(numero))}
        className="inline-flex min-h-11 shrink-0 items-center gap-2 self-end rounded-lg border border-slate-500 bg-slate-700 px-4 text-sm font-semibold text-white hover:bg-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:self-auto">
        {etat === 'copie' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}{c[etat]}
      </button>
    </div>
  )
}

export default function DeployerPage() {
  const { t } = useTranslation()
  const p = t.deployPage
  const [parcours, setParcours] = useState<Parcours>('organisation')
  const [annonce, setAnnonce] = useState('')
  const guideUrl = encodeURI(`${GITHUB_URL}/blob/main/${p.guideAncre}`)

  const poste = parcours === 'poste'
  const etapes = poste
    ? [
        { texte: p.etapes.telecharger, commande: CMD_CLONE },
        { texte: p.etapes.reglagesPoste, commande: './scripts/setup.sh --auto' },
        { texte: p.etapes.demarrerPoste, commande: 'docker compose up -d' },
        { texte: p.etapes.comptePoste, commande: CMD_ADMIN },
      ]
    : [
        { texte: p.etapes.telecharger, commande: CMD_CLONE },
        { texte: p.etapes.reglagesOrganisation, commande: './scripts/setup.sh' },
        { texte: p.etapes.demarrerOrganisation, commande: 'docker compose -f docker-compose.yml -f docker-compose.production.yml up -d --build' },
        { texte: p.etapes.compteOrganisation, commande: CMD_ADMIN },
      ]
  const besoins = [[p.usageTest, p.specsTest], [p.usageProd, p.specsProd], [p.os, p.specsOs]]
  const legende = (cle: (typeof LEGENDES)[number]['cle']) => (cle === 'acra' ? 'ACRA' : p.schema[cle])

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 dark:bg-gray-950 dark:text-gray-200">
      <header className={`border-b bg-white dark:bg-gray-900 ${BORD}`}>
        <div className={`${LARGEUR} flex items-center justify-between gap-4 py-3`}>
          <Link href="/" className="flex min-h-11 items-center gap-2">
            <Image src="/logo-mark.png" alt="" width={334} height={384} className="h-9 w-auto" />
            <span className="text-xl font-bold text-slate-900 dark:text-white">ACRA</span>
          </Link>
          <div className="flex items-center gap-4">
            {/* Sur téléphone, le logo mène déjà à l'accueil. */}
            <Link href="/" className={`${LIEN} text-sm max-sm:hidden`}>{p.back}</Link>
            <div className="[&_button]:min-h-11"><LanguageSwitcher /></div>
          </div>
        </div>
      </header>

      <main id="main-content">
        <div className={`border-b bg-linear-to-r from-white to-indigo-50 dark:from-gray-900 dark:to-ebios-950 ${BORD}`}>
          <div className={`${LARGEUR} grid items-center gap-8 py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,47%)]`}>
            <div>
              <p className={`mb-3 text-xs font-bold tracking-[0.13em] uppercase ${ACCENT}`}>{p.surtitre}</p>
              <h1 className="text-4xl font-extrabold tracking-tight text-balance text-slate-900 sm:text-5xl dark:text-white">{p.title}</h1>
              <p className={`mt-5 max-w-[42ch] text-lg leading-relaxed ${DISCRET}`}>{p.subtitle}</p>
              <div className="mt-6 flex flex-col gap-x-5 gap-y-2 sm:flex-row sm:flex-wrap sm:items-center">
                <a href="#choix" className="btn-primary inline-flex min-h-12 items-center justify-center gap-2 px-5">{p.choisirCta}<ArrowDown size={18} aria-hidden="true" /></a>
                <span className="self-center"><LienExterne href={GITHUB_URL}>{p.githubCta}</LienExterne></span>
              </div>
            </div>
            <Illustration id="I1" className="aspect-5/3 w-full max-w-[520px] justify-self-center md:justify-self-end" />
          </div>
        </div>

        <div className={`${LARGEUR} space-y-14 py-10 sm:space-y-16 sm:py-12`}>
          <section id="choix" aria-labelledby="choix-titre" className="scroll-mt-4">
            <h2 id="choix-titre" className={TITRE}>{p.choixTitle}</h2>
            <div role="radiogroup" aria-labelledby="choix-titre" className="mt-5 grid gap-4 md:grid-cols-3">
              {PARCOURS.map(({ id, dessin }) => (
                <label key={id} className={`grid cursor-pointer grid-cols-[90px_minmax(0,1fr)] content-start items-center gap-x-4 gap-y-1 rounded-2xl border p-4 hover:border-ebios-600 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ebios-600 md:grid-cols-1 md:p-5 ${parcours === id ? 'border-ebios-600 bg-ebios-50 ring-1 ring-ebios-600' : `bg-white dark:bg-gray-900 ${BORD}`}`}>
                  <span className={`col-start-2 row-start-1 flex items-center justify-between gap-2 text-sm font-semibold md:col-start-1 ${ACCENT}`}>
                    {p.parcours[id].etiquette}
                    <input type="radio" name="parcours" value={id} checked={parcours === id} aria-labelledby={`parcours-${id}`} aria-describedby={`parcours-${id}-detail`} className="size-5 shrink-0 accent-ebios-700 outline-none dark:accent-ebios-300"
                      onChange={() => { setParcours(id); setAnnonce(p.choisi.replace('{nom}', p.parcours[id].nom)) }} />
                  </span>
                  <IllustrationAuDefilement nom={dessin} deuxThemes className="col-start-1 row-span-3 row-start-1 aspect-4/3 w-[90px] md:row-span-1 md:row-start-2 md:mx-auto md:w-40" />
                  <span id={`parcours-${id}`} className="col-start-2 row-start-2 text-lg leading-snug font-bold text-slate-900 md:col-start-1 md:row-start-3 dark:text-white">{p.parcours[id].nom}</span>
                  <span id={`parcours-${id}-detail`} className={`col-start-2 row-start-3 text-[15px] md:col-start-1 md:row-start-4 ${DISCRET}`}>{p.parcours[id].detail}</span>
                </label>
              ))}
            </div>
            <p role="status" className="sr-only">{annonce}</p>

            <div className={`mt-6 rounded-2xl border bg-white p-4 sm:p-8 dark:bg-gray-900 ${BORD}`}>
              <p className={`mb-2 text-xs font-bold tracking-[0.13em] uppercase ${ACCENT}`}>{p.installation}</p>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">{p.parcours[parcours].nom}</h3>
              {parcours === 'ha' ? (
                <>
                  <p className="mt-4">{p.haTexte}</p>
                  <LienExterne href={GUIDE_HA_URL}>{p.haCta}</LienExterne>
                </>
              ) : (
                <>
                  {poste && <p className={`mt-3 ${DISCRET}`}>{p.windows}</p>}
                  <ol className="mt-6 space-y-6">
                    {etapes.map((e, i) => (
                      <li key={`${parcours}-${i}`} className="grid grid-cols-[32px_minmax(0,1fr)] gap-x-3 sm:gap-x-4">
                        <span aria-hidden="true" className={`flex size-8 items-center justify-center rounded-full bg-ebios-50 font-bold ${ACCENT}`}>{i + 1}</span>
                        <div className="pt-1">
                          <p className="wrap-anywhere">{e.texte}</p>
                          <Commande texte={e.commande} numero={i + 1} annoncer={setAnnonce} />
                          {i === etapes.length - 1 && <p className={`mt-2 ${DISCRET}`}>{p.motDePasse}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-6 border-l-3 border-ebios-600 bg-ebios-50 px-4 py-3">
                    {poste ? <>{p.ouvrir} <a href={LOCAL_URL} className={`${LIEN} underline`}>{LOCAL_URL}</a></> : p.verifier}
                  </p>
                </>
              )}
            </div>
          </section>

          <section aria-labelledby="besoin-titre">
            <h2 id="besoin-titre" className={TITRE}>{p.besoinTitle}</h2>
            <dl className="mt-4">
              {besoins.map(([nom, detail]) => (
                <div key={nom} className={`grid gap-x-6 gap-y-1 border-b py-4 sm:grid-cols-[30%_minmax(0,1fr)] ${BORD}`}>
                  <dt className="font-semibold text-slate-900 dark:text-white">{nom}</dt>
                  <dd className={DISCRET}>{detail}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="schema-titre">
            <h2 id="schema-titre" className={TITRE}>{p.schemaTitle}</h2>
            <ol aria-label={p.schemaTitle} className="sr-only">
              {LEGENDES.map(({ cle }, i) => <li key={cle}>{legende(cle)}{i > 0 && ` (${p.schema.serveur})`}</li>)}
            </ol>
            <div aria-hidden="true" className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">
              <div className="relative mx-auto w-full max-w-[848px] max-md:hidden">
                <IllustrationAuDefilement nom="S1" deuxThemes className="aspect-16/7 w-full" />
                {LEGENDES.map(({ cle, s1 }) => <span key={cle} className="absolute w-[19%] -translate-x-1/2 -translate-y-1/2 text-center leading-tight" style={{ left: `${s1[0]}%`, top: `${s1[1]}%` }}>{legende(cle)}</span>)}
                <span className={`absolute top-[22.6%] left-[59.9%] -translate-x-1/2 -translate-y-1/2 ${ACCENT}`}>{p.schema.serveur}</span>
              </div>
              <div className="relative mx-auto w-full max-w-[342px] md:hidden">
                <IllustrationAuDefilement nom="S2" deuxThemes className="aspect-21/38 w-full" />
                {LEGENDES.map(({ cle, s2 }) => <span key={cle} className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap" style={{ top: `${s2}%` }}>{legende(cle)}</span>)}
                <span className={`absolute top-[21.3%] left-1/4 w-[27%] -translate-x-1/2 -translate-y-1/2 text-center text-xs leading-tight ${ACCENT}`}>{p.schema.serveur}</span>
              </div>
            </div>
            <details className="mt-4">
              <summary className="min-h-11 cursor-pointer py-2.5 font-semibold">{p.detailsTitle}</summary>
              <p className={`mt-1 ${DISCRET}`}>{p.detailsTexte}</p>
              <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {Object.values(p.arch).map(({ k, v }) => (
                  <div key={k}>
                    <dt className="text-sm font-semibold text-slate-900 dark:text-white">{k}</dt>
                    <dd className={`text-sm ${DISCRET}`}>{v}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </section>

          <section aria-labelledby="avant-titre">
            <h2 id="avant-titre" className={TITRE}>{p.avantTitle}</h2>
            <ul className="mt-4">
              {p.avant.map(x => (
                <li key={x} className={`border-b ${BORD}`}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-4 py-2.5"><input type="checkbox" className="size-5 shrink-0 accent-ebios-700 dark:accent-ebios-300" />{x}</label>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="aide-titre">
            <h2 id="aide-titre" className={TITRE}>{p.aideTitle}</h2>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
              <LienExterne href={guideUrl}>{p.guideCta}</LienExterne>
              <LienExterne href={GITHUB_URL}>{p.codeCta}</LienExterne>
              <LienExterne href={DEMO_URL}>{p.demoCta}</LienExterne>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
