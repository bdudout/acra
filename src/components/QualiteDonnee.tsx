'use client'
// Qualité d'une donnée golden sur sa fiche (lot G2c-3, audit UX 2026-12-15 B1) : UNE pastille d'état (Brouillon / En
// validation / Validé / Validé quatre yeux, + « Contestée ») et un menu « ⋯ » (aria-haspopup, flèches, Échap) portant
// « Demander la validation » (POST /api/qualite/validations) et « Signaler une erreur » (POST /api/qualite/signalements,
// motif obligatoire, commentaire facultatif). « Demander la validation » est masqué si une demande est en attente, si le
// quatre yeux ne couvre pas l'objet ou si aucune autre personne n'est habilitée à valider (`blocageDemande`, calculé par
// l'API de liste). i18n ×5 (t.qualiteDonnee, t.doubleValidation). Le serveur revérifie tout.
// Le menu est porté dans document.body en position fixe, mesurée puis bornée au viewport (O4, rejeu v2 2026-12-16 : dans
// le `card overflow-x-auto` du registre, un menu absolu ancré à droite était rogné à gauche), comme MenuActionsLigne.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { MoreHorizontal } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { isApiErrorCode } from '@/lib/api-error'
import { controlerCibleValidation, MAX_MOTIF, MOTIFS_REVUE, type CibleQualite } from '@/lib/double-validation'
import { etatQualiteAffiche, type BlocageDemandeValidation } from '@/lib/qualite-demande'

const COULEURS: Record<string, string> = {
  BROUILLON: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  EN_VALIDATION: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  VALIDE: 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
  VALIDE_4_YEUX: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
}

