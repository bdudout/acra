// @vitest-environment jsdom
// Recette 2026-12-16 (v2-couloir-1, amélioration) : en lecture seule, l'atelier 4 gardait un bouton
// « Sauvegarder & Continuer » désactivé ; comme aux autres ateliers, la navigation reste possible (consultation).
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

const push = vi.fn()
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/4' }))
const fetchMock = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }))
vi.stubGlobal('fetch', fetchMock)
import Atelier4 from '@/components/workshops/Atelier4'

describe('Atelier 4 en lecture seule', () => {
  it('aucun bouton « Sauvegarder & Continuer » inerte ; « Atelier suivant » navigue sans écrire', () => {
    render(<Atelier4 analyseId="an1" editable={false} analyse={{ revisionAtelier4: 0, scenariosStrategiques: [] }} initialData={{ scenariosOperationnels: [] }} />)
    expect(screen.queryByRole('button', { name: fr.workshop.saveNext })).toBeNull()
    const suivant = screen.getByRole('button', { name: fr.workshop.nextReadOnly })
    expect(suivant.getAttribute('aria-disabled')).not.toBe('true')
    fireEvent.click(suivant)
    expect(push).toHaveBeenCalledWith('/analyses/an1/atelier/5')
    expect(fetchMock.mock.calls.some(c => (c as unknown[])[1] && ((c as unknown[])[1] as RequestInit).method === 'POST')).toBe(false)
  })
  it('en édition, le bouton « Sauvegarder & Continuer » reste présent', () => {
    render(<Atelier4 analyseId="an1" editable analyse={{ revisionAtelier4: 0, scenariosStrategiques: [] }} initialData={{ scenariosOperationnels: [] }} />)
    expect(screen.getByRole('button', { name: fr.workshop.saveNext })).toBeTruthy()
  })
})
