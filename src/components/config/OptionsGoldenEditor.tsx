'use client'

// ─── Options de la donnée golden de l'organisation (ADMIN, D14a–D14f) ───────────────────────────────────────────────
// Monté par /configuration dans une section gardée `isAdmin`. Chaque réglage est enregistré aussitôt par
// PUT /api/admin/organization-config { optionsGolden: { <option>: valeur } } (mise à jour optimiste, retour arrière
// en cas d'échec). Valeurs et défauts : lib/options-golden.

import { useState } from 'react'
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

export default function OptionsGoldenEditor({ initial, disabled = false }: { initial: OptionsGolden; disabled?: boolean }) {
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
    <section className="mt-8 card p-6">
      <h2 className="text-base font-semibold text-gray-800 mb-1">{l.titre}</h2>
      <p className="text-sm text-gray-500 mb-4">{l.desc}</p>
      <div className="space-y-5 p-4 rounded-lg border border-gray-200 bg-gray-50">
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1">{l.neutresLabel}</legend>
          <p className="text-xs text-gray-500 mb-2">{l.neutresAide}</p>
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

        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1">{l.reglLabel}</legend>
          <div role="radiogroup" aria-label={l.reglLabel} className="flex flex-col gap-1.5">
            {MODES_QUALITE_REGLEMENTAIRE.map(mo => (
              <label key={mo} className="text-sm text-gray-700 flex items-center gap-2">
                <input type="radio" name="qualiteReglementaire" checked={opts.qualiteReglementaire === mo} disabled={verrou}
                  onChange={() => enregistrer('qualiteReglementaire', mo)} />
                {l.modes[mo]}
              </label>
            ))}
          </div>
          <p className="text-xs text-gray-500 mt-1">{l.reglAide}</p>
        </fieldset>

        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1">{l.sectionsLabel}</legend>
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
            <span className="block text-xs text-gray-500">{l.approbationDesc}</span>
          </span>
        </label>

        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1">{l.mesActionsLabel}</legend>
          <div role="radiogroup" aria-label={l.mesActionsLabel} className="flex flex-col gap-1.5">
            {CORRESPONDANCES_MES_ACTIONS.map(c => (
              <label key={c} className="text-sm text-gray-700 flex items-center gap-2">
                <input type="radio" name="mesActionsCorrespondance" checked={opts.mesActions.correspondance === c} disabled={verrou}
                  onChange={() => enregistrer('mesActions', { correspondance: c })} />
                {l.correspondances[c]}
              </label>
            ))}
          </div>
          <p className="text-xs text-gray-500 mt-1">{l.mesActionsAide}</p>
        </fieldset>

        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1">{l.recapLabel}</legend>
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
          <p className="text-xs text-gray-500 mt-1">{l.recapAide}</p>
        </fieldset>

        {msg && (msg.ok
          ? <p role="status" className="text-xs text-green-700">{msg.texte}</p>
          : <p role="alert" className="text-xs text-red-700">{msg.texte}</p>)}
      </div>
    </section>
  )
}
