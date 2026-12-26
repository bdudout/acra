import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import VoletDetail from '@/components/ui/VoletDetail'
import EnTetePage from '@/components/ui/EnTetePage'
import { fr } from '@/lib/i18n/fr'

function Page() {
  const [ouvert, setOuvert] = useState(false)
  return <><button onClick={() => setOuvert(true)}>Voir</button>{ouvert && <VoletDetail titre="Fournisseur A" sousTitre="Critique" pied={<button>Enregistrer</button>} onClose={() => setOuvert(false)}><input aria-label="Nom" /></VoletDetail>}</>
}

describe('VoletDetail', () => {
  it('dialogue modal nommé par son titre ; Échap et Fermer rendent le focus au déclencheur', () => {
    render(<Page />)
    const voir = screen.getByRole('button', { name: 'Voir' })
    for (const fermer of [() => fireEvent.keyDown(document.activeElement!, { key: 'Escape' }), () => fireEvent.click(screen.getByRole('button', { name: fr.close }))]) {
      voir.focus(); fireEvent.click(voir)
      const volet = screen.getByRole('dialog', { name: 'Fournisseur A' })
      expect(volet).toHaveAttribute('aria-modal', 'true')
      expect(volet.contains(document.activeElement)).toBe(true)
      expect(volet.className).toMatch(/w-full/)
      fermer()
      expect(screen.queryByRole('dialog')).toBeNull(); expect(voir).toHaveFocus()
    }
  })
})

describe('EnTetePage', () => {
  it('un seul h1, sous-titre et actions ; pas de zone d’actions vide', () => {
    const { rerender } = render(<EnTetePage titre="Analyses" sousTitre="9 analyses" actions={<button>Créer</button>} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Analyses' })).toBeInTheDocument()
    expect(screen.getByText('9 analyses')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Créer' }).parentElement!.className).toMatch(/flex-wrap/)
    rerender(<EnTetePage titre="Analyses" />)
    expect(document.querySelector('[data-actions]')).toBeNull()
  })
})
