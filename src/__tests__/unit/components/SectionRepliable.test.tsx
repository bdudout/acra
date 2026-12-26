import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import SectionRepliable from '@/components/ui/SectionRepliable'

const bouton = () => screen.getByRole('button', { name: /Options/ })
afterEach(() => { window.location.hash = '' })

describe('SectionRepliable', () => {
  it('repliée : résumé visible, contenu monté mais masqué ; la saisie survit au repli', () => {
    render(<SectionRepliable titre="Options" resume="2 réglages"><input aria-label="Nom" /></SectionRepliable>)
    expect(bouton()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('2 réglages')).toBeVisible()
    expect(screen.getByLabelText('Nom')).not.toBeVisible()
    fireEvent.click(bouton())
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'gardé' } })
    fireEvent.click(bouton()); fireEvent.click(bouton())
    expect(screen.getByLabelText('Nom')).toHaveValue('gardé')
    expect(document.getElementById(bouton().getAttribute('aria-controls')!)).toContainElement(screen.getByLabelText('Nom'))
  })
  it('s’ouvre à la validation native d’un champ', () => {
    render(<form><SectionRepliable titre="Options"><input aria-label="Nom" required /></SectionRepliable></form>)
    act(() => { (document.querySelector('form') as HTMLFormElement).reportValidity() })
    expect(bouton()).toHaveAttribute('aria-expanded', 'true')
  })
  it('s’ouvre quand une erreur de champ apparaît, ou via la prop erreur', async () => {
    const vue = (e: boolean) => <SectionRepliable titre="Options"><input aria-label="Nom" aria-invalid={e || undefined} /></SectionRepliable>
    const { rerender, unmount } = render(vue(false))
    expect(bouton()).toHaveAttribute('aria-expanded', 'false')
    rerender(vue(true))
    await waitFor(() => expect(bouton()).toHaveAttribute('aria-expanded', 'true'))
    // La personne peut la replier malgré l'erreur : pas de réouverture en boucle.
    fireEvent.click(bouton()); expect(bouton()).toHaveAttribute('aria-expanded', 'false')
    unmount()
    const r = render(<SectionRepliable titre="Options" erreur={false}>x</SectionRepliable>)
    r.rerender(<SectionRepliable titre="Options" erreur>x</SectionRepliable>)
    expect(bouton()).toHaveAttribute('aria-expanded', 'true')
  })
  it('s’ouvre si l’ancre visée est dedans (chargement, changement, clic sur un lien)', () => {
    window.location.hash = '#cible'
    const { unmount } = render(<SectionRepliable titre="Options"><p id="cible">x</p></SectionRepliable>)
    expect(bouton()).toHaveAttribute('aria-expanded', 'true')
    unmount(); window.location.hash = ''
    render(<><a href="#cible">Aller</a><SectionRepliable titre="Options"><p id="cible">x</p></SectionRepliable></>)
    expect(bouton()).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('link', { name: 'Aller' }))
    expect(bouton()).toHaveAttribute('aria-expanded', 'true')
  })
})
