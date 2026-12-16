// @vitest-environment jsdom
// Recette 2026-12-16 (KO-2) : « Sauvegarder & Terminer » ne fait plus passer l'analyse « Terminée » sans approbation :
// il enregistre puis ramène sur la fiche, où l'analyste soumet pour approbation. Une analyse « Terminée » jamais
// approuvée (données antérieures) garde son bouton « Soumettre ».
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

const push = vi.fn()
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/5' }))
const fetchMock = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }))
vi.stubGlobal('fetch', fetchMock)
import Atelier5 from '@/components/workshops/Atelier5'
import AccessPanel from '@/components/AccessPanel'

beforeEach(() => { fetchMock.mockClear(); push.mockClear() })

// Statuts demandés à l'analyse elle-même (PATCH /api/analyses/an1), hors sauvegarde de l'atelier.
const statutsDemandes = () => (fetchMock.mock.calls as unknown as [string, RequestInit | undefined][])
  .filter(([url, init]) => url === '/api/analyses/an1' && init?.method === 'PATCH')
  .map(([, init]) => (JSON.parse(String(init?.body ?? '{}')) as { statut?: string }).statut)
  .filter(Boolean)

describe('Atelier 5 — fin d\'atelier (KO-2)', () => {
  it('« Sauvegarder & Terminer » n\'envoie jamais statut TERMINE et ramène sur la fiche', async () => {
    render(<Atelier5 analyseId="an1" analyse={{ nom: 'RCA', secteur: '' }} initialData={{ risques: [], mesures: [] }} initialTab="synthese" />)
    fireEvent.click(screen.getByRole('button', { name: fr.workshop.saveDone }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/analyses/an1'))
    expect(statutsDemandes()).toEqual([])
  })
})

describe('AccessPanel — analyse TERMINE non approuvée (KO-2)', () => {
  const base = {
    analyseId: 'a1', ownerId: 'auteur', currentUserId: 'auteur', currentUserRole: 'ANALYSTE' as const,
    canManage: false, canSubmit: true, canApprove: false,
  }
  it('propose « Soumettre » si l\'analyse n\'a jamais été approuvée', () => {
    render(<AccessPanel {...base} statut="TERMINE" approuveLe={null} />)
    expect(screen.getByRole('button', { name: fr.access.submitBtn })).toBeTruthy()
  })
  it('ne le propose pas pour une analyse terminée après approbation', () => {
    render(<AccessPanel {...base} statut="TERMINE" approuveLe="2026-12-01T10:00:00.000Z" approbateurId="rssi" />)
    expect(screen.queryByRole('button', { name: fr.access.submitBtn })).toBeNull()
  })
})
