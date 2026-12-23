'use client'

// ─── Catalogue public des modules ─────────────────────────────────────────────
// Cartes par usage, depuis lib/landing-modules. Sans lien : les écrans exigent une connexion.

import {
  BadgeCheck, BookMarked, BrainCircuit, Briefcase, ClipboardList, FileText, FileWarning, Gauge, Landmark, Layers,
  ListChecks, Lock, Network, Scale, ShieldCheck, Siren, Target, TrendingUp, type LucideIcon,
} from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { LANDING_GROUPES, LANDING_MODULES, type LandingModuleId } from '@/lib/landing-modules'

const ICONES: Record<LandingModuleId, LucideIcon> = {
  analyses: Target, tiers: Network, projets: Briefcase, registre: Layers, maturite: Gauge, appetence: Scale,
  plans: ListChecks, strategie: ClipboardList, incidents: Siren, derogations: FileWarning, kri: TrendingUp, rapports: FileText,
  conformite: ShieldCheck, referentiels: BookMarked, rgpd: Lock, homologations: BadgeCheck, dora: Landmark, registreIa: BrainCircuit,
}

export default function CatalogueModules() {
  const { t } = useTranslation()
  const m = t.landing.modules
  return (
    <div>
      <div className="space-y-10">
        {LANDING_GROUPES.map(g => (
          <section key={g} aria-labelledby={`modules-${g}`}>
            <h3 id={`modules-${g}`} className="mb-4 text-lg font-bold text-acra-encre">{m.groupes[g]}</h3>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {LANDING_MODULES.filter(x => x.groupe === g).map(({ id, aActiver }) => {
                const Icon = ICONES[id]
                return (
                  <li key={id} className="flex gap-4 rounded-xl border border-acra-bordure bg-acra-surface p-4">
                    <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-acra-doux text-acra-primaire"><Icon size={22} aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h4 className="font-semibold text-acra-encre">{m.items[id].nom}</h4>
                        {aActiver && <span className="rounded-full border border-acra-bordure px-2 py-0.5 text-xs font-medium text-acra-secondaire">{m.aActiver}</span>}
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-acra-secondaire">{m.items[id].desc}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-6 text-sm text-acra-secondaire">{m.aActiverNote}</p>
    </div>
  )
}
