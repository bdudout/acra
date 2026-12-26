// Refonte 2026-12 (vue 05) : tous les champs du formulaire présents ; thèmes d'architecture et compléments repliables sans perte
// de saisie ; une erreur rouvre la section ; bouton sans pictogramme.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const routeur = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => '/', useSearchParams: () => new URLSearchParams(), useRouter: () => routeur }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
import NewAnalysePage from '@/app/analyses/new/page'

const n = fr.newAnalysis
const reponses: Record<string, unknown> = {
  '/api/projets': { projets: [{ id: 'p1', nom: 'Agence sans guichet', description: 'Nouveau format' }] },
  '/api/methodes': { available: ['EBIOS_RM', 'ISO_27005'], default: 'EBIOS_RM' },
  '/api/analyses/socles': { socles: [{ id: 's1', nom: 'Socle groupe' }] },
}
const envois: Record<string, unknown>[] = []
beforeEach(() => {
  envois.length = 0; routeur.back.mockReset(); routeur.push.mockReset()
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { envois.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ analyse: { id: 'n1' } })) }
    return new Response(JSON.stringify(reponses[url] ?? {}))
  }))
})
afterEach(() => vi.unstubAllGlobals())
const section = (nom: string | RegExp) => screen.getByRole('button', { name: nom, expanded: undefined })
const champ = (id: string) => document.getElementById(id) as HTMLInputElement
const remplir = () => {
  fireEvent.change(champ('analyse-nom'), { target: { value: 'Test' } })
  fireEvent.change(champ('analyse-organisation'), { target: { value: 'Org' } })
  const s = document.querySelector<HTMLSelectElement>('#analyse-secteur')!
  fireEvent.change(s, { target: { value: s.options[1].value } })
}

describe('nouvelle analyse — contenu conservé', () => {
  it('tous les champs sont montés, repliés ou non ; annuler et démarrer', async () => {
    render(<NewAnalysePage />)
    await waitFor(() => expect(champ('projet-source')).toBeTruthy())
    await waitFor(() => expect(champ('analyse-methode')).toBeTruthy())
    await waitFor(() => expect(champ('analyse-socle')).toBeTruthy())
    for (const id of ['analyse-nom', 'analyse-organisation', 'analyse-secteur', 'analyse-tags', 'analyse-mention', 'analyse-description']) expect(champ(id), id).toBeTruthy()
    expect(document.querySelectorAll('[data-pattern-code]')).toHaveLength(25)
    expect(screen.getAllByRole('group', { name: /\?/ }).length).toBeGreaterThan(5) // questions de qualification visibles d'emblée
    expect(screen.getByRole('button', { name: "Démarrer l'analyse" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: n.cancelBtn }))
    expect(routeur.back).toHaveBeenCalled()
  })
  it('« SI standard » visible sans déplier (repli conseillé quand rien ne s’applique)', () => {
    render(<NewAnalysePage />)
    expect(document.querySelector('[data-pattern-code="SI_STANDARD"]')).toBeVisible()
  })
})

describe('nouvelle analyse — sections repliables', () => {
  it('la saisie d’une section repliée est conservée et envoyée', async () => {
    render(<NewAnalysePage />)
    const complements = section(new RegExp(n.sectionComplements))
    expect(complements).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(complements)
    fireEvent.change(champ('analyse-description'), { target: { value: 'Contexte' } })
    fireEvent.change(champ('analyse-tags'), { target: { value: 'paie, 2026' } })
    fireEvent.click(complements)
    expect(complements).toHaveAttribute('aria-expanded', 'false')
    remplir()
    fireEvent.click(document.querySelector('[data-pattern-code="DMZ"]')!)
    fireEvent.submit(document.querySelector('form')!)
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toMatchObject({ nom: 'Test', description: 'Contexte', tags: ['paie', '2026'], patternsArchi: ['DMZ'], mentionProtection: 'NON_PROTEGEE' })
  })
  it('un thème replié annonce les choix faits', () => {
    render(<NewAnalysePage />)
    const theme = section('Exposition et zones de sécurité')
    fireEvent.click(document.querySelector('[data-pattern-code="DMZ"]')!)
    if (theme.getAttribute('aria-expanded') === 'true') fireEvent.click(theme)
    expect(document.querySelector('[data-pattern-code="DMZ"]')).not.toBeVisible()
    expect(theme.closest('section')).toHaveTextContent('Zone démilitarisée (DMZ)')
  })
  it('aucun choix : l’erreur rouvre un thème replié et le focus va sur une case visible', async () => {
    render(<NewAnalysePage />)
    for (const b of screen.getAllByRole('button', { expanded: true })) if (b.closest('fieldset')) fireEvent.click(b)
    remplir()
    fireEvent.submit(document.querySelector('form')!)
    expect(await screen.findByRole('alert')).toHaveTextContent(fr.patternsArchi.required)
    expect(document.activeElement).toHaveAttribute('data-pattern-code')
    expect(document.activeElement).toBeVisible()
    expect(envois).toHaveLength(0)
  })
})
