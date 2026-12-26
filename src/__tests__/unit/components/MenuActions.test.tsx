import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import MenuActions from '@/components/ui/MenuActions'
import FenetreModale from '@/components/FenetreModale'

describe('MenuActions', () => {
  it('absent sans élément : les droits restent à l’appelant', () => {
    const { container } = render(<MenuActions libelle="Plus d’actions" actions={[false, null, undefined]}>{false}</MenuActions>)
    expect(container).toBeEmptyDOMElement()
  })
  it('ne rend que les éléments fournis, le danger en dernier et séparé', () => {
    render(<MenuActions libelle="Plus d’actions" actions={[{ libelle: 'Supprimer définitivement l’analyse', danger: true, onSelect: vi.fn() }, false, { libelle: 'Dupliquer', onSelect: vi.fn() }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Plus d’actions' }))
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Dupliquer', 'Supprimer définitivement l’analyse'])
    expect(screen.getByRole('separator')).toBeInTheDocument()
  })
  it('variante icône : nom accessible, pas de texte seul', () => {
    render(<MenuActions variante="icone" libelle="Actions — Analyse Alpha" actions={[{ libelle: 'Ouvrir', href: '/a' }]} />)
    const b = screen.getByRole('button', { name: 'Actions — Analyse Alpha' })
    fireEvent.click(b)
    expect(screen.getByRole('menuitem', { name: 'Ouvrir' })).toHaveAttribute('href', '/a')
  })
  it('clavier : flèches, Début, Fin, Échap rend le focus', () => {
    render(<MenuActions libelle="Exporter" actions={[{ libelle: 'PDF', href: '/p', download: true }, { libelle: 'Word', href: '/w', download: true }, { libelle: 'Indisponible', disabled: true, onSelect: vi.fn() }]} />)
    const b = screen.getByRole('button', { name: 'Exporter' })
    b.focus(); fireEvent.keyDown(b, { key: 'ArrowDown' })
    const [pdf, word] = screen.getAllByRole('menuitem')
    expect(pdf).toHaveFocus(); expect(pdf).toHaveAttribute('download')
    fireEvent.keyDown(pdf, { key: 'End' }); expect(word).toHaveFocus()
    fireEvent.keyDown(word, { key: 'ArrowDown' }); expect(pdf).toHaveFocus()
    fireEvent.keyDown(pdf, { key: 'End' }); fireEvent.keyDown(word, { key: 'Home' }); expect(pdf).toHaveFocus()
    fireEvent.keyDown(pdf, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull(); expect(b).toHaveFocus()
  })
  it('clic extérieur : ferme', () => {
    render(<MenuActions libelle="Exporter" actions={[{ libelle: 'PDF', href: '/p' }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })
  it('action : le focus revient au bouton avant l’appel (une modale ouverte ensuite le lui rendra), élément désactivé inerte', () => {
    const interdit = vi.fn(); let focus: Element | null = null
    render(<MenuActions libelle="Plus" actions={[{ libelle: 'Renommer', onSelect: () => { focus = document.activeElement } }, { libelle: 'Bloqué', disabled: true, onSelect: interdit }]} />)
    const b = screen.getByRole('button', { name: 'Plus' })
    fireEvent.click(b)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Bloqué' })); expect(interdit).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Renommer' }))
    expect(focus).toBe(b); expect(screen.queryByRole('menu')).toBeNull()
  })
  it('enfants personnalisés : gardent leur logique, deviennent des éléments de menu et restent montés à la fermeture', () => {
    const exporter = vi.fn()
    render(<MenuActions libelle="Exporter"><button type="button" onClick={exporter}>Excel</button><a href="/x" download>PDF</a></MenuActions>)
    const b = screen.getByRole('button', { name: 'Exporter' })
    b.focus(); fireEvent.keyDown(b, { key: 'ArrowDown' })
    const excel = within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Excel' })
    expect(excel).toHaveFocus()
    fireEvent.click(excel)
    expect(exporter).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).toBeNull(); expect(excel).toBeInTheDocument()
  })
  it('dans une modale : Échap ferme le menu, pas la modale', () => {
    const fermer = vi.fn()
    render(<FenetreModale titre="Boîte" onClose={fermer}><MenuActions libelle="Plus" actions={[{ libelle: 'A', onSelect: vi.fn() }]} /></FenetreModale>)
    fireEvent.click(screen.getByRole('button', { name: 'Plus' }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Plus' }), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull(); expect(fermer).not.toHaveBeenCalled()
  })
})
