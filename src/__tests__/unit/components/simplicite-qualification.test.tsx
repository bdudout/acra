// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15, C4) : qualification d'analyse.
// Mise en avant (bloc « Qualifiez votre analyse… ») : le panneau ne répète ni son titre ni son introduction ;
// boutons Oui/Non avec aria-pressed ; bloc replié par défaut une fois la qualification faite.
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import QualificationPanel from '@/components/QualificationPanel'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ proposals: [] }) })))

describe('QualificationPanel (C4)', () => {
  it('mise en avant : sans titre ni introduction répétés', () => {
    render(<QualificationPanel analyseId="a" initial={{}} defaultOpen sansEnTete />)
    expect(screen.queryByText(fr.qualification.title)).toBeNull()
    expect(screen.queryByText(fr.qualification.intro)).toBeNull()
  })
  it('hors mise en avant : titre présent', () => {
    render(<QualificationPanel analyseId="a" initial={{}} defaultOpen />)
    expect(screen.getByRole('heading', { name: fr.qualification.title })).toBeTruthy()
  })
  it('boutons Oui/Non : aria-pressed reflète le choix', () => {
    render(<QualificationPanel analyseId="a" initial={{}} defaultOpen sansEnTete />)
    const oui = screen.getAllByRole('button', { name: fr.qualification.yes })[0]
    expect(oui).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(oui)
    expect(oui).toHaveAttribute('aria-pressed', 'true')
  })
  it('qualification déjà faite (hors mise en avant) : repliée par défaut', () => {
    render(<QualificationPanel analyseId="a" initial={{ expositionInternet: true }} />)
    expect(screen.getByRole('button', { name: fr.qualification.edit })).toBeTruthy()
    expect(screen.queryAllByRole('button', { name: fr.qualification.yes })).toHaveLength(0)
  })
})
