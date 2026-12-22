// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15) :
// C8 : Registre TIC — titre au terme officiel DORA (« registre d'informations »), « Complétude » sans 100 % trompeur pour un
//      registre vide, repère visuel (*) sur les champs obligatoires ;
// A2 : champ Pays — exemple « ex. FR » au lieu d'un « FR » qu'on prend pour une valeur saisie ;
// A1 : fusion de tiers — doublon détecté pré-sélectionné comme cible, raison « nom équivalent ».
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RegistreTicManager from '@/components/RegistreTicManager'
import TierIdentityPanel from '@/components/TierIdentityPanel'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

const ok = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body } as Response)
const registreVide = {
  active: true, canManage: true, completude: { total: 0, complets: 0, incomplets: 0, taux: 1 },
  synthese: { arrangements: 0, prestataires: 0, critiques: 0, sousTraitance: 0, concentrationTop: null, expirentBientot: 0 },
  tiersOptions: [], arrangements: [],
}

describe('Registre TIC (C8, A2)', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn(() => ok(registreVide))) })

  it('titre « Registre d’informations » (terme DORA, art. 28 § 3)', async () => {
    render(<RegistreTicManager canManage />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Registre d’informations')
  })
  it('registre vide : la complétude n’affiche pas 100 %', async () => {
    render(<RegistreTicManager canManage />)
    const libelle = await screen.findByText(fr.registreTic.kpi.completude)
    expect(libelle.previousElementSibling?.textContent).toBe('—')
    expect(screen.queryByText('100%')).toBeNull()
  })
  it('champs obligatoires marqués « * » avec légende ; pays avec un exemple « ex. FR »', async () => {
    render(<RegistreTicManager canManage />)
    fireEvent.click(await screen.findByRole('button', { name: /Ajouter un accord/ }))
    const requis = screen.getAllByRole('textbox').filter(el => (el as HTMLInputElement).required)
    expect(requis.length).toBe(2)
    for (const champ of requis) expect(champ.closest('label')?.querySelector('[aria-hidden="true"]')?.textContent).toContain('*')
    expect(screen.getByText(fr.registreTic.champObligatoire, { exact: false })).toBeTruthy()
    expect(screen.queryAllByPlaceholderText('FR')).toHaveLength(0)
    expect(screen.getAllByPlaceholderText(fr.tierIdentity.formCountryPh).length).toBeGreaterThan(0)
  })
})

describe('Fusion de tiers (A1, A2)', () => {
  const tier = (id: string, nom: string) => ({ id, nom, lei: null, pays: null, analysesCount: 0, arrangements: [], coverage: 'UNUSED' })
  let urls: string[] = []
  beforeEach(() => {
    urls = []
    vi.stubGlobal('fetch', vi.fn((u: string) => {
      urls.push(String(u))
      if (String(u).startsWith('/api/tier-registry/merge')) return ok({ ok: true, counts: { arrangements: 1, parties: 0, services: 0, usages: 0 } })
      if (String(u) === '/api/tier-registry') return ok({ active: true, canManage: true, orgId: 'o1', tiers: [tier('t1', 'e2e ACME Cloud SAS'), tier('t2', 'Autre'), tier('t3', 'e2e Acme Cloud')], unlinkedArrangements: [], proposals: [] })
      return ok({ services: [] })
    }))
  })

  it('le doublon détecté est pré-sélectionné comme cible, avec l’aperçu de ce qui sera déplacé', async () => {
    render(<TierIdentityPanel />)
    fireEvent.click(await screen.findByRole('button', { name: `${fr.tierIdentity.merge} — e2e ACME Cloud SAS` }))
    const cible = screen.getByLabelText(fr.tierIdentity.mergeInto) as HTMLSelectElement
    expect(cible.value).toBe('t3')
    await waitFor(() => expect(urls.some(u => u.includes('sourceId=t1') && u.includes('targetId=t3'))).toBe(true))
  })
  it('raison du rapprochement par le nom : « nom équivalent » ; pays avec exemple', async () => {
    expect(fr.tierIdentity.reasons.NAME).toBe('nom équivalent')
    render(<TierIdentityPanel />)
    await screen.findByRole('button', { name: `${fr.tierIdentity.merge} — Autre` })
    expect(screen.getByLabelText(fr.tierIdentity.formCountry)).toHaveAttribute('placeholder', fr.tierIdentity.formCountryPh)
  })
})
