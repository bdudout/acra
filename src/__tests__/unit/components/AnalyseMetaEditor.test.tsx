import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AnalyseMetaEditor from '@/components/AnalyseMetaEditor'
import { fr } from '@/lib/i18n/fr'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('@/lib/i18n/use-ebios-data', () => ({ useEbiosData: () => ({ SECTEURS_ACTIVITE: ['Banque', 'Santé'] }) }))
vi.mock('@/components/SousSecteursPicker', () => ({ default: () => null }))
vi.mock('@/components/PatternsArchiPicker', () => ({ default: () => null }))

const fetchMock = vi.fn()
beforeEach(() => {
  refresh.mockReset()
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) })
  vi.stubGlobal('fetch', fetchMock)
})

function ouvrir() {
  render(<AnalyseMetaEditor analyseId="a1" nom="Paie" organisation="Org" secteur="Banque" sousSecteur={null} canEdit />)
  const declencheur = screen.getByRole('button', { name: fr.analysis.editMeta })
  declencheur.focus()
  fireEvent.click(declencheur)
  return { declencheur, boite: screen.getByRole('dialog', { name: fr.analysis.editMeta }) }
}

describe('AnalyseMetaEditor — fenêtre utilisable sur petit écran et au clavier', () => {
  it('borne la hauteur à l’écran ; les champs défilent, les boutons restent hors de la zone défilante', () => {
    const { boite } = ouvrir()
    expect(boite).toHaveAttribute('aria-modal', 'true')
    expect(boite.className).toMatch(/max-h-\[[^\]]*vh/)
    const zone = boite.querySelector('.overflow-y-auto')
    expect(zone).toContainElement(within(boite).getByDisplayValue('Paie'))
    expect(zone).not.toContainElement(within(boite).getByRole('button', { name: fr.save }))
  })

  it('place le focus sur le nom ; Échap ferme et rend le focus au déclencheur', () => {
    const { declencheur, boite } = ouvrir()
    expect(within(boite).getByDisplayValue('Paie')).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(declencheur).toHaveFocus()
  })

  it('Sauvegarder envoie toujours le formulaire', async () => {
    const { boite } = ouvrir()
    fireEvent.click(within(boite).getByRole('button', { name: fr.save }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(fetchMock).toHaveBeenCalledWith('/api/analyses/a1', expect.objectContaining({ method: 'PATCH' }))
  })

  it('ne rend rien sans droit de modification', () => {
    const { container } = render(<AnalyseMetaEditor analyseId="a1" nom="Paie" organisation="Org" secteur="Banque" sousSecteur={null} canEdit={false} />)
    expect(container).toBeEmptyDOMElement()
  })
})
