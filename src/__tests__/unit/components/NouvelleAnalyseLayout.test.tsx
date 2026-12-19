// @vitest-environment jsdom
// Recette 2026-12-16 (KO-11) : LECTEUR et RISK_MANAGER voyaient tout le formulaire de création, refusé seulement à l'envoi.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const m = vi.hoisted(() => ({ role: 'LECTEUR' as string }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: m.role } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ role: m.role, activeOrgId: 'org1' })) }))
vi.mock('@/lib/org-config.server', () => ({ optionsStructure: vi.fn(async () => ({})) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/lib/i18n', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { getServerT: async () => fr }
})
import Layout from '@/app/analyses/new/layout'
import { fr } from '@/lib/i18n/fr'

beforeEach(() => { m.role = 'LECTEUR' })

describe('/analyses/new — rôles sans droit de création', () => {
  it('LECTEUR et RISK_MANAGER : explication et retour à la liste, pas de formulaire', async () => {
    for (const role of ['LECTEUR', 'RISK_MANAGER']) {
      m.role = role
      const { unmount } = render(await Layout({ children: <form aria-label="formulaire" /> }))
      expect(screen.queryByRole('form', { name: 'formulaire' })).toBeNull()
      expect(screen.getByText(fr.analysis.creationRefuseeTexte)).toBeTruthy()
      expect(screen.getByRole('link', { name: fr.analysis.backToList })).toHaveAttribute('href', '/analyses')
      unmount()
    }
  })
  it('ANALYSTE : le formulaire s\'affiche', async () => {
    m.role = 'ANALYSTE'
    render(await Layout({ children: <form aria-label="formulaire" /> }))
    expect(screen.getByRole('form', { name: 'formulaire' })).toBeTruthy()
  })
})
