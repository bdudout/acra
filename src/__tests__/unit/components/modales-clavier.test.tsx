// Fenêtres « Notifications », « Détail DORA » (incidents) et « Couverture » (référentiels) : boîtes de dialogue
// nommées, focus piégé, Échap ferme et rend le focus au déclencheur (hook useModalA11y).
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import IncidentsManager from '@/components/IncidentsManager'
import ReferentielsManager from '@/components/ReferentielsManager'
import { focusablesIn } from '@/lib/use-modal-a11y'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => '/incidents' }))
vi.mock('@/components/AutocompleteInput', () => ({ default: () => <input /> }))

const incident = {
  id: 'i1', intitule: 'Rançongiciel', description: null, dateSurvenance: '2026-10-05T00:00:00.000Z', dateDetection: null, taxonomieCode: null, processusId: null, processusNom: null,
  entite: null, entiteId: null, impactEstime: null, montantBrut: null, recuperations: null, perteNette: null, delaiDetection: 0, riskItemId: null, riskItemIntitule: null, risques: [],
  statut: 'QUALIFIE', createdAt: '2026-10-05T09:00:00.000Z',
  doraReporting: { classe: 'MAJEUR', synthese: { applicable: true, enRetard: 0, prochaineEcheance: '2026-10-05T11:00:00.000Z' }, echeances: [{ phase: 'INITIALE', echeance: '2026-10-05T11:00:00.000Z', statut: 'A_FAIRE', soumiseLe: null }] },
  l1: { nbEnRetard: 0, totaux: { net: 0 }, seuils: { collectee: false, grandePerte: false }, horloges: [{ regime: 'NIS2', labelKey: 'notifRegimes.NIS2.label', phases: [
    { code: 'ALERTE_PRECOCE', labelKey: 'notifRegimes.NIS2.phases.ALERTE_PRECOCE', echeance: '2026-10-06T07:00:00.000Z', statut: 'A_FAIRE', soumisLe: null, tardive: false },
  ] }] },
}
const referentiel = { id: null, code: 'DORA', nom: 'DORA', type: 'REGLEMENT', domaine: 'SECURITE_SI', version: null, source: 'BUILTIN', actif: true, nbExigences: 1, nbMissions: 0 }
const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.startsWith('/api/incidents?') && !url.includes('vue=')) return ok({ active: true, incidents: [incident] })
    if (url === '/api/referentiel-entites') return ok({ entites: [] })
    if (url === '/api/referentiels') return ok({ referentiels: [referentiel] })
    if (url.includes('couverture')) return ok({ active: false })
    return ok({ ok: true })
  }))
})

async function verifier(declencheur: HTMLElement, nom: string) {
  declencheur.focus()
  fireEvent.click(declencheur)
  const boite = await screen.findByRole('dialog', { name: nom })
  expect(boite).toHaveAttribute('aria-modal', 'true')
  expect(boite).toContainElement(document.activeElement as HTMLElement)
  // Tab boucle : du dernier au premier, et Maj+Tab du premier au dernier.
  const els = focusablesIn(boite)
  els[els.length - 1].focus()
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
  expect(els[0]).toHaveFocus()
  fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true })
  expect(els[els.length - 1]).toHaveFocus()
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(declencheur).toHaveFocus()
}

describe('fenêtres au clavier', () => {
  it('incidents : notifications à suivre', async () => {
    render(<IncidentsManager canQualify />)
    await verifier(await screen.findByTitle(fr.incidents.notifTitle), fr.incidents.notifTitle)
  })
  it('incidents : détail de la déclaration DORA', async () => {
    render(<IncidentsManager canQualify />)
    await verifier(await screen.findByTitle(fr.incidents.doraDetailTitle), fr.incidents.doraDetailTitle)
  })
  it('référentiels : couverture', async () => {
    render(<ReferentielsManager canManage />)
    await verifier(await screen.findByRole('button', { name: fr.referentiels.couverture }), fr.referentiels.couvertureTitle)
  })
})
