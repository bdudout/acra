// @vitest-environment jsdom
// Issue #297 : la description d'une valeur métier (et d'un bien support) est une zone de texte sur plusieurs
// lignes, sur toute la largeur de la fiche — un texte long reste lisible.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/1' }))
vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })))
import Atelier1 from '@/components/workshops/Atelier1'

describe('Atelier 1 — description longue (#297)', () => {
  it('valeur métier : zone de texte multiligne, pleine largeur, avec le texte complet', () => {
    const longue = 'Une description longue '.repeat(10).trim()
    render(<Atelier1 analyseId="an1" analyse={{ revisionAtelier1: 0 }} initialData={{ valeursMetier: [{ id: 'v1', nom: 'Paie', type: 'PROCESSUS', description: longue, responsable: '' }] }} />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`2\\. ${fr.workshop.a1.tabVM}`) }))
    const champ = document.getElementById('vm-desc-v1') as HTMLElement
    expect(champ.tagName).toBe('TEXTAREA')
    expect((champ as HTMLTextAreaElement).value).toBe(longue)
    expect(champ.parentElement?.className).toContain('sm:col-span-3')
  })
  it('bien support : zone de texte multiligne, pleine largeur, nommée', () => {
    render(<Atelier1 analyseId="an1" analyse={{ revisionAtelier1: 0 }} initialData={{ biensSupports: [{ id: 'b1', nom: 'Serveur', type: 'MATERIEL', description: 'Texte' }] }} />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`3\\. ${fr.workshop.a1.tabBS}`) }))
    const champ = screen.getByRole('textbox', { name: fr.workshop.descLabel })
    expect(champ.tagName).toBe('TEXTAREA')
    // Grille à deux colonnes : col-span-2 occupe toute la largeur.
    expect(champ.className).toContain('sm:col-span-2')
    expect(champ.parentElement!.className).toContain('sm:grid-cols-[2fr_1fr]')
  })
})
