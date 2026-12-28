'use client'

// ─── File de validation des propositions MCP ─────────────────────────────────
// Liste les propositions EN_ATTENTE de l'organisation active et permet à un
// utilisateur habilité (édition de l'analyse cible, vérifiée côté serveur) de les
// ACCEPTER (crée l'objet réel) ou REJETER. Aucune écriture directe par la machine :
// c'est ici que se joue le « human-in-the-loop » du cadrage MCP.

import { useEffect, useState } from 'react'
import { Check, X, Bot } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import { METHOD_META, type RiskMethod } from '@/lib/methodes'
import ActionsProches, { type ActionProche } from '@/components/ActionsProches'
import { lignesDuLot, estExpiree, NATURES_PROPOSITION, STATUTS_PROPOSITION, TYPES_UNITAIRE, TYPES_LOT } from '@/lib/mcp/tampon'
import Illustration from '@/components/ui/Illustration'

interface Payload {
  nom?: string
  // risque
  gravite?: number; vraisemblance?: number; niveauRisque?: number; strategie?: string; niveauResiduel?: number
  // mesure
  type?: string; priorite?: number | string; statut?: string; responsable?: string
  // plan d'action
  titre?: string; porteur?: string
  // conformité
  ref?: string; commentaire?: string
  description?: string
  // projet 360 et risque enrichi
  secteur?: string; miseEnService?: string | null; domaine?: string; mesures?: unknown[]; plans?: unknown[]
  // nouvelle analyse (paquet d'import)
  origine?: string; analysis?: { title?: string; methode?: string }; risks?: unknown[]; measures?: unknown[]; actions?: unknown[]
  // PSSI
  referentiel?: { nom?: string; code?: string; version?: string | null; exigences?: unknown[] }; suivreConformite?: boolean
}
interface Proposal {
  id: string; type: string; targetType: string; targetId: string; ancreNom: string | null
  payload: Payload; createdAt: string
  nature?: string; statut?: string; expiresAt?: string | null; apiKeyId?: string | null
  /** A6 : false = le relecteur lit l'analyse sans l'éditer, il peut seulement rejeter (absent = acceptable). */
  peutAccepter?: boolean
}
interface Filtres { nature: string; type: string; ancre: string; emetteur: string; statut: string }
const FILTRES_VIDES: Filtres = { nature: '', type: '', ancre: '', emetteur: '', statut: '' }
const ANCRES = ['ANALYSE', 'ORGANISATION', 'RISQUE', 'CONFORMITE', 'CONTROLE', 'AUDIT', 'INCIDENT']
const TOUS_TYPES = [...TYPES_UNITAIRE, ...TYPES_LOT]

