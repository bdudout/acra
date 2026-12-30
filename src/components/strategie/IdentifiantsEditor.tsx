'use client'

// ─── Stratégie : identifiants internes (lot S1b) ─────────────────────────────
// Référence principale + liste éditable de couples système / valeur (10 au maximum), pour le lien avec les outils
// comptables et budgétaires. La normalisation et les contrôles font foi côté API (`identifiants_invalides`).
import { useId, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { IDENTIFIANTS_EXTERNES_MAX, IDENTIFIANT_SYSTEME_MAX, IDENTIFIANT_VALEUR_MAX, REFERENCE_INTERNE_MAX, type IdentifiantExterne } from '@/lib/strategie'

export interface IdentifiantsSaisie { referenceInterne: string; identifiantsExternes: IdentifiantExterne[] }

/** Saisie → corps d'API : référence vide → null ; couples entièrement vides ignorés ; liste vide → null. */
export function identifiantsPourApi(v: IdentifiantsSaisie) {
  const liste = v.identifiantsExternes.map(e => ({ systeme: e.systeme.trim(), valeur: e.valeur.trim() })).filter(e => e.systeme || e.valeur)
  return { referenceInterne: v.referenceInterne.trim() || null, identifiantsExternes: liste.length ? liste : null }
}

export default function IdentifiantsEditor({ value, onChange }: { value: IdentifiantsSaisie; onChange: (v: IdentifiantsSaisie) => void }) {
  const { t } = useTranslation()
  const u = t.strategie.ui
  const id = useId()
  const champ = 'mt-1 block min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal dark:bg-gray-800 dark:border-gray-600'
  const liste = value.identifiantsExternes
  const maj = (i: number, p: Partial<IdentifiantExterne>) => onChange({ ...value, identifiantsExternes: liste.map((e, k) => (k === i ? { ...e, ...p } : e)) })

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-gray-700 dark:text-gray-200">{u.identifiantsInternes}</legend>
      <label className="block text-sm text-gray-600 dark:text-gray-300">{u.referenceInterne}
        <input className={champ} maxLength={REFERENCE_INTERNE_MAX} value={value.referenceInterne}
          onChange={e => onChange({ ...value, referenceInterne: e.target.value })} />
      </label>
      <div>
        <p className="text-sm text-gray-600 dark:text-gray-300">{u.identifiantsExternes}</p>
        <p id={`${id}-aide`} className="text-sm text-gray-600 dark:text-gray-400">{u.identifiantsAide}</p>
        <ul className="space-y-1.5 mt-1">
          {liste.map((e, i) => (
            <li key={i} className="flex items-end gap-2">
              <label className="flex-1 text-sm text-gray-600 dark:text-gray-300">
                <span aria-hidden="true">{u.systeme}</span>
                <input className={champ} aria-label={`${u.systeme} ${i + 1}`} maxLength={IDENTIFIANT_SYSTEME_MAX} value={e.systeme} onChange={ev => maj(i, { systeme: ev.target.value })} />
              </label>
              <label className="flex-1 text-sm text-gray-600 dark:text-gray-300">
                <span aria-hidden="true">{u.valeur}</span>
                <input className={champ} aria-label={`${u.valeur} ${i + 1}`} maxLength={IDENTIFIANT_VALEUR_MAX} value={e.valeur} onChange={ev => maj(i, { valeur: ev.target.value })} />
              </label>
              <button type="button" className="btn-secondary p-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 inline-flex items-center justify-center" aria-label={u.retirerIdentifiant.replace('{n}', String(i + 1))}
                onClick={() => onChange({ ...value, identifiantsExternes: liste.filter((_, k) => k !== i) })}><X size={14} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn-secondary text-sm mt-1.5 inline-flex items-center gap-1" aria-describedby={`${id}-aide`}
          disabled={liste.length >= IDENTIFIANTS_EXTERNES_MAX}
          onClick={() => onChange({ ...value, identifiantsExternes: [...liste, { systeme: '', valeur: '' }] })}>
          <Plus size={13} aria-hidden="true" />{u.ajouterIdentifiant}
        </button>
      </div>
    </fieldset>
  )
}

/** Nombre d'identifiants renseignés (référence + couples). */
export function nombreIdentifiants(v: { referenceInterne?: string | null; identifiantsExternes?: IdentifiantExterne[] | null }): number {
  return (v.referenceInterne ? 1 : 0) + (v.identifiantsExternes?.length ?? 0)
}

/**
 * Version compacte et repliable (axes, objectifs) : bouton « Identifiants internes (n) » (aria-expanded). Lecture seule sans `onSave` ;
 * sinon édition et enregistrement (modifiable même cadre figé, sans justification : tracé par l'API).
 */
export function IdentifiantsCompacts({ referenceInterne, identifiantsExternes, onSave, montrerVide = true }: {
  referenceInterne: string | null; identifiantsExternes: IdentifiantExterne[] | null
  /** false : rien n'est affiché tant qu'aucun identifiant n'est renseigné. */
  montrerVide?: boolean
  onSave?: (v: ReturnType<typeof identifiantsPourApi>) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const u = t.strategie.ui
  const init = (): IdentifiantsSaisie => ({ referenceInterne: referenceInterne ?? '', identifiantsExternes: (identifiantsExternes ?? []).map(e => ({ ...e })) })
  const [saisie, setSaisie] = useState<IdentifiantsSaisie>(init)
  const [ouvert, setOuvert] = useState(false)
  const n = nombreIdentifiants({ referenceInterne, identifiantsExternes })
  if ((!onSave || !montrerVide) && n === 0) return null
  return (
    <div className={`text-sm ${ouvert ? 'w-full' : ''}`}>
      <button type="button" aria-expanded={ouvert} className="min-h-6 text-gray-600 underline-offset-2 hover:underline dark:text-gray-300 pointer-coarse:min-h-11"
        onClick={() => { if (!ouvert) setSaisie(init()); setOuvert(!ouvert) }}>{u.identifiantsInternesN.replace('{n}', String(n))}</button>
      {ouvert && <div className="mt-2 space-y-2">
        {onSave ? (<>
          <IdentifiantsEditor value={saisie} onChange={setSaisie} />
          <button type="button" className="btn-primary text-sm" onClick={() => { void onSave(identifiantsPourApi(saisie)) }}>{u.enregistrer}</button>
        </>) : (
          <p className="text-gray-600 dark:text-gray-300">{[referenceInterne, ...(identifiantsExternes ?? []).map(e => `${e.systeme} ${e.valeur}`)].filter(Boolean).join(', ')}</p>
        )}
      </div>}
    </div>
  )
}
