'use client'

// ─── Options de la donnée golden de l'organisation (ADMIN, D14a–D14f) ───────────────────────────────────────────────
// Monté par /configuration dans une section gardée `isAdmin`. Chaque réglage est enregistré aussitôt par
// PUT /api/admin/organization-config { optionsGolden: { <option>: valeur } } (mise à jour optimiste, retour arrière
// en cas d'échec). Valeurs et défauts : lib/options-golden.

import { useState } from 'react'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useTranslation } from '@/lib/i18n/context'
import {
  GROUPES_CHAMPS_INCIDENT, MODES_QUALITE_REGLEMENTAIRE, SECTIONS_COMITE, lireRecapActions,
  type GroupeChampIncident, type OptionsGolden, type SectionComite,
} from '@/lib/options-golden'
import { CORRESPONDANCES_MES_ACTIONS } from '@/lib/mes-actions'

/** Bascule un élément dans une liste en gardant l'ordre canonique. */
function basculer<T extends string>(liste: readonly T[], canon: readonly T[], x: T, coche: boolean): T[] {
  return canon.filter(c => (c === x ? coche : liste.includes(c)))
}

export default function OptionsGoldenEditor({ initial, disabled = false, ouvertParDefaut = true }: { initial: OptionsGolden; disabled?: boolean; ouvertParDefaut?: boolean }) {
  const { t } = useTranslation()
  const l = t.features.optionsGolden
  const [opts, setOpts] = useState<OptionsGolden>(initial)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null)
  // Saisie en cours des nombres du récapitulatif (G5b) : bornée et enregistrée à la sortie du champ.
  const [recapSaisie, setRecapSaisie] = useState({ horizonJours: String(initial.recapActions.horizonJours), plafond: String(initial.recapActions.plafond) })

  async function enregistrer<K extends keyof OptionsGolden>(cle: K, valeur: OptionsGolden[K]) {
    const prev = opts
    setOpts({ ...opts, [cle]: valeur })
    setSaving(true); setMsg(null)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ optionsGolden: { [cle]: valeur } }),
    }).catch(() => null)
    setSaving(false)
    if (res?.ok) setMsg({ ok: true, texte: l.enregistre })
    else { setOpts(prev); setMsg({ ok: false, texte: l.erreur }) }
  }

  /** Enregistre le récapitulatif (objet complet, nombres bornés par lib/options-golden). */
  function enregistrerRecap(modif: Partial<Record<'actif' | 'horizonJours' | 'plafond', unknown>>) {
    const r = lireRecapActions({ ...opts.recapActions, ...modif }) ?? opts.recapActions
    setRecapSaisie({ horizonJours: String(r.horizonJours), plafond: String(r.plafond) })
    if (JSON.stringify(r) !== JSON.stringify(opts.recapActions)) void enregistrer('recapActions', r)
  }

  const verrou = disabled || saving
  const groupes = l.groupes as Record<GroupeChampIncident, string>
  const sections = l.sections as Record<SectionComite, string>

  return (
    <SectionRepliable titre={l.titre} niveau={3} ouvertParDefaut={ouvertParDefaut}>
      <p className="mb-4 max-w-prose text-sm text-gray-600">{l.desc}</p>
      <div className="space-y-6">
        <fieldset className="min-w-0">
          <legend className="block text-sm font-medium text-gray-900 mb-1">{l.neutresLabel}</legend>
          <p className="text-sm max-w-prose text-gray-600 mb-2">{l.neutresAide}</p>
          <div className="flex flex-col gap-1.5">
            {GROUPES_CHAMPS_INCIDENT.map(g => (
              <label key={g} className="text-sm text-gray-700 flex items-center gap-2">
                <input type="checkbox" checked={opts.champsNeutresIncident.includes(g)} disabled={verrou}
                  onChange={e => enregistrer('champsNeutresIncident', basculer(opts.champsNeutresIncident, GROUPES_CHAMPS_INCIDENT, g, e.target.checked))} />
                {groupes[g]}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="block text-sm font-medium text-gray-900 mb-1">{l.reglLabel}</legend>
          <div role="radiogroup" aria-label={l.reglLabel} className="flex flex-col gap-1.5">
            {MODES_QUALITE_REGLEMENTAIRE.map(mo => (
              <label key={mo} className="text-sm text-gray-700 flex items-center gap-2">
                <input type="radio" name="qualiteReglementaire" checked={opts.qualiteReglementaire === mo} disabled={verrou}
                  onChange={() => enregistrer('qualiteReglementaire', mo)} />
                {l.modes[mo]}
              </label>
            ))}
          </div>
          <p className="text-sm max-w-prose text-gray-600 mt-1">{l.reglAide}</p>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="block text-sm font-medium text-gray-900 mb-1">{l.sectionsLabel}</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {SECTIONS_COMITE.map(s => (
              <label key={s} className="text-sm text-gray-700 flex items-center gap-2">
                <input type="checkbox" checked={opts.sectionsComite.includes(s)} disabled={verrou}
                  onChange={e => enregistrer('sectionsComite', basculer(opts.sectionsComite, SECTIONS_COMITE, s, e.target.checked))} />
                {sections[s]}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="text-sm text-gray-700 flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={opts.approbationApresValidationGlobale} disabled={verrou}
            onChange={e => enregistrer('approbationApresValidationGlobale', e.target.checked)} />
          <span>
            {l.approbationTitre}
            <span className="block text-sm max-w-prose text-gray-600">{l.approbationDesc}</span>
          </span>
        </label>

        <fieldset className="min-w-0">
          <legend className="block text-sm font-medium text-gray-900 mb-1">{l.mesActionsLabel}</legend>
          <div role="radiogroup" aria-label={l.mesActionsLabel} className="flex flex-col gap-1.5">
            {CORRESPONDANCES_MES_ACTIONS.map(c => (
              <label key={c} className="text-sm text-gray-700 flex items-center gap-2">
                <input type="radio" name="mesActionsCorrespondance" checked={opts.mesActions.correspondance === c} disabled={verrou}
                  onChange={() => enregistrer('mesActions', { correspondance: c })} />
                {l.correspondances[c]}
              </label>
            ))}
          </div>
          <p className="text-sm max-w-prose text-gray-600 mt-1">{l.mesActionsAide}</p>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="block text-sm font-medium text-gray-900 mb-1">{l.recapLabel}</legend>
          <label className="text-sm text-gray-700 flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={opts.recapActions.actif} disabled={verrou}
              onChange={e => enregistrerRecap({ actif: e.target.checked })} />
            <span>{l.recapActif}</span>
          </label>
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(['horizonJours', 'plafond'] as const).map(cle => (
              <label key={cle} className="text-sm text-gray-700 flex flex-col gap-1">
                {cle === 'horizonJours' ? l.recapHorizon : l.recapPlafond}
                <input type="number" className="input w-28" min={cle === 'horizonJours' ? 1 : 5} max={cle === 'horizonJours' ? 90 : 100}
                  value={recapSaisie[cle]} disabled={verrou || !opts.recapActions.actif}
                  onChange={e => setRecapSaisie({ ...recapSaisie, [cle]: e.target.value })}
                  onBlur={e => enregistrerRecap({ [cle]: e.target.value === '' ? undefined : Number(e.target.value) })} />
              </label>
            ))}
          </div>
          <p className="text-sm max-w-prose text-gray-600 mt-1">{l.recapAide}</p>
        </fieldset>

        {msg && (msg.ok
          ? <p role="status" className="text-sm text-green-700">{msg.texte}</p>
          : <p role="alert" className="text-sm text-red-700">{msg.texte}</p>)}
      </div>
    </SectionRepliable>
  )
}
