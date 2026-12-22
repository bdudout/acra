// Garde-fous sortants du site de démonstration (lot P1) — interface : sur une instance de démo, les écrans
// webhooks, clés d'API et connecteur d'entités masquent leurs boutons d'action et expliquent pourquoi ; la
// gestion des entités annonce les plafonds et traduit les refus (pas de code brut). Hors démo : inchangé.
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import WebhooksManager from '@/components/WebhooksManager'
import ApiKeysManager from '@/components/ApiKeysManager'
import EntitySyncManager from '@/components/EntitySyncManager'
import EntitesRolesManager from '@/components/EntitesRolesManager'
import { fr } from '@/lib/i18n/fr'

vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))

const ok = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response)

beforeEach(() => { vi.restoreAllMocks() })

describe('WebhooksManager', () => {
  const liste = { webhooks: [{ id: 'w1', name: 'SOC', url: 'https://hooks.example.com/soc', events: ['risk.created'], actif: false, createdAt: '2026-08-26T10:00:00Z' }] }
  it('démo : explication affichée, création et activation masquées, suppression conservée', async () => {
    vi.stubGlobal('fetch', vi.fn(() => ok(liste)))
    render(<WebhooksManager demo />)
    expect(await screen.findByText('SOC')).toBeInTheDocument()
    expect(screen.getByText(fr.demoGardes.webhooks)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.webhooks.create })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.webhooks.enable })).toBeNull()
    expect(screen.getByRole('button', { name: fr.webhooks.delete })).toBeInTheDocument()
  })
  it('hors démo : bouton de création présent, pas d’explication démo', async () => {
    vi.stubGlobal('fetch', vi.fn(() => ok(liste)))
    render(<WebhooksManager />)
    expect(await screen.findByText('SOC')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.webhooks.create })).toBeInTheDocument()
    expect(screen.queryByText(fr.demoGardes.webhooks)).toBeNull()
  })
  it('un refus DEMO_FONCTION_DESACTIVEE du serveur est affiché traduit', async () => {
    const f = vi.fn().mockImplementationOnce(() => ok({ webhooks: [] })).mockImplementationOnce(() => ok({ error: 'DEMO_FONCTION_DESACTIVEE' }, 403))
    vi.stubGlobal('fetch', f)
    render(<WebhooksManager />)
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByPlaceholderText('https://…'), { target: { value: 'https://hooks.example.com/x' } })
    fireEvent.click(screen.getByText('risk.created'))
    fireEvent.click(screen.getByRole('button', { name: fr.webhooks.create }))
    expect(await screen.findByText(fr.apiErrors.DEMO_FONCTION_DESACTIVEE)).toBeInTheDocument()
  })
})

describe('ApiKeysManager', () => {
  it('démo : explication affichée, création masquée', async () => {
    const f = vi.fn(() => ok({ keys: [] }))
    vi.stubGlobal('fetch', f)
    render(<ApiKeysManager demo />)
    await waitFor(() => expect(f).toHaveBeenCalled())
    expect(screen.getByText(fr.demoGardes.clesApi)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.apiKeys.create })).toBeNull()
  })
  it('hors démo : création présente', async () => {
    const f = vi.fn(() => ok({ keys: [] }))
    vi.stubGlobal('fetch', f)
    render(<ApiKeysManager />)
    await waitFor(() => expect(f).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: fr.apiKeys.create })).toBeInTheDocument()
    expect(screen.queryByText(fr.demoGardes.clesApi)).toBeNull()
  })
})

describe('EntitySyncManager', () => {
  it('démo : explication affichée, ni formulaire ni lancement, aucun appel', () => {
    const f = vi.fn(() => ok({}))
    vi.stubGlobal('fetch', f)
    render(<EntitySyncManager orgId="r1" demo />)
    expect(screen.getByText(fr.demoGardes.connecteurEntites)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.entites.syncPreview })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.entites.syncSave })).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })
  it('hors démo : boutons présents', async () => {
    vi.stubGlobal('fetch', vi.fn(() => ok({})))
    render(<EntitySyncManager orgId="r1" />)
    expect(screen.getByRole('button', { name: fr.entites.syncPreview })).toBeInTheDocument()
    expect(screen.queryByText(fr.demoGardes.connecteurEntites)).toBeNull()
  })
})

describe('EntitesRolesManager', () => {
  const base = '/api/organizations/r1/entites'
  const entites = { entites: [{ id: 'r1', nom: 'Racine', parentId: null, actif: true, depth: 0, isRoot: true, membres: 1, analyses: 0 }] }
  const limites = fr.demoGardes.limitesEntites.replace('{sousOrgs}', '5').replace('{invitations}', '3')

  it('démo : plafonds annoncés ; un refus DEMO_LIMITE_SOUS_ORGS est affiché traduit', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) =>
      url === base && init?.method === 'POST' ? ok({ error: 'DEMO_LIMITE_SOUS_ORGS' }, 403) : ok(entites)))
    render(<EntitesRolesManager orgId="r1" demo />)
    expect(screen.getByText(limites)).toBeInTheDocument()
    await screen.findAllByText('Racine')
    fireEvent.change(screen.getByPlaceholderText(fr.entites.nomPh), { target: { value: 'Filiale' } })
    fireEvent.click(screen.getByRole('button', { name: fr.entites.addBtn }))
    expect(await screen.findByText(fr.apiErrors.DEMO_LIMITE_SOUS_ORGS)).toBeInTheDocument()
  })
  it('hors démo : pas d’annonce ; un refus non codé garde le message générique', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) =>
      url === base && init?.method === 'POST' ? ok({ error: 'Entité parente hors de votre périmètre' }, 403) : ok(entites)))
    render(<EntitesRolesManager orgId="r1" />)
    expect(screen.queryByText(limites)).toBeNull()
    await screen.findAllByText('Racine')
    fireEvent.change(screen.getByPlaceholderText(fr.entites.nomPh), { target: { value: 'Filiale' } })
    fireEvent.click(screen.getByRole('button', { name: fr.entites.addBtn }))
    expect(await screen.findByText(fr.entites.error)).toBeInTheDocument()
  })
})
