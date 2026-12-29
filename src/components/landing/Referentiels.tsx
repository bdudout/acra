'use client'

// ─── Référentiels pris en charge ──────────────────────────────────────────────
// Huit familles, depuis lib/landing-modules : uniquement ce qui est livré, avec sa version. NIS 2 en tête.

import { useTranslation } from '@/lib/i18n/context'
import IllustrationAuDefilement from '@/components/landing/IllustrationAuDefilement'
import { LANDING_FAMILLES, LANDING_REFERENTIELS, type LandingReferentiel } from '@/lib/landing-modules'

export default function Referentiels({ classeTitre }: { classeTitre: string }) {
  const { t } = useTranslation()
  const r = t.landing.referentiels
  const nom = (code: LandingReferentiel) => (code in r.officiels ? r.officiels[code as keyof typeof r.officiels] : LANDING_REFERENTIELS[code as keyof typeof LANDING_REFERENTIELS])

  return (
    <section aria-labelledby="referentiels-titre" className="mt-14">
      <p className="mb-2 text-sm font-semibold text-acra-primaire">{r.surtitre}</p>
      <h2 id="referentiels-titre" className={classeTitre}>{r.title}</h2>
      <p className="mt-3 max-w-3xl text-lg text-acra-secondaire">{r.intro}</p>
      <ul className="mt-6 grid gap-3.5 lg:grid-cols-2">
        {LANDING_FAMILLES.map(f => {
          const nis2 = f.id === 'nis2'
          return (
            <li key={f.id} className={`flex gap-3 rounded-2xl border p-4 sm:gap-5 sm:p-5 ${nis2 ? 'border-acra-primaire/40 bg-linear-to-r from-acra-doux to-acra-fond max-sm:flex-col sm:items-center lg:col-span-2' : 'items-center border-acra-bordure bg-acra-surface'}`}>
              <IllustrationAuDefilement nom={f.illustration} className={`aspect-4/3 shrink-0 ${nis2 ? 'w-[120px] max-sm:mx-auto' : 'w-20'}`} />
              <div className="min-w-0 flex-1">
                <h3 className={`font-semibold ${nis2 ? 'text-xl sm:text-2xl' : ''}`}>{r.familles[f.id]}</h3>
                {nis2 && <p className="mt-1.5 text-acra-secondaire">{r.nis2}</p>}
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {f.referentiels.map(code => (
                    <li key={code} className={`rounded-lg border border-acra-bordure px-2 py-1 text-sm ${nis2 ? 'bg-acra-surface' : 'bg-acra-fond'}`}>{nom(code)}</li>
                  ))}
                </ul>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-acra-secondaire">{r.note}</p>
    </section>
  )
}
