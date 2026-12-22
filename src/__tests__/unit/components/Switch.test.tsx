// KO-R8-1 (v2-rejeu-8) : interrupteur partagé, vrai bouton role="switch" (WCAG 2.1.1, 4.1.2).
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Switch from '@/components/Switch'

function Banc({ disabled = false, initial = false }: { disabled?: boolean; initial?: boolean }) {
  const [on, setOn] = useState(initial)
  return (
    <label>
      <Switch checked={on} onToggle={() => setOn(v => !v)} label="Exiger une majuscule" disabled={disabled} />
      <span>Exiger une majuscule</span>
    </label>
  )
}

describe('Switch', () => {
  it('bouton nommé, aria-checked suivi, focus visible, Espace et Entrée, clic sur le libellé = une seule bascule', async () => {
    const user = userEvent.setup()
    render(<Banc />)
    const sw = screen.getByRole('switch', { name: 'Exiger une majuscule' })
    expect(sw.tagName).toBe('BUTTON')
    expect(sw).toHaveAttribute('type', 'button')
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(sw.className).toMatch(/focus-visible:ring-2/)
    sw.focus()
    await user.keyboard(' ')
    expect(sw).toHaveAttribute('aria-checked', 'true')
    await user.keyboard('{Enter}')
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await user.click(screen.getByText('Exiger une majuscule', { selector: 'span' }))
    expect(sw).toHaveAttribute('aria-checked', 'true')
    await user.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'false')
  })

  it('désactivé : reste focalisable, annonce aria-disabled et ignore la bascule', async () => {
    const user = userEvent.setup()
    const onToggle = vi.fn()
    render(<Switch checked={false} onToggle={onToggle} label="MFA" disabled />)
    const sw = screen.getByRole('switch', { name: 'MFA' })
    expect(sw).toHaveAttribute('aria-disabled', 'true')
    sw.focus()
    expect(sw).toHaveFocus()
    await user.keyboard(' ')
    await user.click(sw)
    expect(onToggle).not.toHaveBeenCalled()
    expect(sw).toHaveAttribute('aria-checked', 'false')
  })
})
