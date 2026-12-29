'use client'

import { memo, useState } from 'react'
import {
  srOvCouples, coupleRadiusFor, categoriesInOrder, couplePointSector,
  sectorCenterAngle, type SrOvCouple,
} from '@/lib/sr-ov-radar'

// Couleurs (hex) par catégorie de source — cohérentes avec CATEGORY_COLORS d'Atelier2.
const CAT_HEX: Record<string, string> = {
  CYBERCRIMINEL:       '#dc2626',
  ETAT_NATION:         '#7c3aed',
  CONCURRENT:          '#ea580c',
  ACTIVISTE:           '#ca8a04',
  EMPLOYE_MALVEILLANT: '#e11d48',
  PRESTATAIRE:         '#2563eb',
  AMATEUR:             '#6b7280',
  TERRORISTE:          '#991b1b',
  AUTRE:               '#6b7280',
}
export const hexFor = (cat: string) => CAT_HEX[cat] ?? '#6b7280'

// Marge modérée (les libellés de catégorie ne sont plus dans le SVG → pas de
// débordement ; l'identification se fait par la liste numérotée à droite).
const SIZE = 300
const PAD = 30
const VB = SIZE + PAD * 2
const CX = VB / 2
const CY = VB / 2
const RMAX = SIZE / 2 - 6
const GEOM = { cx: CX, cy: CY, rMax: RMAX }

/**
 * Cartographie « cible » des couples SR/OV (EXI_M2_09). Améliorations UX :
 *  - le RAYON encode la pertinence (centre = prioritaire) ;
 *  - l'ANGLE encode la CATÉGORIE de source (un secteur + un libellé par catégorie)
 *    → la position devient lisible et les couples d'une même source sont regroupés ;
 *  - la zone centrale (prioritaire) est teintée ; les couples P1 sont fortement
 *    accentués (halo + anneau + nom) ; rendu compatible thème sombre.
 */
