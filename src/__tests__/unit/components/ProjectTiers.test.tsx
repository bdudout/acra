import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, beforeEach, vi } from 'vitest'
import ProjectTiers from '@/components/projet360/ProjectTiers'

vi.mock('@/lib/i18n/context', async () => { const { fr } = await import('@/lib/i18n/fr'); return { useTranslation: () => ({ t: fr }) } })
const fetchMock = vi.fn()
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })

describe('ProjectTiers', () => {
  it('propose les tiers existants et les enregistre sans passer par l’atelier EBIOS', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ noms: ['Prestataire déjà contractualisé'] }) })
    fetchMock.mockResolvedValueOnce({ ok: true })
    render(<ProjectTiers analyseId="p1" initial={[]} editable />)
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un tiers' }))
    const input = screen.getByLabelText('Nom du tiers 1') as HTMLInputElement
    // Pas de choix « prestataire / fournisseur / partenaire » : inutile pour un projet.
    expect(document.querySelector('select')).toBeNull()
    fireEvent.change(input, { target: { value: 'Prestataire déjà contractualisé' } })
    await waitFor(() => expect(document.querySelector('#project-known-tiers option')?.getAttribute('value')).toBe('Prestataire déjà contractualisé'))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les tiers' }))
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith('/api/analyses/p1/tiers', expect.objectContaining({ method: 'PUT' })))
  })

  const avecReponse = (rep: object) => fetchMock.mockImplementation(async (url: string) => (url === '/api/tiers/names' ? { ok: true, json: async () => ({ noms: [] }) } : rep))
  const initial = [{ id: 'p1', nom: 'Hébergeur', type: 'FOURNISSEUR' }]
  const envois = () => fetchMock.mock.calls.filter(c => c[0] === '/api/analyses/p1/tiers').map(c => c[1])

  it('envoie la révision connue puis celle rendue par le serveur, et remonte la liste enregistrée', async () => {
    avecReponse({ ok: true, status: 200, json: async () => ({ ok: true, revision: 8 }) })
    const onSaved = vi.fn()
    render(<ProjectTiers analyseId="p1" initial={initial} revision={7} editable onSaved={onSaved} />)
    fireEvent.change(screen.getByLabelText('Nom du tiers 1'), { target: { value: 'Hébergeur 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les tiers' }))
    await screen.findByText('Tiers enregistrés.')
    expect(envois()[0].headers['If-Match']).toBe('7')
    expect(onSaved).toHaveBeenCalledWith([{ ...initial[0], nom: 'Hébergeur 2' }], 8)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les tiers' }))
    await waitFor(() => expect(envois()).toHaveLength(2))
    expect(envois()[1].headers['If-Match']).toBe('8')
  })

  it('conflit (409) : message explicite, saisie gardée', async () => {
    avecReponse({ ok: false, status: 409, json: async () => ({ error: 'CONFLIT_EDITION', revision: 9 }) })
    const onSaved = vi.fn()
    render(<ProjectTiers analyseId="p1" initial={initial} revision={7} editable onSaved={onSaved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les tiers' }))
    expect((await screen.findByRole('status')).textContent).toMatch(/modifié par un autre utilisateur/)
    expect(onSaved).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Nom du tiers 1') as HTMLInputElement).value).toBe('Hébergeur')
  })
})
