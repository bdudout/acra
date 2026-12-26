'use client'

import { Check, Globe } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import EcosystemRadar from '@/components/EcosystemRadar'
import EnTetePage from '@/components/ui/EnTetePage'
import { menace, stakeholderRef, zoneOf, type EcosystemZone } from '@/lib/ecosystem-radar'
import Illustration from '@/components/ui/Illustration'

export interface FullTier {
  id: string
  nom: string
  nomCourt?: string
  type: string
  exposition: number
  fiabilite: number
  dependance?: number
  penetration?: number
  maturite?: number
  confiance?: number
  critique?: boolean
  rang?: number
  cle?: string
  parentCle?: string
  orgId: string
  orgNom: string
}

interface OrgTab { id: string; nom: string; count: number }

// Catégories de tiers connues (ordre d'affichage). Les types inconnus sont ajoutés dynamiquement.
const KNOWN_TYPES = ['FOURNISSEUR', 'PRESTATAIRE', 'PARTENAIRE', 'CLIENT'] as const
const ZONES: EcosystemZone[] = ['danger', 'controle', 'veille']
const ZONE_POINT: Record<EcosystemZone, string> = { danger: 'bg-orange-600', controle: 'bg-yellow-500', veille: 'bg-green-600' }

/**
 * Vue plein écran de l'écosystème : TOUS les tiers, filtrables par entité/filiale
 * et par catégorie (au-dessus du radar). Pensée pour des centaines de tiers, là où le
 * radar du tableau de bord se limite aux plus prioritaires. La liste des repères associe
 * chaque code du radar (T1, T2… ou nom court) au nom complet du tiers, à sa zone et à son type.
 */
