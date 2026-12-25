// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15) — incidents :
// C3 : « Que s'est-il passé ? », « Précisions », « Processus » et « Entité » ont un vrai libellé (pas un placeholder) ;
// A4 : sans aucun incident, les exports et le rapprochement comptable sont masqués ; en-têtes DORA et Notifications en
// casse normale comme les autres colonnes.
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import IncidentsManager from '@/components/IncidentsManager'
import { resolveIncidentsConfig } from '@/lib/incidents-config'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => '/incidents' }))

const cfg = resolveIncidentsConfig({ regimes: [], seuilGrandePerte: 5000 })
const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
const synthese = (total: number) => ({ total, aQualifier: 0, perteNetteTotale: 0, entiteFrequente: '', valeurs: { category: [], process: [], risque: [], statut: [] } })
let total = 0
beforeEach(() => {
  total = 0
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (url.startsWith('/api/incidents?') && !url.includes('vue=') && !init?.method) return ok({ incidents: [], active: true, config: cfg, pagination: { page: 1, taille: 50, total, pages: 1 }, synthese: synthese(total) })
    if (url === '/api/taxonomie') return ok({ taxonomie: [] })
    if (url === '/api/processus') return ok({ processus: [] })
    return ok({ incidents: [], risks: [], suggestions: [] })
  }))
})

describe('Incidents — déclaration (C3)', () => {
  it('les champs de la déclaration ont un libellé associé (label for/id)', async () => {
    render(<IncidentsManager canQualify canConfigure />)
    fireEvent.click(await screen.findByRole('button', { name: fr.incidents.declareBtn }))
    for (const nom of [fr.incidents.intitulePlaceholder, fr.incidents.descriptionPlaceholder, fr.a11y.process, fr.a11y.entity]) {
      const champ = screen.getByLabelText(nom)
      expect(champ.id, nom).not.toBe('')
      expect(document.querySelector(`label[for="${champ.id}"]`)?.textContent, nom).toContain(nom)
    }
  })
})

describe('Incidents — liste vide (A4)', () => {
  it('0 incident : exports et rapprochement masqués, import conservé pour démarrer', async () => {
    render(<IncidentsManager canQualify canConfigure />)
    await screen.findByRole('button', { name: fr.incidents.declareBtn })
    await screen.findByText(fr.incidents.empty)
    expect(screen.queryByRole('button', { name: fr.nav.exporter })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.filtres.csv })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.filtres.xlsx })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.incidents.doraExportIts })).toBeNull()
    expect(screen.queryByLabelText(fr.incidents.l1b.rapproBtn)).toBeNull()
    expect(screen.getByLabelText(fr.incidents.l1b.importBtn)).toBeTruthy()
  })
  it('au moins un incident : les exports sont proposés', async () => {
    total = 3
    render(<IncidentsManager canQualify canConfigure />)
    // Refonte : exports regroupés dans le menu « Exporter ».
    fireEvent.click(await screen.findByRole('button', { name: fr.nav.exporter }))
    expect((await screen.findAllByRole('menuitem')).some(m => m.textContent?.includes(fr.filtres.csv))).toBe(true)
    expect(screen.getByLabelText(fr.incidents.l1b.rapproBtn)).toBeTruthy()
  })
  it('les en-têtes DORA et Notifications sont en casse normale', async () => {
    render(<IncidentsManager canQualify canConfigure />)
    const dora = await screen.findByRole('columnheader', { name: fr.incidents.colDora })
    expect(dora.className).toContain('normal-case')
    expect(screen.getByRole('columnheader', { name: fr.incidents.colNotifs }).className).toContain('normal-case')
  })
})
