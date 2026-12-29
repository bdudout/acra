// v2-rejeu-8 (KO-R8-1, extension) : /admin/smtp avait les mêmes interrupteurs div sans rôle ni focus
// (« Activer », « Connexion sécurisée ») et des étiquettes non associées à leur champ.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SmtpConfigPage from '@/app/admin/smtp/page'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/admin/smtp' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: 'SUPER_ADMIN' } }, status: 'authenticated' }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/EspaceParametres', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ enabled: false, port: 587, secure: false }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
})
afterEach(() => vi.unstubAllGlobals())

describe('/admin/smtp — interrupteurs et étiquettes', () => {
  it('« Activer » et « Connexion sécurisée » : role="switch", Espace/Entrée, clic sur le libellé = une seule bascule', async () => {
    const user = userEvent.setup()
    render(<SmtpConfigPage />)
    for (const nom of [fr.smtp.enableLabel, fr.smtp.secureLabel]) {
      const sw = await screen.findByRole('switch', { name: nom })
      expect(sw.tagName).toBe('BUTTON')
      expect(sw).toHaveAttribute('aria-checked', 'false')
      sw.focus()
      await user.keyboard(' ')
      await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
      await user.keyboard('{Enter}')
      await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'))
      await user.click(screen.getByText(nom))
      await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
    }
  })

  it('champs retrouvés par leur étiquette', async () => {
    render(<SmtpConfigPage />)
    await screen.findByRole('switch', { name: fr.smtp.enableLabel })
    for (const l of [fr.smtp.hostLabel, fr.smtp.portLabel, fr.smtp.usernameLabel, fr.smtp.passwordLabel, fr.smtp.fromAddressLabel, fr.smtp.fromNameLabel]) {
      expect(screen.getByLabelText(l).tagName).toBe('INPUT')
    }
  })

  it('garde : plus aucun <div onClick> dans ce fichier', () => {
    expect(readFileSync(join(process.cwd(), 'src/app/admin/smtp/page.tsx'), 'utf8')).not.toMatch(/<div\s+onClick=/)
  })
})
