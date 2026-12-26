'use client'

// Registre des TRAITEMENTS réels des écarts de conformité (plan d'action /
// dérogation / acceptation de risque) d'un suivi org × référentiel × entité.
// Suivi des acceptations de risque (niveau maintenu) inclus. Réservé socle org.

import { useCallback, useEffect, useState } from 'react'
import { Trash2, ShieldAlert, CalendarClock } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { formatDate } from '@/lib/format'
import { entryTagForType, type TraitementType } from '@/lib/conformite-traitement'

interface Row {
  id: string; type: TraitementType; intitule: string; refs: string[]; statut: string
  responsable: string | null; echeance: string | null
  niveauRisqueMaintenu: boolean; niveauRisque: string | null
}

const TYPE_STYLE: Record<string, string> = {
  PLAN_ACTION: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  DEROGATION: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  ACCEPTATION_RISQUE: 'bg-slate-200 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300',
}

// États de validation affichés (les statuts courants — en cours, actif, fait — n'ont pas de pastille).
const STATUT_STYLE: Record<string, string> = {
  EN_ATTENTE_VALIDATION: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  REJETE: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  EXPIRE: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
}

export default function TraitementsRegistre({ orgId, referentiel, entite, locale, canEdit }: {
  orgId: string; referentiel: string; entite: string; locale: string; canEdit: boolean
}) {
  const { t } = useTranslation()
  const c = t.conformite
  const u = c.traitementUI
  const statutLabels = c.traitementStatuts as Record<string, string>
  const [rows, setRows] = useState<Row[]>([])
  const base = `/api/organizations/${orgId}/conformite/traitements`

  const load = useCallback(async () => {
    const qs = `referentiel=${encodeURIComponent(referentiel)}&entite=${encodeURIComponent(entite)}`
    const res = await fetch(`${base}?${qs}`).then(r => r.ok ? r.json() : null).catch(() => null)
    const list = Array.isArray(res?.traitements) ? res.traitements : []
    setRows(list.map((x: Row & { refs: unknown }) => ({ ...x, refs: Array.isArray(x.refs) ? x.refs as string[] : [] })))
  }, [base, referentiel, entite])

  useEffect(() => { load() }, [load])

  async function supprimer(id: string) {
    if (!confirm(c.registreDelete)) return
    const res = await fetch(`${base}/${id}`, { method: 'DELETE' })
    if (res.ok) load()
  }

  if (rows.length === 0) return null // rien à afficher tant qu'aucun traitement

  return (
    // Repliable (le contenu reste monté) : le registre peut être volumineux ; son nombre reste visible.
    <SectionRepliable titre={c.registreTitre} resume={rows.length}>
      <ul className="divide-y divide-gray-200">
        {rows.map(r => (
          <li key={r.id} className="flex items-start gap-3 py-3 text-base first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-sm font-medium ${TYPE_STYLE[r.type] ?? ''}`}>
                  {(c.traitements as Record<string, string>)[entryTagForType(r.type)] ?? r.type}
                </span>
                <span className="font-medium min-w-0 text-gray-900 wrap-break-word">{r.intitule}</span>
                <span className="text-sm text-gray-600">{u.covers.replace('{n}', String(r.refs.length))}</span>
                {/* État de validation (C-5) : dérogation ou acceptation pas encore en vigueur, refusée ou expirée. */}
                {statutLabels[r.statut] && (
                  <span className={`rounded-full px-2 py-0.5 text-sm font-medium ${STATUT_STYLE[r.statut] ?? ''}`}>{statutLabels[r.statut]}</span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-gray-600">
                {r.responsable && <span>{u.responsable}: {r.responsable}</span>}
                {r.echeance && <span className="inline-flex items-center gap-1"><CalendarClock size={12} aria-hidden="true" />{formatDate(r.echeance, locale)}</span>}
                {r.type === 'ACCEPTATION_RISQUE' && r.niveauRisqueMaintenu && (
                  <span className="inline-flex items-center gap-1 text-amber-800">
                    <ShieldAlert size={12} aria-hidden="true" />{c.registreNiveauMaintenu}{r.niveauRisque ? ` — ${r.niveauRisque}` : ''}
                  </span>
                )}
              </div>
            </div>
            {canEdit && (
              <button type="button" onClick={() => supprimer(r.id)} title={t.delete} aria-label={`${t.delete} — ${r.intitule}`}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 hover:text-red-700 pointer-coarse:size-11"><Trash2 size={15} aria-hidden="true" /></button>
            )}
          </li>
        ))}
      </ul>
    </SectionRepliable>
  )
}
