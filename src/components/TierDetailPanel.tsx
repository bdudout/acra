'use client'

// ─── Fiche d'un tiers : offres, couverture contractuelle, usages ──────────────
// Une offre est identifiable (« SignNow Signature ») ; sa catégorie n'est qu'un attribut. Plusieurs usages d'une même offre
// (Achats, RH…) coexistent, chacun avec son processus et sa couverture contractuelle, confirmée ou « à confirmer ».

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import ConfirmDialog from '@/components/ConfirmDialog'
import RevuePeriodiqueChamp from '@/components/RevuePeriodiqueChamp'
import PointsAccesUsage, { type PointAcces } from '@/components/PointsAccesUsage'
import EvaluationUsagePanel from '@/components/EvaluationUsagePanel'
import { TYPES_SERVICE_TIC } from '@/lib/registre-tic'

type NiveauEval = { menace: number; zone: string } | null
// Évaluation d'un usage (lot T1) : statut, menace et zone actuelles / cibles, prochaine réévaluation.
type EvalResume = { statut: string; actuelle: NiveauEval; cible: NiveauEval; prochaine: string | null } | null
type Usage = { id: string; useCase: string; processusNom: string | null; contractServiceId: string | null; criticite: string | null; exposeInternet?: boolean | null; perimetrePci?: boolean | null; avecSi?: boolean | null; interconnexion?: string | null; pointsAcces?: PointAcces[]; criticiteEcart: boolean; criticiteContrat: string | null; coverage: 'CONFIRMED' | 'UNCONFIRMED'; evaluation?: EvalResume }
type Service = { id: string; nom: string; typeService: string; actif: boolean; synthese?: { menace: number; zone: string; evalues: number } | null; coveredBy: { arrangementId: string; reference: string; contractServiceId: string }[]; usages: Usage[] }
type Detail = {
  orgId: string; canManage: boolean; isAdmin: boolean
  // Revue périodique du tiers (lib/revues) : modifiable par l'organisation racine du registre seulement.
  tier?: { derniereRevue: string | null; prochaineRevue: string | null; revueModifiable: boolean; createdAt: string | null; synthese?: { menace: number; zone: string; evalues: number } | null } | null
  contracts: { id: string; reference: string; ownedHere: boolean; serviceIds: string[]; details?: Record<string, { perimetre: string | null; dateDebut: string | null; dateFin: string | null }>; beneficiaries?: { organizationId: string; nom: string; status: 'PROPOSED' | 'CONFIRMED' | 'REJECTED' }[]; proposable?: { id: string; nom: string }[] }[]
  contractServices: { id: string; arrangementId: string; reference: string; serviceId: string }[]
  services: Service[]
}

const send = (url: string, method: string, body?: object) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })

/** `onSaisie` : signale au volet une saisie non enregistrée, pour prévenir avant de la perdre.
 *  `onChange` : prévient la liste parente (niveau, concentration) après une évaluation enregistrée (recette n° 18). */
// Qualification d'un usage à la création : criticité, exposition (Internet / intranet), PCI, SI, interconnexion (LS / Internet).
type FormUsage = { useCase: string; processusId: string; contractServiceId: string; criticite: string; exposition: string; pci: string; si: string; interconnexion: string }
const FORM_USAGE_VIDE: FormUsage = { useCase: '', processusId: '', contractServiceId: '', criticite: '', exposition: '', pci: '', si: '', interconnexion: '' }

