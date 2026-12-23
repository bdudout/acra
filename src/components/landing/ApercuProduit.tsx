'use client'

// ─── Aperçu produit de la page d'accueil ──────────────────────────────────────
// Illustration composée en HTML / SVG (aucune image, aucune donnée réelle). Masquée aux
// lecteurs d'écran, qui reçoivent une description ; rien n'y est cliquable.

import { AlertTriangle, FileText, LayoutDashboard, Layers, ListChecks, Network, ShieldCheck, Siren, Target, type LucideIcon } from 'lucide-react'
import Image from 'next/image'
import { useTranslation } from '@/lib/i18n/context'
import type { LandingModuleId } from '@/lib/landing-modules'

const MENU: { id: LandingModuleId; Icon: LucideIcon }[] = [
  { id: 'analyses', Icon: Target },
  { id: 'registre', Icon: Layers },
  { id: 'tiers', Icon: Network },
  { id: 'incidents', Icon: Siren },
  { id: 'conformite', Icon: ShieldCheck },
  { id: 'derogations', Icon: FileText },
  { id: 'plans', Icon: ListChecks },
]

const FONDS = ['bg-acra-faible', 'bg-acra-modere', 'bg-acra-eleve', 'bg-acra-critique']
/** Matrice 4 × 4, de la gravité la plus forte à la plus faible : [niveau, nombre de risques fictifs]. */
const MATRICE: [number, number?][][] = [
  [[1], [2, 2], [3, 1], [3]],
  [[1, 3], [2], [2, 4], [3, 1]],
  [[0], [1, 6], [1], [2, 2]],
  [[0, 5], [0], [0, 3], [1]],
]
const REFERENTIELS = [{ nom: 'ISO/IEC 27001:2022', pct: 78 }, { nom: 'NIST CSF 2.0', pct: 64 }, { nom: 'CIS Controls v8', pct: 52 }]
const NOEUDS = [{ x: 44, y: 24 }, { x: 196, y: 24 }, { x: 44, y: 92 }, { x: 196, y: 92 }]

const CARTE = 'min-w-0 rounded-lg border border-acra-bordure bg-acra-surface p-3'