export default function EcosystemFullView({ tiers, orgs }: { tiers: FullTier[]; orgs: OrgTab[] }) {
  const { t, locale } = useTranslation()
  const e = t.ecosysteme
  const radar = t.workshop.a3.radar
  const zoneNom: Record<EcosystemZone, string> = { danger: radar.zoneDanger, controle: radar.zoneControle, veille: radar.zoneVeille }
  const ppTypes = t.workshop.a3.ppTypes as Record<string, string>

  const [org, setOrg] = useState<string>('all')
  const showTabs = orgs.length > 1

  // Tiers du périmètre entité sélectionné (avant filtre catégorie).
  const byOrg = useMemo(() => (org === 'all' ? tiers : tiers.filter(x => x.orgId === org)), [tiers, org])

  // Catégories présentes (connues d'abord, puis autres) + décompte dans le périmètre.
  const typeList = useMemo(() => {
    const present = new Set(byOrg.map(x => x.type))
    const ordered = [...KNOWN_TYPES.filter(ty => present.has(ty)), ...[...present].filter(ty => !KNOWN_TYPES.includes(ty as typeof KNOWN_TYPES[number])).sort()]
    return ordered.map(ty => ({ type: ty, count: byOrg.filter(x => x.type === ty).length }))
  }, [byOrg])

  // Catégories actives (toutes par défaut ; réinitialisées quand le périmètre change).
  const [active, setActive] = useState<Set<string> | null>(null)
  const activeSet = active ?? new Set(typeList.map(x => x.type))
  const toggle = (ty: string) => {
    const base = active ?? new Set(typeList.map(x => x.type))
    const next = new Set(base)
    if (next.has(ty)) next.delete(ty); else next.add(ty)
    setActive(next)
  }

  // Tiers de rang 2 et 3 en dernier : le radar numérote les repères dans l'ordre reçu et masque ces rangs par défaut ;
  // les codes T1, T2… restent ainsi les mêmes, que ces rangs soient affichés ou non.
  const shown = useMemo(() => {
    const visibles = byOrg.filter(x => !active || active.has(x.type))
    return [...visibles.filter(x => (x.rang ?? 1) <= 1), ...visibles.filter(x => (x.rang ?? 1) > 1)]
  }, [byOrg, active])
  const reperes = useMemo(() => shown
    .map((x, i) => ({ ...x, repere: x.nomCourt || stakeholderRef(i), menace: menace(x.exposition, x.fiabilite) }))
    .sort((a, b) => b.menace - a.menace), [shown])

  const onglet = (id: string, nom: string, count: number) => (
    <button key={id} type="button" aria-pressed={org === id} onClick={() => setOrg(id)}
      className={`-mb-px min-h-9 border-b-2 px-3 py-2 text-left text-base font-medium pointer-coarse:min-h-11 ${org === id ? 'border-ebios-600 text-ebios-700 dark:text-ebios-300' : 'border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-gray-100'}`}>
      {nom} <span className="text-sm">({count})</span>
    </button>
  )

  return (
    <div>
      <EnTetePage
        className="mb-4!"
        titre={<><Globe size={28} className="mr-2 inline align-[-0.05em]" aria-hidden="true" />{e.title}</>}
        sousTitre={e.subtitle.replace('{shown}', String(shown.length)).replace('{total}', String(tiers.length))}
      />

      {/* Onglets par entité / filiale */}
      {showTabs && (
        <div className="mb-4 flex flex-wrap gap-1 border-b border-gray-200 dark:border-gray-700">
          {onglet('all', e.allEntities, tiers.length)}
          {orgs.map(o => onglet(o.id, o.nom, o.count))}
        </div>
      )}

      {/* Filtres de catégories : au-dessus du radar qu'ils modifient */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-medium text-gray-600 dark:text-gray-300">{e.categories} :</span>
        {typeList.map(({ type, count }) => {
          const on = activeSet.has(type)
          return (
            <button key={type} type="button" aria-pressed={on} onClick={() => toggle(type)}
              className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 py-1 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${on ? 'border-ebios-600 bg-ebios-50 text-ebios-700 dark:border-ebios-300 dark:bg-ebios-900/30 dark:text-ebios-300' : 'border-gray-300 bg-white text-gray-600 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}>
              {on && <Check size={14} aria-hidden="true" />}{ppTypes[type] ?? type} <span>({count})</span>
            </button>
          )
        })}
      </div>

      {shown.length === 0
        ? <div className="card px-4 py-10 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id="V3" />{e.empty}</div>
        : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <EcosystemRadar parties={shown} hideHeader aggregated manageTiersHref="/tiers" zoomable fill />
            {/* Repères du radar : même contenu en texte. Liste longue : défilement propre à la liste, atteignable au clavier. */}
            <section aria-labelledby="reperes-radar" tabIndex={0} className="card p-4 lg:max-h-[85vh] lg:overflow-y-auto">
              <h2 id="reperes-radar" className="text-xl font-semibold text-gray-900 dark:text-gray-100">{e.reperes}</h2>
              {ZONES.map(z => {
                const lignes = reperes.filter(x => zoneOf(x.menace) === z)
                if (lignes.length === 0) return null
                return (
                  <div key={z} className="mt-4">
                    <h3 className="flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-gray-100">
                      <span className={`size-3 rounded-full ${ZONE_POINT[z]}`} aria-hidden="true" />{zoneNom[z]} ({lignes.length})
                    </h3>
                    <ul className="mt-1 divide-y divide-gray-200 dark:divide-gray-700">
                      {lignes.map(x => (
                        <li key={x.id} className="flex items-start gap-3 py-2">
                          <span className="min-w-9 shrink-0 text-sm font-bold text-gray-900 dark:text-gray-100">{x.repere}</span>
                          <div className="min-w-0 text-sm text-gray-600 dark:text-gray-300">
                            <p className="text-base text-gray-900 wrap-break-word dark:text-gray-100">{x.nom}</p>
                            <p>{ppTypes[x.type] ?? x.type} · {radar.menaceLabel} {x.menace.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{(x.rang ?? 1) > 1 && ` · ${radar.rangLabel} ${x.rang}`}</p>
                            {x.critique && <p><span className="text-amber-500" aria-hidden="true">★</span> {radar.critiqueLegend}</p>}
                            {showTabs && org === 'all' && <p>{x.orgNom}</p>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </section>
          </div>
        )}
    </div>
  )
}