export default function TierDetailPanel({ tierId, onChange, onSaisie }: { tierId: string; onChange?: () => void; onSaisie?: (enCours: boolean) => void }) {
  const { t, locale } = useTranslation()
  const c = t.tierDetail
  // Exposition à Internet : valeur du sélecteur ↔ valeur envoyée (null = non renseignée).
  const expoVal = (v: boolean | null | undefined) => (v === true ? 'OUI' : v === false ? 'NON' : '')
  const expoBody = (v: string) => (v === 'OUI' ? true : v === 'NON' ? false : null)
  const types = t.registreTic.typeOpt as Record<string, string>
  const [detail, setDetail] = useState<Detail | null>(null)
  const [usageASupprimer, setUsageASupprimer] = useState<{ id: string; nom: string } | null>(null)
  const [processes, setProcesses] = useState<{ id: string; nom: string }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [offer, setOffer] = useState({ nom: '', typeService: 'AUTRE' })
  const [coverage, setCoverage] = useState<Record<string, string[]>>({})
  const [covDetails, setCovDetails] = useState<Record<string, Record<string, { perimetre: string; dateDebut: string; dateFin: string }>>>({})
  const [proposeTo, setProposeTo] = useState<Record<string, string>>({})
  const [revue, setRevue] = useState('')
  const [evalOuverte, setEvalOuverte] = useState<string | null>(null)
  const [revueOk, setRevueOk] = useState(false)
  const [usageForms, setUsageForms] = useState<Record<string, FormUsage>>({})

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/tier-registry/${tierId}`, { cache: 'no-store' })
      if (!res.ok) return
      const d = await res.json() as Detail
      setDetail(d)
      setRevue(d.tier?.derniereRevue ?? '')
      setCoverage(Object.fromEntries(d.contracts.filter(k => k.ownedHere).map(k => [k.id, k.serviceIds])))
      setCovDetails(Object.fromEntries(d.contracts.filter(k => k.ownedHere).map(k => [k.id, Object.fromEntries(Object.entries(k.details ?? {}).map(([sid, v]) => [sid, { perimetre: v.perimetre ?? '', dateDebut: v.dateDebut ?? '', dateFin: v.dateFin ?? '' }]))])))
      if (d.canManage) { const p = await fetch('/api/processus').then(r => r.ok ? r.json() : null).catch(() => null); setProcesses(p?.processus ?? []) }
    } catch { /* fiche indisponible */ }
  }, [tierId])
  useEffect(() => { void load() }, [load])

  // Saisies des sous-panneaux (évaluation, points d'accès), qui gardent leur propre état.
  const [saisieEval, setSaisieEval] = useState(false)
  const [saisiePoints, setSaisiePoints] = useState<Record<string, boolean>>({})
  const saisieEnCours = !!detail && (saisieEval || Object.values(saisiePoints).some(Boolean) || !!offer.nom.trim()
    || revue !== (detail.tier?.derniereRevue ?? '')
    || Object.values(usageForms).some(f => Object.values(f).some(Boolean)) || Object.values(proposeTo).some(Boolean)
    || detail.contracts.some(k => k.ownedHere && (JSON.stringify([...(coverage[k.id] ?? [])].sort()) !== JSON.stringify([...k.serviceIds].sort())
      || Object.entries(covDetails[k.id] ?? {}).some(([sid, v]) => { const d = k.details?.[sid]; return v.perimetre !== (d?.perimetre ?? '') || v.dateDebut !== (d?.dateDebut ?? '') || v.dateFin !== (d?.dateFin ?? '') }))))
  useEffect(() => { onSaisie?.(saisieEnCours) }, [saisieEnCours, onSaisie])
  useEffect(() => () => onSaisie?.(false), [onSaisie])

  if (!detail) return null
  // Concentration : pour chaque usage, nombre d'AUTRES usages de ce tiers qui déclarent le même hôte.
  const usagesParHote = new Map<string, Set<string>>()
  for (const sv of detail.services) for (const u of sv.usages) for (const pa of u.pointsAcces ?? []) {
    const set = usagesParHote.get(pa.hote) ?? new Set<string>(); set.add(u.id); usagesParHote.set(pa.hote, set)
  }
  const hotesPartages = (usageId: string) => Object.fromEntries([...usagesParHote].map(([h, ids]) => [h, ids.size - (ids.has(usageId) ? 1 : 0)]))
  const errorText = (code: string, extra?: { blocked?: { usages: number }[] }) => {
    if (code === 'date_invalide') return t.revues.erreur
    if (code === 'has_usages') return c.errors.has_usages.replace('{n}', String((extra?.blocked ?? []).reduce((n, b) => n + b.usages, 0)))
    return (c.errors as Record<string, string>)[code] ?? c.errors.failed
  }
  async function run(action: () => Promise<Response>) {
    setBusy(true); setError(null)
    try {
      const res = await action()
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(errorText(body.error, body)); return false }
      await load(); return true
    } catch { setError(c.errors.failed); return false }
    finally { setBusy(false) }
  }
  const ownContracts = detail.contracts.filter(k => k.ownedHere)
  const ZONE_BADGE: Record<string, string> = { danger: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200', controle: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200', veille: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-200' }
  const zoneNom: Record<string, string> = { danger: t.workshop.a3.radar.zoneDanger, controle: t.workshop.a3.radar.zoneControle, veille: t.workshop.a3.radar.zoneVeille }
  const niveau = (n: { menace: number; zone: string }) => `${n.menace.toLocaleString(locale, { maximumFractionDigits: 2 })} — ${zoneNom[n.zone] ?? n.zone}`
  // Libellé visible au-dessus de la liste ; le nom accessible, plus complet (il cite l'usage), reste porté par l'aria-label.
  const qualif = (libelle: string, liste: ReactNode) => <div className="min-w-0"><span aria-hidden="true" className="mb-1 block text-sm text-gray-600 dark:text-gray-300">{libelle}</span>{liste}</div>
  const activeOffers = detail.services.filter(s => s.actif)

  return (
    <div className="space-y-5 border-t border-gray-200 pt-5 dark:border-gray-700">
      {error && <p role="alert" className="rounded-sm border border-red-300 bg-red-50 p-2 text-sm text-red-900 dark:border-red-700 dark:bg-red-950/40 dark:text-red-100">{error}</p>}
      {detail.tier?.synthese && <p className="text-sm text-gray-700 dark:text-gray-200">{t.tierEval.synthese.replace('{niveau}', '')}<span className={`rounded-full px-2 py-0.5 ${ZONE_BADGE[detail.tier.synthese.zone]}`}>{niveau(detail.tier.synthese)}</span></p>}
      {detail.tier && (detail.tier.revueModifiable ? (
        <div className="flex flex-wrap items-end gap-2">
          <RevuePeriodiqueChamp className="max-w-xs" valeur={revue} creeLe={detail.tier.createdAt} onChange={v => { setRevue(v); setRevueOk(false) }} />
          <button type="button" disabled={busy} className="btn-secondary text-sm" onClick={async () => setRevueOk(await run(() => send(`/api/tier-registry/${tierId}`, 'PATCH', { derniereRevue: revue })))}>{t.revues.enregistrer}</button>
          {revueOk && <span role="status" className="text-sm text-green-700 dark:text-green-300">{t.revues.enregistree}</span>}
        </div>
      ) : detail.tier.prochaineRevue && (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t.revues.prochaineRevue.replace('{date}', new Date(`${detail.tier.prochaineRevue}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC' }))}</p>
      ))}
      <h3 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{c.offers}</h3>
      {detail.services.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-300">{c.noOffers}</p>}
      <ul className="space-y-3">
        {detail.services.map(s => {
          const form = usageForms[s.id] ?? FORM_USAGE_VIDE
          const setForm = (patch: Partial<typeof form>) => setUsageForms(f => ({ ...f, [s.id]: { ...form, ...patch } }))
          const choices = detail.contractServices.filter(cs => cs.serviceId === s.id)
          return (
            <li key={s.id} className="rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700">
              <p className="text-base font-semibold text-gray-900 dark:text-gray-100">{s.nom} <span className="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-sm font-normal dark:bg-gray-800">{types[s.typeService] ?? s.typeService}</span>{!s.actif && <span className="ml-2 text-sm text-gray-600">({c.inactive})</span>}</p>
              <p className="text-sm text-gray-600 dark:text-gray-300">{s.coveredBy.length ? c.covered.replace('{refs}', s.coveredBy.map(x => x.reference).join(', ')) : c.uncovered}</p>
              {s.synthese && <p className="text-sm text-gray-600 dark:text-gray-300">{t.tierEval.synthese.replace('{niveau}', '')}<span className={`rounded-full px-2 py-0.5 ${ZONE_BADGE[s.synthese.zone]}`}>{niveau(s.synthese)}</span></p>}
              {s.usages.length > 0 && (
                <ul className="mt-3 space-y-3">
                  {s.usages.map(u => (
                    <li key={u.id} className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3 text-sm text-gray-800 dark:border-gray-700 dark:text-gray-100">
                      <span className="text-base font-medium">{u.useCase}</span>{u.processusNom && <span>— {u.processusNom}</span>}
                      <span className={`rounded-full px-2 py-0.5 ${u.coverage === 'CONFIRMED' ? 'bg-green-100 text-green-900 dark:bg-green-900/40 dark:text-green-100' : 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100'}`}>{c.coverage[u.coverage]}</span>
                      {/* Qualification de l'usage : chaque liste enregistre au changement (mise à jour partielle ; « sans SI » efface l'interconnexion). */}
                      {detail.canManage
                        ? <div className="grid basis-full gap-3 sm:grid-cols-2">
                            {qualif(c.criticality, <select aria-label={c.criticalityOf.replace('{name}', u.useCase)} className="input block w-full text-sm" value={u.criticite ?? ''} disabled={busy} onChange={e => void run(() => send(`/api/tier-registry/usages/${u.id}`, 'PATCH', { criticite: e.target.value }))}><option value="">{c.criticalityNone}</option>{Object.entries(c.criticalityLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>)}
                            {qualif(c.exposition, <select aria-label={c.expositionOf.replace('{name}', u.useCase)} className="input block w-full text-sm" value={expoVal(u.exposeInternet)} disabled={busy} onChange={e => void run(() => send(`/api/tier-registry/usages/${u.id}`, 'PATCH', { exposeInternet: expoBody(e.target.value) }))}><option value="">{c.expositionNone}</option><option value="OUI">{c.expositionLabels.OUI}</option><option value="NON">{c.expositionLabels.NON}</option></select>)}
                            {qualif(c.pci, <select aria-label={c.pciOf.replace('{name}', u.useCase)} className="input block w-full text-sm" value={expoVal(u.perimetrePci)} disabled={busy} onChange={e => void run(() => send(`/api/tier-registry/usages/${u.id}`, 'PATCH', { perimetrePci: expoBody(e.target.value) }))}><option value="">{c.pciNone}</option><option value="OUI">{c.pciLabels.OUI}</option><option value="NON">{c.pciLabels.NON}</option></select>)}
                            {qualif(c.si, <select aria-label={c.siOf.replace('{name}', u.useCase)} className="input block w-full text-sm" value={expoVal(u.avecSi)} disabled={busy} onChange={e => void run(() => send(`/api/tier-registry/usages/${u.id}`, 'PATCH', { avecSi: expoBody(e.target.value) }))}><option value="">{c.siNone}</option><option value="OUI">{c.siLabels.OUI}</option><option value="NON">{c.siLabels.NON}</option></select>)}
                            {qualif(c.interconnexion, <select aria-label={c.interconnexionOf.replace('{name}', u.useCase)} className="input block w-full text-sm" value={u.interconnexion ?? ''} disabled={busy || u.avecSi === false} onChange={e => void run(() => send(`/api/tier-registry/usages/${u.id}`, 'PATCH', { interconnexion: e.target.value }))}><option value="">{c.interconnexionNone}</option>{Object.entries(c.interconnexionLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>)}
                          </div>
                        : <>
                            {u.criticite && <span className="rounded-full bg-gray-100 px-2 py-0.5 dark:bg-gray-800">{c.criticalityLabels[u.criticite as keyof typeof c.criticalityLabels] ?? u.criticite}</span>}
                            {u.exposeInternet === true && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-orange-900 dark:bg-orange-900/40 dark:text-orange-100">{c.expositionLabels.OUI}</span>}
                            {u.perimetrePci != null && <span className={`rounded-full px-2 py-0.5 ${u.perimetrePci ? 'bg-purple-100 text-purple-900 dark:bg-purple-900/40 dark:text-purple-100' : 'bg-gray-100 dark:bg-gray-800'}`}>{u.perimetrePci ? c.pciLabels.OUI : c.pciLabels.NON}</span>}
                            {u.avecSi != null && <span className="rounded-full bg-gray-100 px-2 py-0.5 dark:bg-gray-800">{u.avecSi ? c.siLabels.OUI : c.siLabels.NON}</span>}
                            {u.interconnexion && <span className="rounded-full bg-gray-100 px-2 py-0.5 dark:bg-gray-800">{c.interconnexionLabels[u.interconnexion as keyof typeof c.interconnexionLabels] ?? u.interconnexion}</span>}
                          </>}
                      {u.criticiteEcart && <span role="status" className="rounded-full bg-red-100 px-2 py-0.5 text-red-900 dark:bg-red-900/40 dark:text-red-100">{c.criticalityGap.replace('{contract}', c.criticalityLabels[u.criticiteContrat as keyof typeof c.criticalityLabels] ?? String(u.criticiteContrat))}</span>}
                      {u.evaluation?.actuelle
                        ? <span className={`rounded-full px-2 py-0.5 ${ZONE_BADGE[u.evaluation.actuelle.zone]}`}>{niveau(u.evaluation.actuelle)} · {t.tierEval.statuts[u.evaluation.statut as keyof typeof t.tierEval.statuts] ?? u.evaluation.statut}</span>
                        : <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-600 dark:bg-gray-800">{t.tierEval.nonEvalue}</span>}
                      <button type="button" className="btn-secondary min-h-8 px-3 py-1 text-sm" aria-expanded={evalOuverte === u.id} onClick={() => { setSaisieEval(false); setEvalOuverte(evalOuverte === u.id ? null : u.id) }}>{evalOuverte === u.id ? t.tierEval.masquer : t.tierEval.evaluer}</button>
                      {detail.canManage && <button type="button" className="btn-secondary min-h-8 px-3 py-1 text-sm" disabled={busy} aria-label={c.deleteUsage.replace('{name}', u.useCase)} onClick={() => setUsageASupprimer({ id: u.id, nom: u.useCase })}>✕</button>}
                      <PointsAccesUsage usageId={u.id} usageNom={u.useCase} points={u.pointsAcces ?? []} canManage={detail.canManage} hotesPartages={hotesPartages(u.id)} onChange={() => void load()} onSaisie={v => setSaisiePoints(p => (!!p[u.id] === v ? p : { ...p, [u.id]: v }))} />
                      {evalOuverte === u.id && <div className="basis-full" onChange={() => setSaisieEval(true)}><EvaluationUsagePanel usageId={u.id} usageNom={u.useCase} onChange={() => { setSaisieEval(false); void load(); onChange?.() }} /></div>}
                    </li>
                  ))}
                </ul>
              )}
              {detail.canManage && s.actif && (
                <div className="mt-4 grid gap-3 border-t border-gray-200 pt-3 sm:grid-cols-2 sm:items-end dark:border-gray-700">
                  <label className="text-sm text-gray-700 dark:text-gray-200">{c.useCase}<input aria-label={c.useCase} className="input mt-1 block w-full text-sm" value={form.useCase} maxLength={1000} onChange={e => setForm({ useCase: e.target.value })} /></label>
                  <label className="text-sm text-gray-700 dark:text-gray-200">{c.process}
                    <select aria-label={c.process} className="input mt-1 block w-full text-sm" value={form.processusId} onChange={e => setForm({ processusId: e.target.value })}>
                      <option value="">—</option>{processes.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
                    </select>
                  </label>
                  <label className="text-sm text-gray-700 dark:text-gray-200">{c.contract}
                    <select aria-label={c.contract} className="input mt-1 block w-full text-sm" value={form.contractServiceId} onChange={e => setForm({ contractServiceId: e.target.value })}>
                      <option value="">{c.outOfContract}</option>{choices.map(cs => <option key={cs.id} value={cs.id}>{cs.reference}</option>)}
                    </select>
                  </label>
                  <label className="text-sm text-gray-700 dark:text-gray-200">{c.criticality}
                    <select aria-label={c.criticality} className="input mt-1 block w-full text-sm" value={form.criticite} onChange={e => setForm({ criticite: e.target.value })}>
                      <option value="">{c.criticalityNone}</option>{Object.entries(c.criticalityLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </label>
                  <label className="text-sm text-gray-700 dark:text-gray-200">{c.exposition}
                    <select aria-label={c.exposition} className="input mt-1 block w-full text-sm" value={form.exposition} onChange={e => setForm({ exposition: e.target.value })}>
                      <option value="">{c.expositionNone}</option><option value="OUI">{c.expositionLabels.OUI}</option><option value="NON">{c.expositionLabels.NON}</option>
                    </select>
                  </label>
                  <label className="text-sm text-gray-700 dark:text-gray-200">{c.pci}
                    <select aria-label={c.pci} className="input mt-1 block w-full text-sm" value={form.pci} onChange={e => setForm({ pci: e.target.value })}>
                      <option value="">{c.pciNone}</option><option value="OUI">{c.pciLabels.OUI}</option><option value="NON">{c.pciLabels.NON}</option>
                    </select>
                  </label>
                  <label className="text-sm text-gray-700 dark:text-gray-200">{c.si}
                    <select aria-label={c.si} title={c.siAide} className="input mt-1 block w-full text-sm" value={form.si} onChange={e => setForm(e.target.value === 'NON' ? { si: 'NON', interconnexion: '' } : { si: e.target.value })}>
                      <option value="">{c.siNone}</option><option value="OUI">{c.siLabels.OUI}</option><option value="NON">{c.siLabels.NON}</option>
                    </select>
                  </label>
                  <label className="text-sm text-gray-700 dark:text-gray-200">{c.interconnexion}
                    <select aria-label={c.interconnexion} className="input mt-1 block w-full text-sm" value={form.interconnexion} disabled={form.si === 'NON'} onChange={e => setForm(e.target.value ? { interconnexion: e.target.value, si: 'OUI' } : { interconnexion: '' })}>
                      <option value="">{c.interconnexionNone}</option>{Object.entries(c.interconnexionLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </label>
                  <button type="button" className="btn-secondary text-sm" disabled={busy || !form.useCase.trim()} onClick={() => void run(async () => {
                    const res = await send(`/api/tiers/services/${s.id}/usages`, 'POST', { organizationId: detail.orgId, useCase: form.useCase, ...(form.processusId ? { processusId: form.processusId } : {}), ...(form.contractServiceId ? { contractServiceId: form.contractServiceId } : {}), ...(form.criticite ? { criticite: form.criticite } : {}), ...(form.exposition ? { exposeInternet: form.exposition === 'OUI' } : {}), ...(form.pci ? { perimetrePci: form.pci === 'OUI' } : {}), ...(form.si ? { avecSi: form.si === 'OUI' } : {}), ...(form.interconnexion ? { interconnexion: form.interconnexion } : {}) })
                    if (res.ok) setUsageForms(f => ({ ...f, [s.id]: FORM_USAGE_VIDE }))
                    return res
                  })}>{c.addUsage}</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {detail.canManage && (
        <form className="grid gap-2 sm:grid-cols-[2fr_1fr_auto] sm:items-end" onSubmit={e => { e.preventDefault(); if (offer.nom.trim()) void run(async () => { const res = await send(`/api/tier-registry/${tierId}/services`, 'POST', { nom: offer.nom, typeService: offer.typeService }); if (res.ok) setOffer({ nom: '', typeService: 'AUTRE' }); return res }) }}>
          <label className="text-sm text-gray-700 dark:text-gray-200">{c.offerName}<input aria-label={c.offerName} className="input mt-1 block w-full text-sm" value={offer.nom} maxLength={200} onChange={e => setOffer(o => ({ ...o, nom: e.target.value }))} /></label>
          <label className="text-sm text-gray-700 dark:text-gray-200">{c.category}
            <select aria-label={c.category} className="input mt-1 block w-full text-sm" value={offer.typeService} onChange={e => setOffer(o => ({ ...o, typeService: e.target.value }))}>
              {TYPES_SERVICE_TIC.map(k => <option key={k} value={k}>{types[k] ?? k}</option>)}
            </select>
          </label>
          <button type="submit" className="btn-secondary text-sm" disabled={busy || !offer.nom.trim()}>{c.addOffer}</button>
        </form>
      )}

      {detail.canManage && activeOffers.length > 0 && ownContracts.map(k => (
        <fieldset key={k.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          <legend className="px-1 text-sm font-medium text-gray-700 dark:text-gray-200">{c.coverageTitle.replace('{ref}', k.reference)}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {activeOffers.map(s => (
              <label key={s.id} className="inline-flex items-center gap-1 text-sm text-gray-800 dark:text-gray-100">
                <input type="checkbox" aria-label={s.nom} checked={(coverage[k.id] ?? []).includes(s.id)} onChange={() => setCoverage(cv => ({ ...cv, [k.id]: (cv[k.id] ?? []).includes(s.id) ? (cv[k.id] ?? []).filter(x => x !== s.id) : [...(cv[k.id] ?? []), s.id] }))} />{s.nom}
              </label>
            ))}
          </div>
          {activeOffers.filter(s => (coverage[k.id] ?? []).includes(s.id)).map(s => {
            const d = covDetails[k.id]?.[s.id] ?? { perimetre: '', dateDebut: '', dateFin: '' }
            const set = (patch: Partial<typeof d>) => setCovDetails(cv => ({ ...cv, [k.id]: { ...(cv[k.id] ?? {}), [s.id]: { ...d, ...patch } } }))
            return (
              <div key={s.id} className="mt-3 grid gap-2 text-sm text-gray-700 dark:text-gray-200 sm:grid-cols-2">
                <label className="sm:col-span-2">{c.scopeOf.replace('{name}', s.nom)}<input aria-label={c.scopeOf.replace('{name}', s.nom)} className="input mt-1 block w-full text-sm" value={d.perimetre} maxLength={2000} onChange={e => set({ perimetre: e.target.value })} /></label>
                <label>{c.coverageStart}<input type="date" aria-label={`${c.coverageStart} — ${s.nom}`} className="input mt-1 block w-full text-sm" value={d.dateDebut} onChange={e => set({ dateDebut: e.target.value })} /></label>
                <label>{c.coverageEnd}<input type="date" aria-label={`${c.coverageEnd} — ${s.nom}`} className="input mt-1 block w-full text-sm" value={d.dateFin} onChange={e => set({ dateFin: e.target.value })} /></label>
              </div>
            )
          })}
          <button type="button" className="btn-secondary mt-2 text-sm" disabled={busy} onClick={() => void run(() => send(`/api/tier-registry/contracts/${k.id}/services`, 'PUT', { serviceIds: coverage[k.id] ?? [], details: covDetails[k.id] ?? {} }))}>{c.saveCoverage}</button>
        </fieldset>
      ))}

      {detail.isAdmin && ownContracts.filter(k => (k.beneficiaries?.length ?? 0) > 0 || (k.proposable?.length ?? 0) > 0).map(k => (
        <fieldset key={`ben-${k.id}`} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          <legend className="px-1 text-sm font-medium text-gray-700 dark:text-gray-200">{c.beneficiariesTitle.replace('{ref}', k.reference)}</legend>
          <ul className="space-y-1 text-sm text-gray-800 dark:text-gray-100">
            {(k.beneficiaries ?? []).map(b => <li key={b.organizationId}>{b.nom} — <span className="rounded-full bg-gray-100 px-2 py-0.5 dark:bg-gray-800">{c.beneficiaryStatus[b.status]}</span></li>)}
          </ul>
          {(k.proposable?.length ?? 0) > 0 && (
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="text-sm text-gray-700 dark:text-gray-200">{c.proposeTo}
                <select aria-label={c.proposeTo} className="input mt-1 block text-sm" value={proposeTo[k.id] ?? ''} onChange={e => setProposeTo(p => ({ ...p, [k.id]: e.target.value }))}>
                  <option value="">—</option>{k.proposable!.map(o => <option key={o.id} value={o.id}>{o.nom}</option>)}
                </select>
              </label>
              <button type="button" className="btn-secondary text-sm" disabled={busy || !proposeTo[k.id]} onClick={() => void run(async () => { const res = await send(`/api/tiers/contracts/${k.id}/beneficiaries`, 'POST', { organizationId: proposeTo[k.id] }); if (res.ok) setProposeTo(p => ({ ...p, [k.id]: '' })); return res })}>{c.propose}</button>
            </div>
          )}
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{c.beneficiariesHint}</p>
        </fieldset>
      ))}
      {usageASupprimer && (
        <ConfirmDialog message={c.confirmDeleteUsage.replace('{name}', usageASupprimer.nom)}
          onConfirm={() => { const id = usageASupprimer.id; setUsageASupprimer(null); void run(() => send(`/api/tier-registry/usages/${id}`, 'DELETE')) }}
          onCancel={() => setUsageASupprimer(null)} />
      )}
    </div>
  )
}