export default function QualiteDonnee({ cibleType, cibleId, statut, contestee, peutDemander, enValidation, blocageDemande, onChange, titre }: {
  cibleType: CibleQualite; cibleId: string; statut: string | null | undefined; contestee: boolean | null | undefined
  /** Droit de demander la validation (rôle effectif ≠ LECTEUR) ; le signalement reste ouvert à tous. */
  peutDemander: boolean
  /** Une demande de validation (étape 1 ou 2) est déjà en attente : pastille « En validation », pas de nouvelle demande. */
  enValidation?: boolean | null
  /** Motif de masquage de « Demander la validation » calculé par le serveur (null/absent = demande possible). */
  blocageDemande?: BlocageDemandeValidation | null
  /** Rappel après succès (rechargement de la liste) ; à défaut, router.refresh(). */
  onChange?: () => void
  /** Infobulle du badge (ex. badge agrégé d'une analyse). */
  titre?: string
}) {
  const { t } = useTranslation()
  const q = t.qualiteDonnee
  const v = t.doubleValidation
  const router = useRouter()
  const [ouvert, setOuvert] = useState(false)
  const [menu, setMenu] = useState(false)
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number } | null>(null)
  const [demandeLocale, setDemandeLocale] = useState(false)
  const [motif, setMotif] = useState('')
  const [commentaire, setCommentaire] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null)
  const declencheur = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selectRef = useRef<HTMLSelectElement>(null)
  const ids = useId()
  const s = etatQualiteAffiche(statut, enValidation || demandeLocale)
  const demandable = peutDemander && s === 'BROUILLON' && !blocageDemande && !controlerCibleValidation(cibleType)
  // Motif rendu accessible seulement pour les impasses « aucun valideur » / « second valideur absent » (le quatre yeux
  // inactif n'appelle aucune action).
  const motifBlocage = peutDemander && s === 'BROUILLON'
    ? blocageDemande === 'aucun_valideur' ? q.motifAucunValideur : blocageDemande === 'second_valideur_absent' ? q.motifSecondValideurAbsent : null
    : null
  const items: { cle: string; libelle: string; action: () => void }[] = [
    ...(demandable ? [{ cle: 'demander', libelle: q.demander, action: () => void demander() }] : []),
    ...(!ouvert ? [{ cle: 'signaler', libelle: q.signaler, action: () => { setOuvert(true); setMessage(null) } }] : []),
  ]

  // Menu ouvert : position mesurée (sous le déclencheur, au-dessus si la place manque), aligné à droite du déclencheur
  // puis borné aux deux bords du viewport (marge 8 px).
  useLayoutEffect(() => {
    if (!menu || !declencheur.current) return
    const r = declencheur.current.getBoundingClientRect()
    const largeur = menuRef.current?.offsetWidth || 192
    const left = Math.max(8, Math.min(r.right - largeur, window.innerWidth - largeur - 8))
    setPos(window.innerHeight - r.bottom < 160 && r.top > 160 ? { bottom: window.innerHeight - r.top + 4, left } : { top: r.bottom + 4, left })
  }, [menu])
  // Focus sur la 1re action une fois le menu positionné (un élément en `visibility: hidden` ne prend pas le focus) ;
  // clic hors du menu, défilement ou redimensionnement → fermeture.
  useEffect(() => {
    if (!menu || !pos) return
    if (!menuRef.current?.contains(document.activeElement)) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [menu, pos])
  useEffect(() => {
    if (!menu) return
    const dehors = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node) && !declencheur.current?.contains(e.target as Node)) fermerMenu(false)
    }
    const quitter = () => fermerMenu(false)
    document.addEventListener('mousedown', dehors)
    window.addEventListener('resize', quitter)
    window.addEventListener('scroll', quitter, true)
    return () => { document.removeEventListener('mousedown', dehors); window.removeEventListener('resize', quitter); window.removeEventListener('scroll', quitter, true) }
  }, [menu])
  useEffect(() => { if (ouvert) selectRef.current?.focus() }, [ouvert])

  function fermerMenu(rendreFocus: boolean) {
    setMenu(false); setPos(null)
    if (rendreFocus) declencheur.current?.focus()
  }
  function clavierMenu(e: React.KeyboardEvent) {
    const elts = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
    const i = elts.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'Escape') { e.preventDefault(); fermerMenu(true) }
    else if (e.key === 'Tab') fermerMenu(false)
    else if (e.key === 'ArrowDown') { e.preventDefault(); elts[(i + 1) % elts.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); elts[(i - 1 + elts.length) % elts.length]?.focus() }
    else if (e.key === 'Home') { e.preventDefault(); elts[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); elts[elts.length - 1]?.focus() }
  }

  async function envoyer(url: string, body: Record<string, unknown>, faits: { nouveau: string; existant: string }): Promise<boolean> {
    setBusy(true); setMessage(null)
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    setBusy(false)
    if (!r?.ok) {
      const code = d.error === 'not_found' ? 'cible_introuvable' : d.error
      // Codes métier (doubleValidation.erreurs), puis codes de garde d'API (t.apiErrors), puis message générique.
      setMessage({ ok: false, texte: (v.erreurs as Record<string, string>)[code] ?? (isApiErrorCode(code) ? t.apiErrors[code] : v.erreurs.echec) })
      return false
    }
    setMessage({ ok: true, texte: d.existante ? faits.existant : faits.nouveau })
    if (onChange) onChange(); else router.refresh()
    return true
  }

  async function demander() {
    // Demande créée ou déjà en attente : la ligne passe « En validation » sans attendre le rechargement (pas de renvoi).
    if (await envoyer('/api/qualite/validations', { cibleType, cibleId }, { nouveau: q.demandeEnvoyee, existant: q.demandeExistante })) setDemandeLocale(true)
  }
  async function signaler(e: React.FormEvent) {
    e.preventDefault()
    if (!motif) return
    const ok = await envoyer('/api/qualite/signalements', { cibleType, cibleId, motif, ...(commentaire.trim() ? { commentaire: commentaire.trim() } : {}) },
      { nouveau: q.signalementEnvoye, existant: q.signalementExistant })
    if (ok) { setOuvert(false); setMotif(''); setCommentaire('') }
  }

  const titreBadge = [titre, motifBlocage].filter(Boolean).join(' — ') || undefined
  return (
    <div role="group" aria-label={q.groupe} className="flex flex-wrap items-center gap-2 text-xs">
      <span className={`px-2 py-0.5 rounded-full font-medium ${COULEURS[s]}`} title={titreBadge}>{(q.statuts as Record<string, string>)[s]}</span>
      {contestee && <span className="px-2 py-0.5 rounded-full font-medium bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">{q.contestee}</span>}
      {items.length > 0 && (
        <span className="relative inline-flex">
          <button ref={declencheur} type="button" disabled={busy} aria-label={q.actions} title={motifBlocage ?? q.actions}
            aria-haspopup="menu" aria-expanded={menu} aria-controls={menu ? `${ids}-menu` : undefined}
            aria-describedby={motifBlocage ? `${ids}-motif` : undefined}
            className="rounded p-0.5 text-gray-600 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-300 dark:hover:bg-gray-700"
            onClick={() => { if (menu) fermerMenu(false); else setMenu(true) }}
            onKeyDown={e => { if (e.key === 'ArrowDown' && !menu) { e.preventDefault(); setMenu(true) } }}>
            <MoreHorizontal size={16} aria-hidden="true" />
          </button>
          {motifBlocage && <span id={`${ids}-motif`} className="sr-only">{motifBlocage}</span>}
          {menu && typeof document !== 'undefined' && createPortal(
            <div ref={menuRef} id={`${ids}-menu`} role="menu" aria-label={q.actions} onKeyDown={clavierMenu}
              style={{ position: 'fixed', top: pos?.top, bottom: pos?.bottom, left: pos?.left ?? 8, visibility: pos ? 'visible' : 'hidden' }}
              className="z-50 min-w-[12rem] max-w-[calc(100vw-1rem)] rounded-md border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800">
              {items.map(it => (
                <button key={it.cle} type="button" role="menuitem" tabIndex={-1}
                  className="block w-full px-3 py-1.5 text-left text-xs text-gray-800 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none dark:text-gray-100 dark:hover:bg-gray-700 dark:focus:bg-gray-700"
                  onClick={() => { fermerMenu(true); it.action() }}>{it.libelle}</button>
              ))}
            </div>,
            document.body,
          )}
        </span>
      )}
      {ouvert && (
        // Audit UX C9 : largeur minimale et champs empilés, pour rester lisible dans une colonne étroite de tableau.
        <form onSubmit={e => void signaler(e)} className="flex w-full min-w-[16rem] max-w-md flex-col gap-2 rounded-md border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-800">
          <label className="text-gray-700 dark:text-gray-200">{q.motif}
            <select ref={selectRef} className="input mt-1 block w-full text-xs" required value={motif} onChange={e => setMotif(e.target.value)}>
              <option value="">{q.choisirMotif}</option>
              {MOTIFS_REVUE.map(m => <option key={m} value={m}>{(v.motifsSignalement as Record<string, string>)[m]}</option>)}
            </select>
          </label>
          <label className="text-gray-700 dark:text-gray-200">{q.commentaire}
            <input className="input mt-1 block w-full text-xs" maxLength={MAX_MOTIF} value={commentaire} onChange={e => setCommentaire(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary text-xs" disabled={busy || !motif}>{q.envoyer}</button>
            <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => { setOuvert(false); setMotif(''); setCommentaire('') }}>{q.annuler}</button>
          </div>
        </form>
      )}
      {message && <p role={message.ok ? 'status' : 'alert'} className={`w-full ${message.ok ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>{message.texte}</p>}
    </div>
  )
}
