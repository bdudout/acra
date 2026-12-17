'use client'

// ─── Interrupteur accessible ────────────────────────────────────────────────
// Vrai bouton role="switch" : focusable, nommé (aria-label), état annoncé (aria-checked),
// activable par Espace et Entrée, anneau de focus visible (WCAG 2.1.1, 2.4.7, 4.1.2).
// Placé dans un <label> avec son texte, un clic sur le libellé bascule une seule fois
// (le bouton est le contrôle étiquetable du label).
// Pastille en bg-[white] : globals.css assombrit .bg-white en mode sombre.
// `disabled` garde le bouton focalisable (aria-disabled) mais ignore la bascule.

type Taille = 'sm' | 'md' | 'lg'

const PISTE: Record<Taille, string> = { sm: 'w-9 h-5', md: 'w-10 h-6', lg: 'w-11 h-6' }
const PASTILLE: Record<Taille, string> = { sm: 'top-0.5', md: 'top-1', lg: 'top-1' }
const POSITION: Record<Taille, [string, string]> = {
  sm: ['translate-x-4', 'translate-x-0.5'],
  md: ['translate-x-5', 'translate-x-1'],
  lg: ['translate-x-6', 'translate-x-1'],
}

interface SwitchProps {
  checked: boolean
  onToggle: () => void
  /** Nom accessible (libellé déjà traduit). */
  label: string
  disabled?: boolean
  size?: Taille
  className?: string
}

export default function Switch({ checked, onToggle, label, disabled = false, size = 'md', className = '' }: SwitchProps) {
  const [on, off] = POSITION[size]
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled || undefined}
      onClick={() => { if (!disabled) onToggle() }}
      className={`relative ${PISTE[size]} rounded-full transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-ebios-500 focus-visible:ring-offset-2 ${
        checked ? 'bg-ebios-500' : 'bg-gray-500 dark:bg-gray-400'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${className}`}
    >
      <span aria-hidden="true" className={`absolute ${PASTILLE[size]} left-0 w-4 h-4 bg-[white] rounded-full shadow transition-transform ${checked ? on : off}`} />
    </button>
  )
}