function SrOvRadar({ sources, labels, pertinenceLabel, categoryLabels }: {
  sources: any[] // eslint-disable-line @typescript-eslint/no-explicit-any
  labels: { empty: string; p1: string; pertinence1: string; pertinence4: string; couplesTitle: string; hint: string }
  pertinenceLabel: string
  categoryLabels: Record<string, string>
}) {
  const couples: SrOvCouple[] = srOvCouples(sources)
  // Point survolé → infobulle stylée (comme la cartographie de l'écosystème).
  const [active, setActive] = useState<{ c: SrOvCouple; x: number; y: number; num: number } | null>(null)

  if (couples.length === 0) {
    return <p className="text-sm text-gray-600">{labels.empty}</p>
  }

  const cats = categoriesInOrder(couples)
  const nCats = cats.length
  // Rang local de chaque couple au sein de sa catégorie (pour la répartition angulaire).
  const localIndex = new Map<string, number>()
  const localCount = new Map<string, number>()
  for (const cat of cats) localCount.set(cat, couples.filter(c => c.categorie === cat).length)
  // Ordre stable : par catégorie (regroupe les couples d'une même source), puis
  // par pertinence décroissante. Ce rang donne le NUMÉRO affiché (point + liste).
  const ordered = [...couples].sort((a, b) => {
    const ca = cats.indexOf(a.categorie) - cats.indexOf(b.categorie)
    return ca !== 0 ? ca : b.pertinence - a.pertinence
  })
  const numById = new Map<string, number>()
  ordered.forEach((c, i) => numById.set(c.id, i + 1))

  const seen: Record<string, number> = {}
  const placed = couples.map(c => {
    const i = seen[c.categorie] ?? 0
    seen[c.categorie] = i + 1
    localIndex.set(c.id, i)
    const ci = cats.indexOf(c.categorie)
    return { c, num: numById.get(c.id) ?? 0, ...couplePointSector(ci, nCats, i, localCount.get(c.categorie) ?? 1, c.pertinence, GEOM) }
  })
  // P1 dessinés en dernier (au-dessus).
  placed.sort((a, b) => (a.c.priorite === 'P1' ? 1 : 0) - (b.c.priorite === 'P1' ? 1 : 0))
  const placedById = new Map(placed.map(p => [p.c.id, p]))

  const rInner = coupleRadiusFor(4, RMAX) // limite de la zone prioritaire (pertinence 4)

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <div className="mx-auto w-full max-w-[440px] shrink-0 text-gray-500 dark:text-gray-400 lg:mx-0 lg:w-1/2">
        <svg viewBox={`0 0 ${VB} ${VB}`} className="w-full" role="group" aria-label={`${labels.couplesTitle} — ${pertinenceLabel}`}>
          {/* Zone centrale prioritaire (pertinence forte) */}
          <circle cx={CX} cy={CY} r={rInner} className="fill-ebios-500/10 dark:fill-ebios-400/10" />
          {/* Anneaux de pertinence */}
          {[1, 2, 3, 4].map(p => (
            <circle key={p} cx={CX} cy={CY} r={coupleRadiusFor(p, RMAX)} fill="none" stroke="currentColor" strokeWidth={1} opacity={0.5} />
          ))}
          {/* Séparateurs de secteurs (entre catégories) */}
          {nCats > 1 && cats.map((_, ci) => {
            const a = sectorCenterAngle(ci, nCats) - Math.PI / nCats // bord du secteur
            return (
              <line key={ci} x1={CX} y1={CY}
                x2={CX + RMAX * Math.sin(a)} y2={CY - RMAX * Math.cos(a)}
                stroke="currentColor" strokeWidth={1} opacity={0.35} />
            )
          })}

          {/* Repères de pertinence hors des anneaux, où se placent les points : au centre et au-dessus du bord. */}
          <text x={CX} y={CY} textAnchor="middle" className="fill-ebios-700 stroke-white dark:fill-ebios-300 dark:stroke-gray-800" strokeWidth={3} paintOrder="stroke" fontSize={10} fontWeight={700}>
            <tspan x={CX} dy={-2}>{pertinenceLabel}</tspan><tspan x={CX} dy={12}>{labels.pertinence4}</tspan>
          </text>
          <text x={CX} y={CY - RMAX - 22} textAnchor="middle" className="fill-gray-600 dark:fill-gray-300" fontSize={11}>
            {`${pertinenceLabel} ${labels.pertinence1}`}
          </text>

          {/* Points : un par couple SR/OV, numéroté + infobulle au survol */}
          {placed.map((item) => {
            const { c, x, y, num } = item
            const isP1 = c.priorite === 'P1'
            const isActive = active?.c.id === c.id
            return (
              <g key={c.id} tabIndex={0} role="button" className="cursor-default outline-hidden"
                aria-label={`${num}. ${c.sourceNom} → ${c.ovNom} — ${pertinenceLabel} ${c.pertinence}/4 — ${c.priorite}`}
                onMouseEnter={() => setActive(item)} onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(item)} onBlur={() => setActive(null)}>
                {(isP1 || isActive) && <circle cx={x} cy={y} r={isActive ? 12 : 10} fill={hexFor(c.categorie)} opacity={0.18} />}
                <circle cx={x} cy={y} r={isActive ? 7.5 : isP1 ? 6.5 : 5} fill={hexFor(c.categorie)}
                  stroke={isP1 ? '#111827' : '#ffffff'} strokeWidth={isP1 ? 1.5 : 1}
                  className={`transition-all ${isP1 ? 'dark:stroke-[#f9fafb]' : ''}`} />
                <text x={x} y={y - (isP1 || isActive ? 9 : 8)} textAnchor="middle"
                  className="fill-gray-600 dark:fill-gray-300" fontSize={11} fontWeight={700}>{num}</text>
              </g>
            )
          })}

          {/* Infobulle au survol (rendue au-dessus, non interactive) */}
          {active && (() => {
            const tipW = 172, tipH = 74
            let tx = active.x + 12
            if (tx + tipW > VB) tx = active.x - 12 - tipW
            tx = Math.max(2, Math.min(tx, VB - tipW))
            let ty = active.y - tipH - 8
            if (ty < 2) ty = active.y + 12
            ty = Math.max(2, Math.min(ty, VB - tipH))
            return (
              <foreignObject x={tx} y={ty} width={tipW} height={tipH} pointerEvents="none" style={{ pointerEvents: 'none', overflow: 'visible' }}>
                <div style={{ pointerEvents: 'none' }} className="inline-block rounded-md border border-gray-200 bg-white/95 p-2 text-[11px] leading-snug shadow-md dark:border-gray-700 dark:bg-gray-800/95">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-sm bg-gray-200 px-1 text-[10px] font-bold text-gray-700 dark:bg-gray-700 dark:text-gray-200">{active.num}</span>
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: hexFor(active.c.categorie) }} aria-hidden />
                    <span className="text-gray-500 dark:text-gray-400">{categoryLabels[active.c.categorie] ?? active.c.categorie}</span>
                  </div>
                  <div className="mt-0.5 font-semibold text-gray-800 dark:text-gray-100">{active.c.sourceNom}</div>
                  <div className="text-gray-600 dark:text-gray-300">→ {active.c.ovNom}</div>
                  <div className="mt-0.5 text-gray-600 dark:text-gray-300">
                    {pertinenceLabel} {active.c.pertinence}/4
                    {active.c.priorite === 'P1' && <span className="ml-1 font-semibold text-ebios-600 dark:text-ebios-300">· {labels.p1}</span>}
                  </div>
                </div>
              </foreignObject>
            )
          })()}
        </svg>
      </div>

      {/* Liste numérotée : chaque point = un couple source → objectif visé.
          Lève l'ambiguïté entre deux couples d'une même catégorie (recette). */}
      <div className="text-sm space-y-3 min-w-0">
        <div>
          <p className="font-semibold text-gray-900">{labels.couplesTitle} ({couples.length})</p>
          <p className="text-gray-600">{labels.hint}</p>
        </div>
        <ol className="space-y-2">
          {ordered.map(c => (
            <li key={c.id}
              className={`flex items-start gap-2 rounded-sm px-1 -mx-1 cursor-default transition-colors ${active?.c.id === c.id ? 'bg-ebios-50 dark:bg-ebios-500/15' : ''}`}
              onMouseEnter={() => { const p = placedById.get(c.id); if (p) setActive(p) }}
              onMouseLeave={() => setActive(null)}>
              <span className="w-5 text-right font-semibold tabular-nums text-gray-700 shrink-0">{numById.get(c.id)}</span>
              <span className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" style={{ backgroundColor: hexFor(c.categorie) }} aria-hidden />
              <span className="text-gray-700 dark:text-gray-200">
                <span className="font-medium text-gray-900">{c.sourceNom || (categoryLabels[c.categorie] ?? c.categorie)}</span>
                {' → '}{c.ovNom}
                <span className="block text-gray-600">
                  {categoryLabels[c.categorie] ?? c.categorie} · {pertinenceLabel} {c.pertinence}/4 · <span className={c.priorite === 'P1' ? 'font-semibold text-ebios-700' : ''}>{c.priorite === 'P1' ? labels.p1 : c.priorite}</span>
                </span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

// Mémoïsé : la dérivation (couples, secteurs, placement) ne dépend que de `sources`.
// Évite un re-rendu lourd à chaque tick d'auto-save du parent (onglet Synthèse).
export default memo(SrOvRadar)
