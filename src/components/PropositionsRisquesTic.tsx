'use client'
// Encart « Risques proposés » (registre TIC, résilience — lot L4) : propositions calculées, rattachées à leur origine
// (contrat TIC, prestataire, fonction critique ou importante). Valider crée le risque au registre ; écarter mémorise la
// décision. Rien n'est affiché sans droit, module inactif ou proposition. i18n ×5 (t.propositionsTic).
// Section repliable : l'ancre « #propositions-tic » (lien du registre TIC) l'ouvre et la ramène à l'écran (SectionRepliable).
import { useEffect, useState } from 'react'
import Link from 'next/link'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useTranslation } from '@/lib/i18n/context'
import type { PropositionRisqueTic } from '@/lib/propositions-risques-tic'

type Proposition = PropositionRisqueTic & { intitule: string; description: string }
const URL_API = '/api/risk-items/propositions-tic'

/**
 * `peutVoir` : droit de lecture des propositions (`peutVoirPropositionsRisquesTic`) ET modules actifs, décidé par la page.
 * Faux → aucun appel (KO-B3 : plus de 403 en console pour ANALYSTE / METIER), rien d'affiché.
 * `repliee` : repliée à l'arrivée (registre non vide). `onNombre` : nombre de propositions restantes, pour le lien en haut de page.
 */
export default function PropositionsRisquesTic({ onValidee, peutVoir, repliee = false, onNombre }: { onValidee?: () => void; peutVoir: boolean; repliee?: boolean; onNombre?: (n: number) => void }) {
  const { t } = useTranslation()
  const l = t.propositionsTic
  const [props, setProps] = useState<Proposition[] | null>(null)
  const [peutTraiter, setPeutTraiter] = useState(false)
  const [erreurChargement, setErreurChargement] = useState(false)
  const [enCours, setEnCours] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null)
  const nombre = props?.length ?? 0
  useEffect(() => { onNombre?.(nombre) }, [nombre, onNombre])

  useEffect(() => {
    if (!peutVoir) return
    let annule = false
    // 401/403/404 : droit ou module absent → rien à afficher ; panne réseau ou serveur → ligne d'erreur.
    let panne = false
    fetch(URL_API).then(r => { if (!r.ok && ![401, 403, 404].includes(r.status)) panne = true; return r.ok ? r.json() : null }).catch(() => { panne = true; return null })
      .then((j: { propositions?: unknown; peutTraiter?: unknown } | null) => {
        if (annule) return
        if (panne) { setErreurChargement(true); return }
        setProps(Array.isArray(j?.propositions) ? (j.propositions as Proposition[]) : [])
        setPeutTraiter(j?.peutTraiter !== false) // absent = ancien serveur : boutons affichés, la route reste juge
      })
    return () => { annule = true }
  }, [peutVoir])

  async function traiter(p: Proposition, action: 'VALIDER' | 'ECARTER') {
    setEnCours(p.cle); setMsg(null)
    const r = await fetch(URL_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cle: p.cle, action }) }).catch(() => null)
    setEnCours(null)
    if (!r?.ok) { setMsg({ ok: false, texte: l.erreur }); return }
    setProps(x => (x ?? []).filter(y => y.cle !== p.cle))
    setMsg({ ok: true, texte: action === 'VALIDER' ? l.valide : l.ecarte })
    if (action === 'VALIDER') onValidee?.()
  }

  if (!peutVoir) return null
  if (erreurChargement) return <p role="alert" className="mt-6 text-sm text-red-700 dark:text-red-300">{l.erreurChargement}</p>
  if (!props || (props.length === 0 && !msg)) return null
  return (
    <SectionRepliable id="propositions-tic" titre={l.titre} resume={l.compteur.replace('{n}', String(props.length))} ouvertParDefaut={!repliee} className="mt-6">
      <p className="max-w-[75ch] text-gray-600">{l.aide}</p>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 ${msg.ok ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>{msg.texte}</p>}
      {props.length === 0 && <p className="mt-2 text-gray-600 dark:text-gray-300">{l.aucune}</p>}
      <ul className="mt-3 divide-y divide-gray-200">
        {props.map(p => (
          <li key={p.cle} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 max-w-[75ch]">
            <p className="font-medium text-gray-900 wrap-break-word">{p.intitule}</p>
            <p className="text-sm text-gray-700">{p.description}</p>
            <p className="mt-1 text-sm text-gray-600">
              {(t.registre.familleTic.codes as Record<string, string>)[p.famille] ?? p.famille}
              {' · '}{l.cotation.replace('{g}', String(p.gravite)).replace('{v}', String(p.vraisemblance))}
            </p>
            <p className="text-sm text-gray-600">
              {l.origine.split(/(\{type\}|\{libelle\})/).map((s, i) => s === '{type}' ? <span key={i}>{(l.origines as Record<string, string>)[p.origine.type] ?? p.origine.type}</span>
                : s === '{libelle}' ? <Link key={i} href={p.origine.lien} className="underline">{p.origine.libelle}</Link> : <span key={i}>{s}</span>)}
            </p>
            </div>
            {peutTraiter && <div className="flex shrink-0 gap-2">
              <button type="button" className="btn-secondary text-sm pointer-coarse:min-h-11" disabled={enCours === p.cle} aria-label={`${l.valider} — ${p.intitule}`} onClick={() => void traiter(p, 'VALIDER')}>{l.valider}</button>
              <button type="button" className="btn-secondary text-sm pointer-coarse:min-h-11" disabled={enCours === p.cle} aria-label={`${l.ecarter} — ${p.intitule}`} onClick={() => void traiter(p, 'ECARTER')}>{l.ecarter}</button>
            </div>}
          </li>
        ))}
      </ul>
    </SectionRepliable>
  )
}