export default function McpProposalsQueue() {
  const { t, locale } = useTranslation()
  const m = t.mcpProposals
  const [items, setItems] = useState<Proposal[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [erreurs, setErreurs] = useState<Record<string, string>>({})
  const [filtres, setFiltres] = useState<Filtres>(FILTRES_VIDES)
  const [emetteurs, setEmetteurs] = useState<string[]>([])
  // Plan d'action proposé : action ouverte à compléter au lieu d'en créer une (docs/specs/plan-action-unique.md, R1).
  const [aCompleter, setACompleter] = useState<Record<string, ActionProche | null>>({})
  // Lignes DÉCOCHÉES par lot (tout est coché par défaut).
  const [decochees, setDecochees] = useState<Record<string, number[]>>({})

  async function reload(f: Filtres = filtres) {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()
    const d = await fetch(qs ? `/api/mcp-proposals?${qs}` : '/api/mcp-proposals').then(x => x.ok ? x.json() : { proposals: [] }).catch(() => ({ proposals: [] }))
    const rows: Proposal[] = d.proposals ?? []
    setItems(rows); setLoading(false)
    setEmetteurs(prev => [...new Set([...prev, ...rows.map(r => r.apiKeyId).filter((k): k is string => !!k)])])
  }
  useEffect(() => { reload(filtres) }, [filtres]) // eslint-disable-line react-hooks/exhaustive-deps

  async function decide(id: string, action: 'accept' | 'reject', lignes?: number[], completer?: string) {
    setBusy(id)
    const res = await fetch(`/api/mcp-proposals/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...(lignes ? { lignes } : {}), ...(completer ? { completer } : {}) }),
    }).catch(() => null)
    setBusy(null)
    if (res && res.ok) { setItems(prev => prev.filter(p => p.id !== id)); return }
    // Refus du serveur (droits du relecteur, module désactivé, code déjà pris…) : motif affiché sur la carte.
    const motif = res ? ((await res.json().catch(() => ({}))) as { error?: string }).error : undefined
    setErreurs(prev => ({ ...prev, [id]: `${m.refusServeur} : ${apiErrorMessage(motif, t, '—')}` }))
  }

  const jour = (d: string) => new Date(d).toLocaleString(locale)
  const kindOf = (type: string) => type === 'analysis_create' ? m.typeAnalysisCreate : type === 'pssi' ? m.typePssi : type === 'projet360' ? m.typeProjet360 : type === 'analysis_import' ? m.typeAnalysisImport : type === 'measure' ? m.typeMesure : type === 'plan_action' ? m.typePlanAction : type === 'conformite' ? m.typeConformite : m.typeRisk
  const maj = (k: keyof Filtres, v: string) => { setLoading(true); setFiltres(f => ({ ...f, [k]: v })) }
  const selectCls = 'text-xs border border-gray-300 dark:border-gray-600 rounded px-2 py-1 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200'
  // `vide` : libellé de l'option sans filtre (pour le statut, le serveur renvoie alors les propositions EN ATTENTE).
  const champ = (k: keyof Filtres, label: string, options: [string, string][], vide: string = m.tous) => (
    <label className="text-xs text-gray-500 dark:text-gray-400 inline-flex flex-col gap-0.5">
      {label}
      <select aria-label={label} className={selectCls} value={filtres[k]} onChange={e => maj(k, e.target.value)}>
        <option value="">{vide}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  )
  const statutLabel: Record<string, string> = { EN_ATTENTE: m.statutEnAttente, ACCEPTEE: m.statutAcceptee, REJETEE: m.statutRejetee, EXPIREE: m.statutExpiree }
  // Audit UX C6 : sans filtre (hors statut) et file vide ou en premier chargement, seul le statut reste proposé (accès à l'historique).
  const autresFiltres = !!(filtres.nature || filtres.type || filtres.ancre || filtres.emetteur)
  const barreReduite = items.length === 0 && !autresFiltres
  const barre = (
    <div className="flex flex-wrap gap-3 mb-4">
      {!barreReduite && <>
        {champ('nature', m.filtreNature, NATURES_PROPOSITION.map(n => [n, n === 'LOT' ? m.natureLot : m.natureUnitaire]))}
        {champ('type', m.filtreType, TOUS_TYPES.map(x => [x, kindOf(x)]))}
        {champ('ancre', m.filtreAncre, ANCRES.map(a => [a, (m.ancreTypes as Record<string, string>)[a] ?? a]))}
        {champ('emetteur', m.filtreEmetteur, emetteurs.map(k => [k, m.cleEmetteur.replace('{id}', k.slice(0, 8))]))}
      </>}
      {champ('statut', m.filtreStatut, STATUTS_PROPOSITION.filter(x => x !== 'EN_ATTENTE').map(x => [x, statutLabel[x]]), m.statutEnAttente)}
    </div>
  )
  // Message de file vide juste : autres filtres → « aucune ne correspond » ; statut choisi → nommé ; sinon « en attente ».
  const messageVide = autresFiltres ? m.emptyFiltres
    : filtres.statut && filtres.statut !== 'EN_ATTENTE' ? m.emptyStatut.replace('{statut}', statutLabel[filtres.statut] ?? filtres.statut)
    : m.empty
  const filtree = autresFiltres || (!!filtres.statut && filtres.statut !== 'EN_ATTENTE')

  if (loading) return <div>{barre}<p className="text-sm text-gray-600 dark:text-gray-300">…</p></div>
  if (items.length === 0) return <div>{barre}<div className="py-6 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id={filtree ? 'V12' : 'V24'} /><p role="status">{messageVide}</p></div></div>

  return (
    <div>{barre}
    <ul className="space-y-3">
      {items.map(p => {
        const kind = kindOf(p.type)
        const lignes = lignesDuLot(p.type, p.payload)
        const statut = estExpiree({ statut: p.statut ?? 'EN_ATTENTE', expiresAt: p.expiresAt }, new Date()) ? 'EXPIREE' : (p.statut ?? 'EN_ATTENTE')
        const decidable = statut === 'EN_ATTENTE'
        const acceptable = p.peutAccepter !== false
        const off = new Set(decochees[p.id] ?? [])
        const cochees = lignes.map(l => l.index).filter(i => !off.has(i))
        const basculer = (i: number) => setDecochees(prev => {
          const cur = new Set(prev[p.id] ?? []); if (cur.has(i)) cur.delete(i); else cur.add(i)
          return { ...prev, [p.id]: [...cur] }
        })
        const label = p.payload.analysis?.title || p.payload.referentiel?.nom || p.payload.titre || p.payload.nom || p.payload.ref || '—'
        const methode = p.payload.analysis?.methode as RiskMethod | undefined
        const detail = p.type === 'analysis_create'
          ? [p.payload.origine === 'ANALYSE_HISTORIQUE' ? m.origineHistorique : m.origineBesoins, methode && METHOD_META[methode]?.standard,
            m.volumes.replace('{r}', String(p.payload.risks?.length ?? 0)).replace('{m}', String(p.payload.measures?.length ?? 0)).replace('{p}', String(p.payload.actions?.length ?? 0))].filter(Boolean).join(' · ')
          : p.type === 'pssi'
          ? [`${m.code} ${p.payload.referentiel?.code ?? '—'}`, p.payload.referentiel?.version ? `${m.version} ${p.payload.referentiel.version}` : null,
            m.exigences.replace('{n}', String(p.payload.referentiel?.exigences?.length ?? 0)), p.payload.suivreConformite ? m.suiviConformite : null].filter(Boolean).join(' · ')
          : p.type === 'measure'
          ? `${m.type} ${p.payload.type ?? '—'} · ${m.priorite} ${p.payload.priorite ?? '—'} · ${m.statut} ${p.payload.statut ?? '—'}${p.payload.responsable ? ` · ${m.responsable} ${p.payload.responsable}` : ''}`
          : p.type === 'plan_action'
          ? `${m.priorite} ${p.payload.priorite ?? '—'} · ${m.statut} ${p.payload.statut ?? '—'}${p.payload.porteur ? ` · ${m.responsable} ${p.payload.porteur}` : ''}`
          : p.type === 'conformite'
          ? `${m.statut} ${(m.conformiteStatuts as Record<string, string>)?.[String(p.payload.statut)] ?? p.payload.statut ?? '—'}${p.payload.commentaire ? ` · ${p.payload.commentaire}` : ''}`
          : p.type === 'projet360'
          ? `${p.payload.secteur ?? '—'}${p.payload.miseEnService ? ` · ${m.miseEnService} ${new Date(`${p.payload.miseEnService}T00:00:00`).toLocaleDateString(locale)}` : ''}`
          : `${m.gravite} ${p.payload.gravite ?? '—'} · ${m.vraisemblance} ${p.payload.vraisemblance ?? '—'} · ${m.niveau} ${p.payload.niveauRisque ?? '—'} · ${m.strategie} ${p.payload.strategie ? (t.risquesDirects.strategies as Record<string, string>)[p.payload.strategie] ?? p.payload.strategie : '—'}`
            + (p.payload.domaine ? ` · ${m.domaine} ${(t.projet360.domaines as Record<string, string>)[p.payload.domaine] ?? p.payload.domaine}` : '')
            + (p.payload.mesures?.length || p.payload.plans?.length ? ` · ${m.enfants.replace('{m}', String(p.payload.mesures?.length ?? 0)).replace('{p}', String(p.payload.plans?.length ?? 0))}` : '')
        return (
          <li key={p.id} className="card p-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="text-xs text-gray-500 dark:text-gray-400 inline-flex items-center gap-1.5 mb-1">
                  <Bot size={14} aria-hidden="true" /> {kind} · {p.ancreNom ?? `${p.targetType} ${p.targetId.slice(0, 8)}`} · {jour(p.createdAt)}
                </p>
                <p className="font-medium text-gray-800 dark:text-gray-100 wrap-break-word">{label}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{detail}</p>
                {p.payload.description && <p className="text-sm text-gray-600 dark:text-gray-300 mt-1 wrap-break-word">{p.payload.description}</p>}
                {(p.expiresAt || !decidable) && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    {!decidable && <span className="font-medium mr-2">{statutLabel[statut] ?? statut}</span>}
                    {p.expiresAt && <>{m.echeance} {new Date(p.expiresAt).toLocaleDateString(locale)}</>}
                  </p>
                )}
                {lignes.length > 0 && decidable && acceptable && (
                  <fieldset className="mt-2">
                    <legend className="text-xs text-gray-500 dark:text-gray-400">{m.lignesLot} — {m.lignesSur.replace('{n}', String(cochees.length)).replace('{m}', String(lignes.length))}</legend>
                    <ul className="max-h-48 overflow-y-auto mt-1 space-y-0.5">
                      {lignes.map(l => (
                        <li key={l.index}>
                          <label className="text-xs text-gray-700 dark:text-gray-200 inline-flex items-start gap-2">
                            <input type="checkbox" checked={!off.has(l.index)} onChange={() => basculer(l.index)} />
                            <span>{(m.collections as Record<string, string>)[l.collection]}{l.ref ? ` ${l.ref}` : ''} · {l.libelle || '—'}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                )}
                {p.type === 'plan_action' && decidable && acceptable && p.payload.titre && (
                  <ActionsProches titre={p.payload.titre} selection={aCompleter[p.id] ?? null} onSelection={a => setACompleter(prev => ({ ...prev, [p.id]: a }))} />
                )}
                {erreurs[p.id] && <p role="alert" className="text-sm text-red-600 dark:text-red-400 mt-2">{erreurs[p.id]}</p>}
              </div>
              {decidable && <div className="flex items-center gap-2 shrink-0">
                {acceptable ? (
                  <button onClick={() => decide(p.id, 'accept', lignes.length > 0 && cochees.length < lignes.length ? cochees : undefined, aCompleter[p.id]?.id)}
                    disabled={busy === p.id || (lignes.length > 0 && cochees.length === 0)}
                    className="btn-primary text-xs inline-flex items-center gap-1 disabled:opacity-50">
                    <Check size={14} aria-hidden="true" /> {lignes.length > 0 ? m.acceptSelection : aCompleter[p.id] ? t.plansActions.proches.bouton : m.accept}
                  </button>
                ) : <span className="text-xs text-gray-500 dark:text-gray-400">{m.acceptRequiresEdit}</span>}
                <button onClick={() => decide(p.id, 'reject')} disabled={busy === p.id}
                  className="btn-secondary text-xs inline-flex items-center gap-1 disabled:opacity-50">
                  <X size={14} aria-hidden="true" /> {m.reject}
                </button>
              </div>}
            </div>
          </li>
        )
      })}
    </ul>
    </div>
  )
}