export default function ApercuProduit() {
  const { t } = useTranslation()
  const a = t.landing.apercu
  const items = t.landing.modules.items
  const statuts = [
    { Icon: Siren, fond: 'bg-acra-modere' },
    { Icon: FileText, fond: 'bg-acra-doux' },
    { Icon: Siren, fond: 'bg-acra-faible' },
  ]
  const kpis = [
    { Icon: AlertTriangle, nom: a.kpiRisques, valeur: '8', note: a.kpiRisquesNote },
    { Icon: Network, nom: a.kpiTiers, valeur: '4', note: a.kpiTiersNote },
    { Icon: ShieldCheck, nom: a.kpiConformite, valeur: '78 %', note: a.kpiConformiteNote },
  ]

  return (
    <figure className="min-w-0">
      <p className="sr-only">{a.description}</p>
      <div aria-hidden="true" className="overflow-hidden rounded-xl border border-acra-bordure bg-acra-surface text-[11px] leading-tight text-acra-encre shadow-xl shadow-acra-encre/10 sm:grid sm:grid-cols-[10.75rem_minmax(0,1fr)] lg:block xl:grid">
        <div className="hidden bg-acra-encre p-2.5 text-white sm:block lg:hidden xl:block">
          <div className="mb-3 flex items-center gap-2 px-1.5 pt-1 text-base font-bold">
            <Image src="/logo-mark.png" alt="" width={334} height={384} className="h-6 w-auto" /> ACRA
          </div>
          <div className="mb-1 flex items-center gap-2 rounded-md bg-acra-primaire px-2 py-2 font-semibold"><LayoutDashboard size={14} className="shrink-0" />{a.titre}</div>
          {MENU.map(({ id, Icon }) => (
            <div key={id} className="flex items-center gap-2 px-2 py-2"><Icon size={14} className="shrink-0" /><span>{items[id].nom}</span></div>
          ))}
        </div>

        <div className="min-w-0 space-y-2 bg-acra-fond p-3">
          <div className="pb-1">
            <div className="text-base font-bold">{a.titre}</div>
            <div className="text-acra-secondaire">{a.sousTitre}</div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {kpis.map(({ Icon, nom, valeur, note }) => (
              <div key={nom} className={CARTE}>
                <div className="flex items-start gap-1.5"><Icon size={14} className="hidden shrink-0 text-acra-primaire sm:block" /><span className="min-w-0 hyphens-auto break-words">{nom}</span></div>
                <div className="mt-1 text-xl font-bold">{valeur}</div>
                <div className="hidden text-acra-secondaire sm:block">{note}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className={CARTE}>
              <div className="mb-2 font-bold">{a.matrice}</div>
              <div className="flex gap-1.5">
                <div className="rotate-180 text-center text-[10px] text-acra-secondaire [writing-mode:vertical-rl]">{a.gravite}</div>
                <div className="min-w-0 flex-1">
                  <div className="grid grid-cols-4 gap-0.5">
                    {MATRICE.flat().map(([niveau, n], i) => (
                      <div key={i} className={`grid h-5 place-items-center rounded-xs font-semibold ${FONDS[niveau]}`}>{n}</div>
                    ))}
                  </div>
                  <div className="mt-1 text-center text-[10px] text-acra-secondaire">{a.vraisemblance}</div>
                </div>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1 text-[10px]">
                {a.niveaux.map((n, i) => <span key={n} className="flex items-center gap-1"><span className={`size-2 rounded-xs ${FONDS[i]}`} />{n}</span>)}
              </div>
            </div>

            <div className={`${CARTE} hidden sm:block`}>
              <div className="mb-1 font-bold">{a.tiers}</div>
              <svg viewBox="0 0 240 124" className="h-auto w-full">
                {NOEUDS.map((n, i) => <line key={i} x1="120" y1="58" x2={n.x} y2={n.y} className="stroke-acra-bordure" strokeWidth="2" />)}
                <circle cx="120" cy="58" r="22" className="fill-acra-primaire" />
                <text x="120" y="62" textAnchor="middle" fontSize="11" fontWeight="700" className="fill-white">{a.centre}</text>
                {NOEUDS.map((n, i) => (
                  <g key={i}>
                    <circle cx={n.x} cy={n.y} r="11" className="fill-acra-surface stroke-acra-cyan" strokeWidth="2.5" />
                    <circle cx={n.x} cy={n.y} r="4" className="fill-acra-cyan" />
                    <text x={n.x} y={n.y + 25} textAnchor="middle" fontSize="11" className="fill-acra-encre">{a.tiersNoms[i]}</text>
                  </g>
                ))}
              </svg>
            </div>

            <div className={`${CARTE} hidden sm:block`}>
              <div className="mb-2 font-bold">{a.conformite}</div>
              {REFERENTIELS.map(r => (
                <div key={r.nom} className="mb-2 last:mb-0">
                  <div className="mb-1 flex justify-between gap-2"><span>{r.nom}</span><span className="shrink-0 font-semibold">{r.pct} %</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-acra-bordure"><div className="h-full rounded-full bg-acra-primaire" style={{ width: `${r.pct}%` }} /></div>
                </div>
              ))}
            </div>

            <div className={CARTE}>
              <div className="mb-1 font-bold">{a.suivi}</div>
              {a.lignes.map((l, i) => {
                const { Icon, fond } = statuts[i]
                return (
                  <div key={l.texte} className="flex items-center gap-1.5 border-t border-acra-bordure py-1.5 first-of-type:border-t-0">
                    <Icon size={13} className="shrink-0 text-acra-primaire" />
                    <span className="min-w-0 flex-1">{l.texte}</span>
                    <span className={`shrink-0 rounded-sm px-1.5 py-0.5 text-[10px] font-semibold ${fond}`}>{l.statut}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-2 text-right text-xs text-acra-secondaire">{a.legende}</figcaption>
    </figure>
  )
}
