'use client'

// ─── Catalogue public des modules ─────────────────────────────────────────────
// Trois groupes de six, depuis lib/landing-modules. Une carte ouvre son exemple dans la démonstration ;
// aucune ne mène à un écran de l'application, qui exige une connexion.

import { ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { LANDING_GROUPES, LANDING_MODULES, type LandingGroupe, type LandingModuleId } from '@/lib/landing-modules'
import IllustrationAuDefilement from '@/components/landing/IllustrationAuDefilement'
import { LANDING_ILLUSTRATIONS } from './icones'

export default function CatalogueModules({ onExemple }: { onExemple: (id: LandingModuleId) => void }) {
  const { t } = useTranslation()
  const m = t.landing.modules
  const [filtre, setFiltre] = useState<LandingGroupe | null>(null)
  const filtres = [{ id: null, nom: m.tout }, ...LANDING_GROUPES.map(g => ({ id: g, nom: m.groupes[g] }))]

  return (
    <div>
      <div role="group" aria-label={m.filtrer} className="mb-8 flex flex-wrap gap-2">
        {filtres.map(f => (
          <button
            key={f.nom}
            type="button"
            aria-pressed={filtre === f.id}
            onClick={() => setFiltre(f.id)}
            className={`min-h-11 rounded-lg border px-4 text-sm font-semibold hover:border-acra-primaire hover:text-acra-primaire ${filtre === f.id ? 'border-acra-primaire bg-acra-doux text-acra-primaire' : 'border-acra-bordure bg-acra-surface text-acra-encre'}`}
          >
            {f.nom}
          </button>
        ))}
      </div>
      <div className="space-y-10">
        {LANDING_GROUPES.filter(g => !filtre || g === filtre).map(g => (
          <section key={g} aria-labelledby={`modules-${g}`}>
            <h3 id={`modules-${g}`} className="mb-4 text-lg font-bold text-acra-encre">{m.groupes[g]}</h3>
            <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {LANDING_MODULES.filter(x => x.groupe === g).map(({ id, aActiver }) => (
                <li key={id} className="landing-revele relative flex items-center gap-3 rounded-2xl border border-acra-bordure bg-acra-surface p-3 hover:border-acra-primaire motion-safe:transition-colors sm:gap-3.5 sm:p-3.5">
                  <IllustrationAuDefilement nom={LANDING_ILLUSTRATIONS[id]} className="aspect-4/3 w-24 shrink-0 xl:w-[120px]" />
                  <div className="min-w-0 flex-1">
                    {aActiver && <span className="mb-1 inline-block rounded-lg border border-acra-bordure px-1.5 py-px text-xs font-medium text-acra-secondaire">{m.aActiver}</span>}
                    <h4 className="leading-snug font-semibold text-acra-encre">{m.items[id].nom}</h4>
                    <p className="mt-1.5 text-[15px] leading-normal text-acra-secondaire">{m.items[id].desc}</p>
                    {/* Le bouton couvre la carte entière : une seule cible, un seul arrêt au clavier. */}
                    <button
                      type="button"
                      aria-label={`${m.voirExemple} : ${m.items[id].nom}`}
                      onClick={() => onExemple(id)}
                      className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acra-primaire after:absolute after:inset-0 after:rounded-2xl"
                    >
                      {m.voirExemple}<ArrowUp size={14} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-6 text-sm text-acra-secondaire">{m.aActiverNote}</p>
    </div>
  )
}
