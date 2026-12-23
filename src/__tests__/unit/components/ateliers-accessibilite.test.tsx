// @vitest-environment jsdom
// Audit UX 2026-12-23, n° 9 et 10 : aucun champ sans nom, aucun bouton contenant un autre contrôle dans les ateliers ;
// atelier 1 neuf à 0/5 même avec des référentiels cochés d'office.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { controlesSansNom } from '@/__tests__/helpers/controles-sans-nom'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/1' }))
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (u: string) => new Response(JSON.stringify(
    String(u).includes('organization-config') ? { referentielsActifs: [{ nom: 'DORA', actif: true }, { nom: 'Règles internes', actif: true }] } : {},
  ), { status: 200, headers: { 'content-type': 'application/json' } })))
})
import Atelier1 from '@/components/workshops/Atelier1'
import Atelier2 from '@/components/workshops/Atelier2'
import Atelier3 from '@/components/workshops/Atelier3'
import Atelier4 from '@/components/workshops/Atelier4'
import Atelier5 from '@/components/workshops/Atelier5'

const imbriques = (c: ParentNode) => [...c.querySelectorAll('button, [role=button]')]
  .filter(b => b.querySelector('button, input, select, textarea, a[href], [role=button]')).map(b => b.textContent)
const verifier = (c: ParentNode) => {
  expect(controlesSansNom(c)).toEqual([]); expect(imbriques(c)).toEqual([])
  // Un identifiant technique n'est pas un nom.
  expect([...c.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).filter(n => /^[a-z]+-[a-z]+-/.test(n!))).toEqual([])
}
const onglet = (nom: string) => fireEvent.click(screen.getAllByRole('button', { name: new RegExp(nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })[0])

describe('ateliers — noms et imbrication', () => {
  it('atelier 2 : en-tête dépliable, case et suppression distinctes', () => {
    const { container } = render(<Atelier2 analyseId="an1" analyse={{}} initialData={{ sourcesRisque: [{ id: 's1', nom: 'Crime', categorie: 'CRIME_ORGANISE', retenu: true, objectifsVises: [{ id: 'o1', objectif: 'Rançon', priorite: 'P1' }] }] }} />)
    verifier(container)
    const entete = screen.getByRole('button', { name: /Crime/, expanded: false })
    fireEvent.click(entete)
    expect(screen.getByRole('button', { name: /Crime/, expanded: true })).toBeTruthy()
    verifier(container)
  })
  it('atelier 3 : parties prenantes, scénarios et mesures', () => {
    const { container } = render(<Atelier3 analyseId="an1" analyse={{ sourcesRisque: [], evenementsRedoutes: [] }} initialData={{
      partiesPrenantes: [{ id: 'p1', nom: 'Hébergeur', type: 'FOURNISSEUR', cle: 'k1' }],
      scenariosStrategiques: [{ id: 's1', nom: 'Rebond', retenu: true, vraisemblance: 3, gravite: 3, mesuresEcosysteme: [{ id: 'm1', mesure: 'Clause', partiePrenante: 'Hébergeur', priorite: 'P1', statut: 'A_FAIRE' }] }],
    }} />)
    verifier(container)
    onglet(fr.workshop.a3.tabScen); verifier(container)
    fireEvent.click(screen.getByRole('button', { name: /Rebond/, expanded: false })); verifier(container)
    onglet(fr.workshop.a3.ecoMeasLabel); verifier(container)
  })
  it('atelier 4', () => {
    const { container } = render(<Atelier4 analyseId="an1" analyse={{ scenariosStrategiques: [] }} initialData={{ scenariosOperationnels: [{ id: 'o1', nom: 'Hameçonnage', vraisemblance: 2, gravite: 2, actionsElementaires: [] }] }} />)
    verifier(container)
    fireEvent.click(screen.getByRole('button', { name: /Hameçonnage/, expanded: false }))
    expect(screen.getByRole('button', { name: /Hameçonnage/, expanded: true })).toBeTruthy()
    verifier(container)
  })
  it('atelier 5 : dépliage possible aussi en lecture seule', () => {
    const { container } = render(<Atelier5 analyseId="an1" editable={false} analyse={{ nom: 'A', secteur: '' }} initialData={{ risques: [{ id: 'r1', nom: 'Fuite', gravite: 2, vraisemblance: 2, niveauRisque: 4, strategie: 'REDUIRE' }], mesures: [] }} />)
    verifier(container)
    fireEvent.keyDown(screen.getByRole('button', { name: /Fuite/, expanded: false }), { key: 'Enter' })
    expect(screen.getByRole('button', { name: /Fuite/, expanded: true })).toBeTruthy()
    verifier(container)
  })
})

describe('atelier 1 — avancement (n° 10)', () => {
  it('analyse neuve avec référentiels cochés d’office : 0/5, puis 1/5 après un choix de l’utilisateur', async () => {
    render(<Atelier1 analyseId="an1" analyse={{ secteur: 'Banque / Finance' }} initialData={null} />)
    onglet(fr.workshop.a1.tabSocle)
    await waitFor(() => expect(screen.getAllByRole('button', { name: /DORA/ }).some(b => b.textContent?.includes('✓'))).toBe(true))
    expect(screen.getByText(new RegExp(`^0/5 ${fr.workshop.a1.sectionsOf}`))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Règles internes/ }))
    expect(screen.getByText(new RegExp(`^1/5 ${fr.workshop.a1.sectionsOf}`))).toBeInTheDocument()
  })
})
