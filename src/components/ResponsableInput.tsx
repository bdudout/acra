'use client'

import { useEffect, useId, useState, type InputHTMLAttributes } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'> & {
  value: string
  onChange: (v: string) => void
  /** Autres propositions (responsables déjà saisis). */
  suggestions?: readonly string[]
}

/**
 * Responsable d'une action : texte libre, avec les membres proposés au format « Nom <email> ». Seule l'adresse relie
 * l'action à un compte (lib/porteur). Les membres viennent de la recherche déjà ouverte à toute personne connectée, bornée
 * à son périmètre (/api/users/search), elle-même comprise (`moi=1`) ; si elle échoue, le champ reste un simple texte.
 */
export default function ResponsableInput({ value, onChange, suggestions = [], ...champ }: Props) {
  const listId = useId()
  const [membres, setMembres] = useState<string[]>([])
  const [saisi, setSaisi] = useState(false) // aucune recherche avant une frappe
  const q = value.trim()

  useEffect(() => {
    if (!saisi || q.length < 2 || q.includes('<')) return
    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}&moi=1`, { signal: ctrl.signal })
        const d = res.ok ? ((await res.json()) as { users?: { name: string | null; email: string }[] }) : null
        setMembres((d?.users ?? []).map(u => (u.name?.trim() ? `${u.name.trim()} <${u.email}>` : u.email)))
      } catch { /* texte libre */ }
    }, 250)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [q, saisi])

  return (
    <>
      <input {...champ} value={value} onChange={e => { setSaisi(true); onChange(e.target.value) }} list={listId} />
      <datalist id={listId}>{[...new Set([...membres, ...suggestions])].map(s => <option key={s} value={s} />)}</datalist>
    </>
  )
}
