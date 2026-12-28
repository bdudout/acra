import Link from 'next/link'
import type { PhaseMethode } from '@/lib/phases-methode'

/** Phases d'une méthode à saisie directe : accès à chacune, sans avancement (il n'est pas suivi pour ces méthodes). */
export default function PhasesMethode({ titre, phases }: { titre: string; phases: PhaseMethode[] }) {
  return (
    <div className="card p-5 mb-6">
      <h2 className="mb-3 text-xl font-semibold text-gray-900">{titre}</h2>
      <ol className="flex flex-wrap gap-2">
        {phases.map((p, i) => (
          <li key={p.cle} className="min-w-[10rem] flex-1">
            <Link href={p.href} className="flex min-h-11 items-center justify-center rounded-xl bg-gray-50 p-3 text-center text-sm font-medium text-ebios-700 transition-colors hover:bg-ebios-100">
              {phases.length > 1 ? `${i + 1}. ${p.libelle}` : p.libelle}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}
