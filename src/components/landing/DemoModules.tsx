'use client'

// ─── Démonstration des 18 modules (premier écran) ─────────────────────────────
// Film muet synchronisé avec le texte, ou image fixe. Le texte reste toujours affiché : il suffit si le film,
// les images ou JavaScript manquent. La rotation automatique n'est pas annoncée aux lecteurs d'écran.

import { ArrowLeft, ArrowRight, Pause, Play } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { LANDING_BOUCLE, LANDING_GROUPES, LANDING_MODULES, LANDING_SCENES, type LandingModuleId } from '@/lib/landing-modules'
import { LANDING_ICONES } from './icones'
import type { DemoModulesEtat } from './useDemoModules'

const BTN = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-acra-bordure bg-acra-surface px-3 text-sm font-semibold text-acra-encre hover:border-acra-primaire hover:text-acra-primaire'

export default function DemoModules({ demo }: { demo: DemoModulesEtat }) {
  const { t } = useTranslation()
  const { actif, lecture, videoRef, choisir, decaler, relancer, figer, surTemps } = demo
  const d = t.landing.demo
  const items = t.landing.modules.items
  const image = `/vitrine/${LANDING_SCENES[actif]}.svg`
  const aActiver = LANDING_MODULES.find(m => m.id === actif)?.aActiver

  return (
    <section id="demo" data-testid="demo-modules" aria-label={d.label} className="min-w-0 overflow-hidden rounded-2xl border border-acra-bordure bg-acra-surface shadow-2xl shadow-acra-primaire/15 ring-7 ring-white/50">
      <div className="flex items-center justify-between gap-3 px-3 py-3 sm:px-5">
        <select
          id="demo-choix"
          aria-label={d.choisir}
          value={actif}
          onPointerDown={figer}
          onKeyDown={e => { if (e.key !== 'Tab' && e.key !== 'Shift') figer() }}
          onChange={e => choisir(e.target.value as LandingModuleId)}
          className="min-h-11 min-w-0 max-w-full cursor-pointer truncate rounded-lg bg-acra-surface py-2 pr-2 text-base font-semibold text-acra-primaire"
        >
          {LANDING_GROUPES.map(g => (
            <optgroup key={g} label={t.landing.modules.groupes[g]}>
              {LANDING_MODULES.filter(m => m.groupe === g).map(m => <option key={m.id} value={m.id}>{items[m.id].nom}</option>)}
            </optgroup>
          ))}
        </select>
        <button type="button" onClick={lecture ? figer : relancer} className={`${BTN} shrink-0`}>
          {lecture ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {lecture ? d.pause : d.lire}
        </button>
      </div>

      <div className="aspect-[2/1] w-full overflow-hidden bg-[#f3f5ff]">
        {lecture
          ? <video ref={videoRef} src="/vitrine/demo.mp4" poster={image} width={800} height={400} muted loop playsInline preload="none" aria-hidden="true" onTimeUpdate={surTemps} onError={figer} className="block size-full" />
          // eslint-disable-next-line @next/next/no-img-element -- SVG statique : next/image n'apporte rien
          : <img key={image} src={image} alt="" width={800} height={400} className="block size-full motion-safe:animate-[landing-entree_.3s_ease-out]" />}
      </div>

      <div data-testid="demo-texte" aria-live={lecture ? 'off' : 'polite'} className="min-h-40 px-4 pt-4 sm:min-h-36 sm:px-5">
        <p className="text-xl font-bold tracking-tight text-balance text-acra-encre">{items[actif].exemple}</p>
        <p className="mt-1 text-[15px] text-acra-secondaire">{items[actif].detail}</p>
        <p className="mt-1 text-[15px] text-acra-secondaire">{items[actif].desc}</p>
      </div>

      <div className="flex items-center justify-between gap-3 px-4 pt-2 pb-4 sm:px-5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-acra-secondaire">
          {d.fictif}
          {aActiver && <span className="rounded-full border border-acra-bordure px-2 py-0.5 text-xs font-medium">{t.landing.modules.aActiver}</span>}
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" aria-label={d.precedent} onClick={() => decaler(-1)} className={BTN}><ArrowLeft size={18} aria-hidden="true" /></button>
          <button type="button" aria-label={d.suivant} onClick={() => decaler(1)} className={BTN}><ArrowRight size={18} aria-hidden="true" /></button>
        </div>
      </div>
    </section>
  )
}

/** Cinq raccourcis vers les scènes du film, sous le premier écran. */
export function RaccourcisDemo({ demo }: { demo: DemoModulesEtat }) {
  const { t } = useTranslation()
  return (
    <div role="group" aria-label={t.landing.demo.label} className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:mt-10 lg:grid-cols-5 lg:gap-4">
      {LANDING_BOUCLE.map((id, i) => {
        const Icon = LANDING_ICONES[id]
        const choisi = demo.actif === id
        return (
          <button
            key={id}
            type="button"
            aria-pressed={choisi}
            onClick={() => demo.choisir(id)}
            className={`flex min-h-12 items-center gap-3 border-t-3 px-2 py-3 text-left font-semibold hover:text-acra-primaire ${choisi ? 'border-acra-primaire text-acra-primaire' : 'border-acra-bordure text-acra-encre'}`}
          >
            <Icon size={20} className="shrink-0 text-acra-primaire" aria-hidden="true" />{t.landing.demo.raccourcis[i]}
          </button>
        )
      })}
    </div>
  )
}
