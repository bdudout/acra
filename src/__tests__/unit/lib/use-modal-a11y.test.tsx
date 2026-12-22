/**
 * use-modal-a11y.test.tsx — comportement accessible commun des boîtes de dialogue (audit UX 2026-12-15, B2).
 * WCAG 2.1.2 / 2.4.3 : focus initial dans la boîte, Tab / Maj+Tab bouclent, Échap ferme la boîte du dessus,
 * focus rendu au déclencheur. Mode non modal (panneau en ligne) : Échap ferme si le focus y est, pas de piège.
 */
import { describe, it, expect } from 'vitest'
import { useRef, useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useModalA11y } from '@/lib/use-modal-a11y'

function Boite({ label, onClose, modal = true, focusDernier = false, children }: { label: string; onClose: () => void; modal?: boolean; focusDernier?: boolean; children?: React.ReactNode }) {
  const dernier = useRef<HTMLButtonElement>(null)
  const { dialogProps } = useModalA11y<HTMLDivElement>({ onClose, modal, initialFocus: focusDernier ? dernier : undefined })
  return (
    <div {...dialogProps} aria-label={label}>
      <button type="button">{`${label} premier`}</button>
      <input aria-label={`${label} champ`} />
      <button type="button" disabled>{`${label} inactif`}</button>
      <button type="button" ref={dernier} onClick={onClose}>{`${label} fermer`}</button>
      {children}
    </div>
  )
}

function Banc({ modal = true, focusDernier = false, imbriquee = false }: { modal?: boolean; focusDernier?: boolean; imbriquee?: boolean }) {
  const [open, setOpen] = useState(false)
  const [sous, setSous] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Ouvrir</button>
      <button type="button">Derrière</button>
      {open && (
        <Boite label="A" modal={modal} focusDernier={focusDernier} onClose={() => setOpen(false)}>
          {imbriquee && <button type="button" onClick={() => setSous(true)}>Sous-boîte</button>}
          {sous && <Boite label="B" onClose={() => setSous(false)} />}
        </Boite>
      )}
    </>
  )
}

describe('useModalA11y — boîte modale', () => {
  it('expose role="dialog" + aria-modal et place le focus sur le premier élément actif', async () => {
    const user = userEvent.setup()
    render(<Banc />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    const dlg = screen.getByRole('dialog', { name: 'A' })
    expect(dlg).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('button', { name: 'A premier' })).toHaveFocus()
  })

  it('respecte le focus initial demandé', async () => {
    const user = userEvent.setup()
    render(<Banc focusDernier />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    expect(screen.getByRole('button', { name: 'A fermer' })).toHaveFocus()
  })

  it('piège le focus : Tab et Maj+Tab bouclent dans la boîte (éléments désactivés ignorés)', async () => {
    const user = userEvent.setup()
    render(<Banc />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await user.tab()
    expect(screen.getByRole('textbox', { name: 'A champ' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'A fermer' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'A premier' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'A fermer' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Derrière' })).not.toHaveFocus()
  })

  it('Échap ferme la boîte et rend le focus au déclencheur', async () => {
    const user = userEvent.setup()
    render(<Banc />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ouvrir' })).toHaveFocus()
  })

  it('fermeture par un bouton interne : le focus revient aussi au déclencheur', async () => {
    const user = userEvent.setup()
    render(<Banc />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await user.click(screen.getByRole('button', { name: 'A fermer' }))
    expect(screen.getByRole('button', { name: 'Ouvrir' })).toHaveFocus()
  })

  it('boîtes imbriquées : Échap ne ferme que celle du dessus, le focus revient dans la première', async () => {
    const user = userEvent.setup()
    render(<Banc imbriquee />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await user.click(screen.getByRole('button', { name: 'Sous-boîte' }))
    expect(screen.getByRole('button', { name: 'B premier' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'B' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'A' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sous-boîte' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ouvrir' })).toHaveFocus()
  })
})

describe('useModalA11y — panneau non modal (en ligne)', () => {
  it('pas d’aria-modal, focus initial dans le panneau, Tab peut en sortir', async () => {
    const user = userEvent.setup()
    render(<><Banc modal={false} /><button type="button">Après</button></>)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    expect(screen.getByRole('dialog', { name: 'A' })).not.toHaveAttribute('aria-modal')
    expect(screen.getByRole('button', { name: 'A premier' })).toHaveFocus()
    await user.tab(); await user.tab(); await user.tab()
    expect(screen.getByRole('button', { name: 'Après' })).toHaveFocus()
  })

  it('Échap ferme le panneau seulement si le focus y est, puis rend le focus au déclencheur', async () => {
    const user = userEvent.setup()
    render(<Banc modal={false} />)
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await user.click(screen.getByRole('button', { name: 'Derrière' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'A' })).toBeInTheDocument()
    await user.click(screen.getByRole('textbox', { name: 'A champ' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ouvrir' })).toHaveFocus()
  })
})
