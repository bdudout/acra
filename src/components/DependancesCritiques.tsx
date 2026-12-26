'use client'
// Cartographie des dépendances des fonctions critiques ou importantes (DORA) : délais, dépendances TIC, écarts,
// concentration. Lecture seule ; chaque écart renvoie à l'écran où le corriger. i18n ×5 (t.dependances).
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Info, X } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { formatDate } from '@/lib/format'
import SectionRepliable from '@/components/ui/SectionRepliable'
import ConfirmDialog from '@/components/ConfirmDialog'
import type { analyserDependances } from '@/lib/dependances-critiques'

type Donnees = ReturnType<typeof analyserDependances> & { peutModifier?: boolean; scenariosDetail?: Record<string, { description: string | null; mesures: string | null; dateEvaluation: string | null }> }
const TON: Record<string, string> = { ELEVEE: 'bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100', MOYENNE: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100', INFO: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200' }

/**
 * `peutVoir` : droit de lecture (`peutLireDependancesCritiques`) décidé par la page. Faux → aucun appel (KO-B3 : plus de
 * 403 en console pour ANALYSTE, METIER et LECTEUR sur /reglementaire), rien d'affiché.
 */
export default function DependancesCritiques({ peutVoir }: { peutVoir: boolean }) {
  const { t, locale } = useTranslation()
  const l = t.dependances
  const [d, setD] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState(false)
  const [aSupprimer, setASupprimer] = useState<{ id: string; intitule: string } | null>(null)
  const [tick, setTick] = useState(0)
  const [absent, setAbsent] = useState(false)
  const [saisie, setSaisie] = useState<Record<string, { intitule: string; heures: string; mesures: string }>>({})
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    if (!peutVoir) return
    let annule = false
    setErreur(false)
    // 401/403/404 : droit ou module absent, la section n'a pas lieu d'être ; toute autre panne est signalée.
    fetch('/api/resilience/dependances').then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(j => { if (!annule) setD(j) }).catch(e => {
        if (annule) return
        if (['401', '403', '404'].includes(String(e?.message))) setAbsent(true); else setErreur(true)
      })
    return () => { annule = true }
  }, [tick, peutVoir])

  async function ajouterScenario(processusId: string) {
    const f = saisie[processusId]
    const h = Number(f?.heures)
    setMsg(null)
    const r = await fetch('/api/resilience/scenarios', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ processusId, intitule: f?.intitule ?? '', dureeInterruptionMinutes: f?.heures?.trim() && Number.isFinite(h) && h >= 0 ? Math.round(h * 60) : '', mesures: f?.mesures ?? '' }) }).catch(() => null)
    if (r?.ok) { setSaisie(x => ({ ...x, [processusId]: { intitule: '', heures: '', mesures: '' } })); setTick(n => n + 1) }
    else setMsg(l.scenarioErreur)
  }
  async function supprimerScenario(id: string) {
    const r = await fetch(`/api/resilience/scenarios/${id}`, { method: 'DELETE' }).catch(() => null)
    if (r?.ok) setTick(n => n + 1); else setMsg(l.scenarioErreur)
  }
  const nombre = (n: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n)
  const duree = (m: number | null) => (m == null ? '—' : m >= 1440 && m % 1440 === 0 ? `${nombre(m / 1440)} ${l.jours}` : m >= 60 ? `${nombre(m / 60)} ${l.heureAbr}` : `${m} ${l.minuteAbr}`)
  // Un même écart sur plusieurs tiers tient en une ligne, qui nomme chaque tiers.
  const grouper = (f: Donnees['fonctions'][number]) => {
    const groupes = new Map<string, { code: string; gravite: string; tiers: string[] }>()
    for (const e of f.ecarts) {
      const cle = `${e.code}/${e.gravite}`
      const g = groupes.get(cle) ?? { code: e.code, gravite: e.gravite, tiers: [] }
      const u = e.usageId ? f.usages.find(x => x.id === e.usageId) : null
      if (u && !g.tiers.includes(u.tiersNom)) g.tiers.push(u.tiersNom)
      groupes.set(cle, g)
    }
    return [...groupes.values()]
  }

  if (!peutVoir || absent) return null
  if (erreur) return <p role="alert" className="mt-6 text-sm text-red-700 dark:text-red-300">{l.erreurChargement}</p>
  if (!d) return <p role="status" className="mt-6 text-sm text-gray-600">{t.pagination.chargement}</p>
  return (
    <section aria-label={l.titre} className="card mt-8 p-4 text-sm sm:p-6">
      <h2 className="text-xl font-semibold text-gray-900">{l.titre}</h2>
      <p className="mt-1 max-w-4xl text-gray-600">{l.aide}</p>
      <p data-testid="synthese-dependances" className="mt-2 text-base font-medium text-gray-900">
        {l.synthese.replace('{n}', String(d.synthese.fonctions)).replace('{e}', String(d.synthese.avecEcarts)).replace('{h}', String(d.synthese.ecartsEleves))}
      </p>
      {msg && <p role="alert" className="mt-2 text-red-700 dark:text-red-300">{msg}</p>}
      {d.fonctions.length > 0 && <p className="mt-1"><Link href="/registre#propositions-tic" className="underline">{t.propositionsTic.voirProposes}</Link></p>}
      {d.fonctions.length === 0 && <p className="mt-2 text-gray-600">{l.aucune} <Link href="/processus" className="underline">{l.versProcessus}</Link></p>}

      {(d.concentration.tiers.length > 0 || d.concentration.hotes.length > 0) && (
        <div className="mt-3 rounded-sm border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
          <p className="font-semibold text-amber-900 dark:text-amber-100">{l.concentration}</p>
          <ul className="mt-1 list-disc pl-5 text-amber-900 dark:text-amber-100">
            {d.concentration.tiers.map(c => <li key={c.tiersId}>{l.concentrationTiers.replace('{tiers}', c.tiersNom).replace('{fonctions}', c.fonctions.join(', '))}</li>)}
            {d.concentration.hotes.map(c => <li key={c.hote}>{l.concentrationHote.replace('{hote}', c.hote).replace('{fonctions}', c.fonctions.join(', '))}</li>)}
          </ul>
        </div>
      )}

      <ul className="mt-4 space-y-3">
        {d.fonctions.map(f => (
          <li key={f.id} className="rounded-lg border border-gray-200 p-4">
            <h3 className="text-lg font-semibold text-gray-900">{f.nom} <span className="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-sm font-normal dark:bg-gray-800">{(l.niveaux as Record<string, string>)[f.criticiteDora] ?? f.criticiteDora}</span></h3>
            <p className="text-sm text-gray-600">
              {l.delais.replace('{rto}', duree(f.rtoMinutes)).replace('{rpo}', duree(f.rpoMinutes)).replace('{tol}', duree(f.toleranceImpactMinutes))}
              {' · '}{l.compteurs.replace('{c}', String(f.nbControles)).replace('{r}', String(f.nbRisques)).replace('{i}', String(f.nbIncidents12m))}
            </p>
            {f.ecarts.length > 0 && (
              <ul aria-label={`${l.ecarts} — ${f.nom}`} className="mt-2 space-y-1">
                {grouper(f).map(g => (
                  <li key={`${g.code}/${g.gravite}`} className="flex items-start gap-2">
                    {g.gravite === 'INFO' ? <Info size={16} className="mt-0.5 shrink-0 text-gray-600" aria-hidden="true" /> : <AlertTriangle size={16} className={`mt-0.5 shrink-0 ${g.gravite === 'ELEVEE' ? 'text-red-700' : 'text-amber-700'}`} aria-hidden="true" />}
                    <span className={g.gravite === 'ELEVEE' ? 'font-medium text-red-700' : 'text-gray-700'}>{(l.codes as Record<string, string>)[g.code] ?? g.code}{g.tiers.length > 0 ? ` — ${g.tiers.join(', ')}` : ''}</span>
                  </li>
                ))}
              </ul>
            )}
            {f.usages.length > 0 && (
              <ul aria-label={`${l.dependancesTic} — ${f.nom}`} className="mt-1 space-y-0.5 text-sm text-gray-700 dark:text-gray-200">
                {f.usages.map(u => (
                  <li key={u.id}>
                    <span className="font-medium">{u.tiersNom}</span> — {u.offre} ({u.useCase})
                    {u.perimetrePci === true && <span className="ml-1 rounded-full bg-purple-100 px-1.5 text-purple-900 dark:bg-purple-900/40 dark:text-purple-100">PCI</span>}
                    {u.hotes.length > 0 && <span className="ml-1 text-gray-600">{u.hotes.join(', ')}</span>}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-sm text-gray-600">{f.dernierTest ? l.dernierTest.replace('{date}', formatDate(`${f.dernierTest.date.slice(0, 10)}T12:00:00`, locale)).replace('{duree}', duree(f.dernierTest.dureeRepriseMinutes)) : l.aucunTest}</p>
            <div className="mt-1 text-sm">
              <p className="font-medium text-gray-700 dark:text-gray-200">{l.scenarios}</p>
              {f.scenarios.length === 0 && <p className="text-gray-600">{l.aucunScenario}</p>}
              <ul aria-label={`${l.scenarios} — ${f.nom}`} className="space-y-0.5">
                {f.scenarios.map(sc => {
                  const hors = f.toleranceImpactMinutes != null && sc.dureeInterruptionMinutes > f.toleranceImpactMinutes
                  const det = d.scenariosDetail?.[sc.id]
                  return (
                    <li key={sc.id} className="text-gray-700 dark:text-gray-200">
                      {sc.intitule} — {l.interruption.replace('{duree}', duree(sc.dureeInterruptionMinutes))}
                      <span className={`ml-1 rounded-full px-1.5 ${hors ? TON.ELEVEE : 'bg-green-100 text-green-900 dark:bg-green-900/40 dark:text-green-100'}`}>{hors ? l.horsTolerance : l.dansTolerance}</span>
                      {det?.mesures && <span className="block text-gray-600">{l.mesures} : {det.mesures}</span>}
                      {d.peutModifier && <button type="button" className="ml-2 inline-flex size-6 items-center justify-center rounded align-middle text-gray-700 hover:bg-gray-100 pointer-coarse:size-11" aria-label={l.supprimerScenario.replace('{nom}', sc.intitule)} onClick={() => setASupprimer({ id: sc.id, intitule: sc.intitule })}><X size={16} aria-hidden="true" /></button>}
                    </li>
                  )
                })}
              </ul>
              {d.peutModifier && (
                <SectionRepliable niveau={4} titre={l.nouveauScenario} className="mt-2 rounded-lg border border-gray-200 px-3 py-2">
                <form className="mt-1 grid gap-1 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end" onSubmit={e => { e.preventDefault(); void ajouterScenario(f.id) }}>
                  <label>{l.scenarioIntitule}<input aria-label={`${l.scenarioIntitule} — ${f.nom}`} className="input mt-0.5 block w-full text-sm" maxLength={300} value={saisie[f.id]?.intitule ?? ''} onChange={e => setSaisie(x => ({ ...x, [f.id]: { ...(x[f.id] ?? { intitule: '', heures: '', mesures: '' }), intitule: e.target.value } }))} /></label>
                  <label>{l.scenarioDuree}<input type="number" min={0} step={0.5} aria-label={`${l.scenarioDuree} — ${f.nom}`} className="input mt-0.5 block w-full text-sm" value={saisie[f.id]?.heures ?? ''} onChange={e => setSaisie(x => ({ ...x, [f.id]: { ...(x[f.id] ?? { intitule: '', heures: '', mesures: '' }), heures: e.target.value } }))} /></label>
                  <label>{l.mesures}<input aria-label={`${l.mesures} — ${f.nom}`} className="input mt-0.5 block w-full text-sm" maxLength={4000} value={saisie[f.id]?.mesures ?? ''} onChange={e => setSaisie(x => ({ ...x, [f.id]: { ...(x[f.id] ?? { intitule: '', heures: '', mesures: '' }), mesures: e.target.value } }))} /></label>
                  <button type="submit" className="btn-secondary text-sm" disabled={!(saisie[f.id]?.intitule ?? '').trim() || !(saisie[f.id]?.heures ?? '').trim()}>{l.ajouterScenario}</button>
                </form>
                </SectionRepliable>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-gray-600"><Link href="/processus" className="underline">{l.versProcessus}</Link> · <Link href="/tiers/entites" className="underline">{l.versTiers}</Link></p>
      {aSupprimer && (
        <ConfirmDialog message={l.confirmerSuppressionScenario.replace('{nom}', aSupprimer.intitule)}
          onConfirm={() => { const id = aSupprimer.id; setASupprimer(null); void supprimerScenario(id) }} onCancel={() => setASupprimer(null)} />
      )}
    </section>
  )
}
