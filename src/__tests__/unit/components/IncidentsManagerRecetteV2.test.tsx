// Recette 2026-12-16 (v2-couloir-1) : à 375 px, la barre d'outils de /incidents (Export LDC, Rapprocher, Configuration,
// + Déclarer) élargissait la page à 663 px ; le formulaire « Déclarer un incident » ne se fermait pas avec Échap.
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
vi.mock('@/components/AutocompleteInput', () => ({ default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <input value={value} onChange={e => onChange(e.target.value)} /> }))

const cfg = resolveIncidentsConfig({ regimes: [], seuilGrandePerte: 5000 })
const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (url.startsWith('/api/incidents?') && !url.includes('vue=') && !init?.method) return ok({ incidents: [], active: true, config: cfg })
    if (url === '/api/taxonomie') return ok({ taxonomie: [] })
    if (url === '/api/processus') return ok({ processus: [] })
    return ok({ incidents: [], risks: [] })
  }))
})

describe('IncidentsManager — recette v2', () => {
  it('la barre d’outils revient à la ligne (pas de débordement horizontal sur mobile)', async () => {
    render(<IncidentsManager canQualify canConfigure />)
    const declarer = await screen.findByRole('button', { name: fr.incidents.declareBtn })
    expect(declarer.parentElement!.className).toContain('flex-wrap')
  })
  it('Échap ferme le formulaire « Déclarer » et rend le focus au bouton', async () => {
    render(<IncidentsManager canQualify canConfigure />)
    const declarer = await screen.findByRole('button', { name: fr.incidents.declareBtn })
    declarer.focus()
    fireEvent.click(declarer)
    const panneau = screen.getByRole('dialog', { name: fr.incidents.declareTitle })
    expect(panneau.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: fr.incidents.declareTitle })).toBeNull()
    expect(document.activeElement?.textContent).toBe(fr.incidents.declareBtn)
  })
})
