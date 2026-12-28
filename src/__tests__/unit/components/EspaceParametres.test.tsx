// @vitest-environment jsdom
// Espace « Paramètres » : même menu partout, filtré par les droits, recherche par mot courant, section sans rechargement.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'
import EspaceParametres from '@/components/EspaceParametres'

const h = vi.hoisted(() => ({ role: 'ADMIN' }))
vi.mock('@/lib/i18n/context', async () => { const { fr } = await import('@/lib/i18n/fr'); return { useTranslation: () => ({ t: fr, locale: 'fr' }) } })
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'u', role: h.role } }, status: 'authenticated' }) }))
beforeEach(() => { h.role = 'ADMIN'; vi.stubGlobal('fetch', vi.fn(async () => new Response('{}'))) })
afterEach(() => { cleanup(); window.history.replaceState(null, '', '/') })
const E = fr.parametres.entrees
const lien = (n: string) => screen.queryByRole('link', { name: n, hidden: true })

describe('EspaceParametres', () => {
  it('administrateur d’organisation : ses réglages, sans la plateforme ; écran courant signalé', () => {
    render(<EspaceParametres actif="vocabulaire" roleOrg="ADMIN"><p>contenu</p></EspaceParametres>)
    expect(lien(E.vocabulaire.nom)).toHaveAttribute('aria-current', 'page')
    expect(lien(E.importer.nom)).toHaveAttribute('href', '/configuration/importer')
    expect(lien(E.instance.nom)).toBeNull()
    expect(screen.getByText('contenu')).toBeInTheDocument()
  })
  it('super-administrateur : la plateforme en plus', () => {
    h.role = 'SUPER_ADMIN'
    render(<EspaceParametres actif="instance" roleOrg="ADMIN"><p /></EspaceParametres>)
    expect(lien(E.instance.nom)).toHaveAttribute('href', '/admin/instance')
  })
  it('recherche : sans accent ni nom exact ; aucun résultat annoncé', () => {
    render(<EspaceParametres actif="echelles" roleOrg="ADMIN"><p /></EspaceParametres>)
    const champ = screen.getByRole('searchbox', { name: fr.parametres.rechercher, hidden: true })
    fireEvent.change(champ, { target: { value: 'webhook' } })
    expect(lien(E.cles.nom)).toBeTruthy(); expect(lien(E.echelles.nom)).toBeNull()
    fireEvent.change(champ, { target: { value: 'zzz' } })
    expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(fr.parametres.aucun)
  })
  it('sur /configuration, change de section sans recharger', () => {
    const onSection = vi.fn()
    render(<EspaceParametres actif="echelles" roleOrg="ADMIN" onSection={onSection}><p /></EspaceParametres>)
    fireEvent.click(lien(E.modules.nom)!)
    expect(onSection).toHaveBeenCalledWith('modules')
    expect(window.location.search).toBe('?section=modules')
  })
})
