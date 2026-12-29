// v2-rejeu-7 §4 : l'interrupteur « Activer le SSO » de /admin/security était un div avec onClick,
// sans rôle ni focus : inactivable au clavier (WCAG 2.1.1). Il devient un vrai bouton role="switch".
// Même rejeu : les aides des champs SSO (text-gray-400, 2,5:1 sur blanc) passent à text-gray-600.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminSecurityPage from '@/app/admin/security/page'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/admin/security' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: 'SUPER_ADMIN' } }, status: 'authenticated' }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/EspaceParametres', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } })))
})
afterEach(() => vi.unstubAllGlobals())

describe('/admin/security — interrupteur SSO accessible au clavier', () => {
  it('bouton role="switch" nommé, aria-checked suivi, focus visible, activable par Espace et Entrée', async () => {
    const user = userEvent.setup()
    render(<AdminSecurityPage />)
    const sw = await screen.findByRole('switch', { name: fr.sso.enableLabel })
    expect(sw.tagName).toBe('BUTTON')
    expect(sw).toHaveAttribute('type', 'button')
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(sw.className).toMatch(/focus-visible:ring-2/)
    sw.focus()
    await user.keyboard(' ')
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
    expect(screen.getByText(fr.sso.ldapHelpTitle)).toBeInTheDocument()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'))
    // Le clic sur le libellé bascule toujours (comportement inchangé).
    await user.click(screen.getByText(fr.sso.enableLabel))
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
  })

  it('aides des champs SSO et MFA : plus de text-gray-400', () => {
    const src = readFileSync(join(process.cwd(), 'src/app/admin/security/page.tsx'), 'utf8')
    const aides = src.split('\n').filter(l => /<p className="[^"]*text-(?:xs|sm)[^"]*">\{t\.(sso|mfa)\.\w+(Hint|Desc)\}/.test(l))
    expect(aides.length).toBeGreaterThan(5)
    for (const l of aides) expect(l).not.toMatch(/(?<![\w:/-])text-gray-(?:300|400)(?![\w/-])/)
  })
})
