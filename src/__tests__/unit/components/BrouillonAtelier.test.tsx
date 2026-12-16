// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import BrouillonAtelier from '@/components/BrouillonAtelier'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals() })
const garder = () => localStorage.setItem('acra:brouillon-atelier:an1:3', JSON.stringify({ data: { partiesPrenantes: [] }, revision: 4, date: '2026-10-16T10:00:00.000Z' }))

describe('BrouillonAtelier', () => {
  it('rien sans saisie non enregistrée', () => {
    const { container } = render(<BrouillonAtelier analyseId="an1" num={3} />)
    expect(container.textContent).toBe('')
  })
  it('signale la saisie gardée ; un renvoi en conflit est annoncé et la saisie conservée', async () => {
    garder()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"CONFLIT_EDITION"}', { status: 409 })))
    render(<BrouillonAtelier analyseId="an1" num={3} />)
    expect(screen.getByRole('alert').textContent).toContain("n'a pas été enregistrée")
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer la saisie' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('modifié depuis'))
    expect(localStorage.getItem('acra:brouillon-atelier:an1:3')).not.toBeNull()
  })
  it('ignorer après confirmation supprime la saisie', () => {
    garder()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<BrouillonAtelier analyseId="an1" num={3} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ignorer' }))
    expect(localStorage.getItem('acra:brouillon-atelier:an1:3')).toBeNull()
  })
  it('#298 — conflit : « Remplacer par ma saisie » renvoie sans If-Match après confirmation', async () => {
    garder()
    const f = vi.fn(async (_u: string, init?: RequestInit) => {
      const h = (init?.headers ?? {}) as Record<string, string>
      return h['If-Match'] ? new Response('{"error":"CONFLIT_EDITION"}', { status: 409 }) : new Response('{"ok":true,"revision":9}', { status: 200 })
    })
    vi.stubGlobal('fetch', f)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<BrouillonAtelier analyseId="an1" num={3} />)
    expect(screen.queryByRole('button', { name: 'Remplacer par ma saisie' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer la saisie' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remplacer par ma saisie' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Saisie récupérée et enregistrée'))
    expect(f).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem('acra:brouillon-atelier:an1:3')).toBeNull()
  })
  it('#298 — remplacer annulé : rien n\'est envoyé', async () => {
    garder()
    const f = vi.fn(async () => new Response('{"error":"CONFLIT_EDITION"}', { status: 409 }))
    vi.stubGlobal('fetch', f)
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<BrouillonAtelier analyseId="an1" num={3} />)
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer la saisie' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remplacer par ma saisie' }))
    expect(f).toHaveBeenCalledTimes(1)
  })
})

// KO-1 (recette 2026-12-16) : retour sur l'onglet après une fermeture pendant la saisie.
describe('BrouillonAtelier — brouillon écrit au départ de la page', () => {
  const garderDepart = () => localStorage.setItem('acra:brouillon-atelier:an1:1', JSON.stringify({ data: { perimetre: 'P' }, revision: 4, date: '2026-12-16T10:00:00.000Z', depart: true }))
  it('identique aux données chargées (envoi keepalive abouti) : effacé, pas de bandeau', async () => {
    garderDepart()
    const { container } = render(<BrouillonAtelier analyseId="an1" num={1} actuel={{ perimetre: 'P' }} />)
    await waitFor(() => expect(localStorage.getItem('acra:brouillon-atelier:an1:1')).toBeNull())
    expect(container.textContent).toBe('')
  })
  it('différent des données chargées (envoi coupé) : bandeau de reprise', () => {
    garderDepart()
    render(<BrouillonAtelier analyseId="an1" num={1} actuel={{ perimetre: '' }} />)
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(localStorage.getItem('acra:brouillon-atelier:an1:1')).not.toBeNull()
  })
})

// BAL-KO-1 (recette 2026-12-16) : rechargement 0,4 s après une saisie — la page a été rendue avant l'écriture keepalive.
describe('BrouillonAtelier — page rendue avant l\'enregistrement de la saisie (BAL-KO-1)', () => {
  const cle = 'acra:brouillon-atelier:an1:1'
  const garderDepart = (extra: Record<string, unknown> = {}) => localStorage.setItem(cle, JSON.stringify({ data: { perimetre: 'NOUVEAU' }, revision: 4, date: '2026-12-16T10:00:00.000Z', depart: true, ...extra }))
  it('saisie confirmée à une révision plus récente que la page : recharge la page, brouillon conservé et marqué', async () => {
    garderDepart({ enregistree: 5 })
    const recharger = vi.fn()
    render(<BrouillonAtelier analyseId="an1" num={1} actuel={{ perimetre: 'ANCIEN' }} revision={4} onRecharger={recharger} delaiRechargeMs={0} />)
    await waitFor(() => expect(recharger).toHaveBeenCalledTimes(1))
    const b = JSON.parse(localStorage.getItem(cle) ?? 'null')
    expect(b?.data).toEqual({ perimetre: 'NOUVEAU' })
    expect(b?.recharge).toBe(true)
    expect(screen.getByRole('status').textContent).toContain(fr.brouillonAtelier.synchronisation)
  })
  it('après un rechargement toujours périmé : bandeau de reprise, plus de rechargement', () => {
    garderDepart({ enregistree: 5, recharge: true })
    const recharger = vi.fn()
    render(<BrouillonAtelier analyseId="an1" num={1} actuel={{ perimetre: 'ANCIEN' }} revision={4} onRecharger={recharger} delaiRechargeMs={0} />)
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(recharger).not.toHaveBeenCalled()
  })
  it('saisie confirmée puis dépassée par une version plus récente : effacée sans bandeau', async () => {
    garderDepart({ enregistree: 5 })
    const { container } = render(<BrouillonAtelier analyseId="an1" num={1} actuel={{ perimetre: 'AUTRE' }} revision={6} onRecharger={vi.fn()} />)
    await waitFor(() => expect(localStorage.getItem(cle)).toBeNull())
    expect(container.textContent).toBe('')
  })
})
