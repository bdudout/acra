'use client'

// ─── Accueil : un seul plan d'action ─────────────────────────────────────────
// Montre le but central d'ACRA : trois demandes (risque, conformité, incident) complètent une seule action.
// Exemple fictif en HTML (texte traduit, lisible par les lecteurs d'écran), sans état ni chargement.

import { ArrowDown, ArrowRight, Check, ListChecks, Siren, Target } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'

const ICONES = [Target, ListChecks, Siren]

export default function PlanUnique({ className, classeTitre }: { className: string; classeTitre: string }) {
  const { t } = useTranslation()
  const p = t.landing.plan
  return (
    <section id="plan-action" data-testid="landing-plan" aria-labelledby="plan-titre" className="bg-acra-surface">
      <div className={`${className} py-14 sm:py-20`}>
        <div className="max-w-3xl">
          <h2 id="plan-titre" className={classeTitre}>{p.title}</h2>
          <p className="mt-3 text-lg leading-relaxed text-acra-secondaire">{p.intro}</p>
        </div>
        <div className="mt-10 grid items-center gap-5 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.15fr)] lg:gap-8">
          <div>
            <h3 className="text-sm font-semibold text-acra-secondaire">{p.demandes}</h3>
            <ul className="mt-3 space-y-3">
              {p.sources.map((s, i) => {
                const Icone = ICONES[i]
                return (
                  <li key={s.type} className="landing-revele flex items-center gap-4 rounded-xl border border-acra-bordure bg-acra-fond p-4">
                    <Icone size={24} className="shrink-0 text-acra-primaire" aria-hidden="true" />
                    <p><span className="block text-sm font-semibold text-acra-primaire">{s.type}</span>{s.constat}</p>
                  </li>
                )
              })}
            </ul>
          </div>
          <div aria-hidden="true" className="flex justify-center text-acra-primaire">
            <ArrowRight size={36} className="max-lg:hidden" /><ArrowDown size={32} className="lg:hidden" />
          </div>
          <div className="rounded-xl border-2 border-acra-primaire bg-acra-surface p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
              <p className="text-acra-primaire">{p.action.label}</p>
              <p className="rounded-full bg-acra-doux px-3 py-1 text-acra-primaire">{p.action.statut}</p>
            </div>
            <h3 className="mt-3 text-xl font-bold text-balance sm:text-2xl">{p.action.titre}</h3>
            <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-sm">
              <div className="flex gap-2"><dt className="text-acra-secondaire">{p.action.responsable}</dt><dd className="font-semibold">{p.action.responsableValeur}</dd></div>
              <div className="flex gap-2"><dt className="text-acra-secondaire">{p.action.echeance}</dt><dd className="font-semibold">{p.action.echeanceValeur}</dd></div>
            </dl>
            <p className="mt-5 border-t border-acra-bordure pt-4 text-sm font-semibold text-acra-secondaire">{p.action.ajustements}</p>
            <ul className="mt-2 space-y-2">
              {p.sources.map(s => (
                <li key={s.type} className="flex items-start gap-2">
                  <Check size={18} className="mt-1 shrink-0 text-acra-primaire" aria-hidden="true" />
                  <span className="min-w-0 flex-1">{s.ajustement}</span>
                  <span className="text-sm text-acra-secondaire">{s.type}</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 text-sm text-acra-secondaire">{t.landing.demo.fictif}</p>
          </div>
        </div>
        <ul className="mt-10 grid gap-x-12 gap-y-6 sm:grid-cols-2">
          {p.benefices.map(b => (
            <li key={b.titre}>
              <h3 className="text-lg font-semibold">{b.titre}</h3>
              <p className="mt-1 leading-relaxed text-acra-secondaire">{b.texte}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
