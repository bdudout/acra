// @vitest-environment jsdom
// Refonte visuelle, enveloppe commune des ateliers (07, 82) : parcours nommé, onglets sans défilement, boutons dans le flux.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { fr } from '@/lib/i18n/fr'

function Fiche() {
  const [ouverte, setOuverte] = useState(false)
  return <FicheRepliable titre="Exemples" objet="Exemples" ouverte={ouverte} onBascule={() => setOuverte(o => !o)} onRetirer={() => {}}><input defaultValue="x" /></FicheRepliable>
}

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
import WorkshopProgress from '@/components/WorkshopProgress'
import PageScrollNavigation from '@/components/PageScrollNavigation'
import ZoneEdition from '@/components/workshops/ZoneEdition'
import { FicheRepliable, OngletsAtelier, sansPictogramme } from '@/components/workshops/CommunAteliers'

describe('parcours des cinq ateliers', () => {
  it('titres entiers, atelier actif nommé aussi sur mobile, ateliers verrouillés non atteignables', () => {
    const { container } = render(<WorkshopProgress analyseId="a1" current={2} completed={3} />)
    expect(container.querySelector('.truncate')).toBeNull()
    const liens = screen.getAllByRole('link')
    expect(liens).toHaveLength(5)
    expect(liens[1]).toHaveAttribute('aria-current', 'step')
    expect(liens[0]).toHaveAttribute('href', '/analyses/a1/atelier/1')
    expect(liens[3]).toHaveAttribute('aria-disabled', 'true')
    expect(container.querySelector('[data-atelier-actif]')).toHaveTextContent(`2. ${fr.ateliersMeta[1].titre}`)
  })
})

describe('onglets locaux', () => {
  it('passent à la ligne et annoncent l’onglet courant', () => {
    const onChange = vi.fn()
    render(<OngletsAtelier actif="a" onChange={onChange} onglets={[{ id: 'a', label: 'Un' }, { id: 'b', label: 'Deux' }]} />)
    const un = screen.getByRole('button', { name: 'Un' })
    expect(un).toHaveAttribute('aria-current', 'true')
    expect(un.parentElement).toHaveClass('flex-wrap')
    expect(un.parentElement).not.toHaveClass('overflow-x-auto')
    fireEvent.click(screen.getByRole('button', { name: 'Deux' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })
})

describe('fiche repliable', () => {
  it('garde son contenu monté et s’ouvre aussi en lecture seule', () => {
    render(<ZoneEdition editable={false}><Fiche /></ZoneEdition>)
    const bouton = screen.getByRole('button', { name: 'Exemples', expanded: false })
    expect(document.querySelector('input')).not.toBeNull()
    expect(document.querySelector('input')).not.toBeVisible()
    fireEvent.keyDown(bouton, { key: 'Enter' })
    expect(screen.getByRole('button', { name: 'Exemples', expanded: true })).toBeInTheDocument()
    expect(document.querySelector('input')).toBeVisible()
  })
  it('sansPictogramme retire l’emoji et les tirets de tête, pas le texte', () => {
    expect(sansPictogramme('⚠️ Événements redoutés : x')).toBe('Événements redoutés : x')
    expect(sansPictogramme('— Valeur métier associée —')).toBe('Valeur métier associée')
    expect(sansPictogramme('⚠️ ¡Añade primero!')).toBe('¡Añade primero!')
  })
})

describe('navigation haut / bas', () => {
  const labels = { group: 'Navigation', top: 'Haut', bottom: 'Bas' }
  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 1800 })
    window.scrollTo = vi.fn()
  })
  it('n’est flottante que sur très grand écran', () => {
    render(<PageScrollNavigation {...labels} />)
    const classes = screen.getByRole('group', { name: 'Navigation' }).className.split(/\s+/)
    expect(classes).not.toContain('fixed')
    expect(classes).toContain('xl:fixed')
  })
  it('en début de page : « bas » seul, dans le flux, absent sur grand écran', () => {
    render(<PageScrollNavigation {...labels} emplacement="debut" />)
    const groupe = screen.getByRole('group', { name: 'Navigation' })
    expect(groupe).toHaveClass('xl:hidden')
    expect(within(groupe).queryByRole('button', { name: 'Haut' })).toBeNull()
    fireEvent.click(within(groupe).getByRole('button', { name: 'Bas' }))
    expect(window.scrollTo).toHaveBeenCalled()
  })
})
