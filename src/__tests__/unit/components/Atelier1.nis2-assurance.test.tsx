// @vitest-environment jsdom
// Assurance : absente des annexes de NIS2 → pas de statut « essentielle » suggéré, renvoi vers DORA.
import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/1' }))
vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })))
import Atelier1 from '@/components/workshops/Atelier1'

const ouvrir = (sousSecteurs: string[]) => {
  render(<Atelier1 analyseId="an1" analyse={{ revisionAtelier1: 0, secteur: 'Banque / Finance', sousSecteurs }} initialData={{}} />)
  fireEvent.click(screen.getByRole('button', { name: new RegExp(fr.workshop.a1.tabSocle) }))
}
it('assurance : renvoi DORA, sans statut NIS2', () => {
  ouvrir(['banque-assurance'])
  expect(screen.getByText(fr.workshop.a1.nis2AssuranceDora)).toBeInTheDocument()
  expect(screen.queryByText(new RegExp(fr.workshop.a1.nis2SuggestTitle))).toBeNull()
})
it('banque : suggestion NIS2 inchangée', () => {
  ouvrir(['banque-detail'])
  expect(screen.getByText(new RegExp(fr.workshop.a1.nis2SuggestTitle))).toBeInTheDocument()
  expect(screen.queryByText(fr.workshop.a1.nis2AssuranceDora)).toBeNull()
})
