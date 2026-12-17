// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15, C2 et A6) : formulaire « Nouveau risque » du registre.
// Libellés visibles associés aux champs, listes de cotation nommées sans « G »/« V », texte réglementaire de la famille TIC
// derrière une infobulle (i) accessible, titre de page aligné sur le menu.
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RegistreRisques from '@/components/RegistreRisques'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => '/registre' }))
vi.mock('@/components/SectorSuggestionsPanel', () => ({ default: () => null }))
vi.mock('@/components/RisquesViewTabs', () => ({ default: () => null }))

const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.startsWith('/api/risk-items?')) return ok({ active: true, risks: [], pagination: { page: 1, taille: 50, total: 0, pages: 1 }, synthese: { total: 0, entiteFrequente: null, valeurs: { category: [], process: [], statut: [] } } })
    if (url === '/api/taxonomie') return ok({ taxonomie: [] })
    if (url === '/api/processus') return ok({ processus: [] })
    return ok({ suggestions: [] })
  }))
})

async function ouvrir() {
  render(<RegistreRisques canEdit />)
  await screen.findByText(fr.registre.empty)
  fireEvent.click(screen.getByRole('button', { name: /Déclarer un risque/i }))
}

describe('Registre — formulaire « Nouveau risque » (C2)', () => {
  it('Intitulé, Catégorie, Processus et Entité ont un libellé visible associé (label for/id)', async () => {
    await ouvrir()
    for (const nom of [fr.registre.labelIntitule, fr.a11y.category, fr.a11y.process, fr.a11y.entity]) {
      const champ = screen.getByLabelText(nom)
      const label = document.querySelector(`label[for="${champ.id}"]`)
      expect(label?.textContent, nom).toContain(nom)
    }
  })

  it('les quatre listes de cotation sont nommées en clair, sans option « G » ni « V »', async () => {
    await ouvrir()
    for (const nom of ['Gravité (inhérent)', 'Vraisemblance (inhérent)', 'Gravité (résiduel)', 'Vraisemblance (résiduel)']) {
      const liste = screen.getByLabelText(nom) as HTMLSelectElement
      expect(document.querySelector(`label[for="${liste.id}"]`)).not.toBeNull()
      expect([...liste.options].map(o => o.textContent)).not.toContain('G')
      expect([...liste.options].map(o => o.textContent)).not.toContain('V')
    }
  })

  it('le texte juridique de la famille TIC est replié derrière une infobulle (i) accessible, texte inchangé', async () => {
    await ouvrir()
    expect(screen.queryByText(fr.registre.familleTic.hint)).toBeNull()
    const info = screen.getByRole('button', { name: fr.registre.familleTic.infoBtn })
    expect(info).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(info)
    expect(info).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(fr.registre.familleTic.hint)).toBeTruthy()
  })

  it('A6 : le titre de la page reprend le libellé du menu', async () => {
    render(<RegistreRisques canEdit={false} />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(fr.nav.registre)
  })
})
