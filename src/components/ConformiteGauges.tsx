export interface GaugesLabels {
  actuelle: string; actuelleHint: string
  avecDerog: string; avecDerogHint: string
  cible: string; cibleHint: string
  legendConforme: string; legendDeroge: string; legendAccept: string; legendPlan: string
  legendPartiel: string; legendReste: string
}

const C_CONFORME = '#16a34a' // vert
const C_DEROGE = '#7c3aed'   // violet (dérogation)
const C_ACCEPT = '#64748b'   // ardoise (acceptation de risque — parqué)
const C_PLAN = '#2563eb'     // bleu (plan d'action — à venir)
const C_PARTIEL = '#f59e0b'  // ambre (partiel non traité — en cours)

interface Part { value: number; color: string }

// Un taux : nom et définition à gauche, barre de 0 à 100 % (parts couvertes, puis piste neutre), pourcentage à droite.
function Barre({ taux, parts, pertinents, titre, definition }: { taux: number; parts: Part[]; pertinents: number; titre: string; definition: string }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)_4.5rem]">
      <div>
        <div className="font-semibold text-gray-900">{titre}</div>
        <div className="text-sm text-gray-600">{definition}</div>
      </div>
      <div role="img" aria-label={`${titre} ${taux}%`} className="flex h-5 gap-px overflow-hidden rounded-sm bg-gray-200 max-md:order-last max-md:col-span-2 dark:bg-gray-600">
        {pertinents > 0 && parts.filter(p => p.value > 0).map(p => <span key={p.color} style={{ width: `${(p.value / pertinents) * 100}%`, backgroundColor: p.color }} />)}
      </div>
      <div aria-hidden="true" className="text-right text-2xl font-bold tabular-nums text-gray-900">{taux}%</div>
    </li>
  )
}

/**
 * Trois taux de conformité globale (tous référentiels), progressifs, sur une échelle commune de 0 à 100 % :
 *  1. Actuelle : conformes / pertinents.
 *  2. Avec dérogations : + écarts couverts par dérogation OU acceptation de risque.
 *  3. Cible : + écarts couverts par dérogation OU plan d'action (→ conformité à terme).
 * couvDerog / couvAccept / couvPlan sont mutuellement exclusifs (cf. conformiteStats).
 */
export default function ConformiteGauges({ conforme, pertinents, couvDerog, couvAccept, couvPlan, partiel, labels }: {
  conforme: number; pertinents: number; couvDerog: number; couvAccept: number; couvPlan: number; partiel: number
  labels: GaugesLabels
}) {
  const pct = (n: number) => (pertinents > 0 ? Math.round((n / pertinents) * 100) : 0)
  const c = { value: conforme, color: C_CONFORME }, d = { value: couvDerog, color: C_DEROGE }
  // Les partiels non traités (ambre) restent visibles dans les trois barres.
  const p = { value: partiel, color: C_PARTIEL }

  return (
    <div className="space-y-6">
      <ul className="space-y-5">
        <Barre taux={pct(conforme)} pertinents={pertinents} titre={labels.actuelle} definition={labels.actuelleHint} parts={[c, p]} />
        <Barre taux={pct(conforme + couvDerog + couvAccept)} pertinents={pertinents} titre={labels.avecDerog} definition={labels.avecDerogHint}
          parts={[c, d, { value: couvAccept, color: C_ACCEPT }, p]} />
        <Barre taux={pct(conforme + couvDerog + couvPlan)} pertinents={pertinents} titre={labels.cible} definition={labels.cibleHint}
          parts={[c, d, { value: couvPlan, color: C_PLAN }, p]} />
      </ul>

      {/* Légende partagée */}
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-700">
        {[
          { c: C_CONFORME, l: labels.legendConforme },
          { c: C_PLAN, l: labels.legendPlan },
          { c: C_DEROGE, l: labels.legendDeroge },
          { c: C_ACCEPT, l: labels.legendAccept },
          { c: C_PARTIEL, l: labels.legendPartiel },
        ].map(x => (
          <li key={x.l} className="flex items-center gap-1.5">
            <span className="inline-block size-3 rounded-xs" style={{ backgroundColor: x.c }} aria-hidden="true" />{x.l}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-xs bg-gray-200 dark:bg-gray-600" aria-hidden="true" />{labels.legendReste}
        </li>
      </ul>
    </div>
  )
}
