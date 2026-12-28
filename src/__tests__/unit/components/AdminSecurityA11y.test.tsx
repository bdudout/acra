// v2-rejeu-8 : /admin/security.
// - KO-R8-1 : les interrupteurs restants (complexité ×4, vérification d'e-mail, MFA, suppression de compte,
//   provisionnement automatique) étaient des div sans rôle ni focus → vrais boutons role="switch".
// - KO-R8-2 : champs sans étiquette associée (axe label / select-name, critical) → paires id/htmlFor.
// - Amélioration : la liste du rôle par défaut SSO affiche les libellés traduits, valeurs envoyées inchangées.
// - Contraste : URI de redirection en lecture seule (text-gray-500 sur bg-gray-100, 4,39:1) → text-gray-600.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminSecurityPage from '@/app/admin/security/page'
import { fr } from '@/lib/i18n/fr'
import { contrastRatio } from '@/lib/contrast-color'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/admin/security' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: 'SUPER_ADMIN' } }, status: 'authenticated' }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/EspaceParametres', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } }))
beforeEach(() => { fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => vi.unstubAllGlobals())

const pp = fr.passwordPolicy

async function ouvrirSso() {
  const user = userEvent.setup()
  render(<AdminSecurityPage />)
  await user.click(await screen.findByRole('switch', { name: fr.sso.enableLabel }))
  return user
}

describe('/admin/security — interrupteurs au clavier (KO-R8-1)', () => {
  it('complexité du mot de passe : 4 boutons role="switch", Espace/Entrée, clic sur le libellé = une seule bascule', async () => {
    const user = userEvent.setup()
    render(<AdminSecurityPage />)
    for (const nom of [pp.requireUppercase, pp.requireLowercase, pp.requireNumbers, pp.requireSpecial]) {
      const sw = await screen.findByRole('switch', { name: nom })
      expect(sw.tagName).toBe('BUTTON')
      expect(sw).toHaveAttribute('type', 'button')
      expect(sw.className).toMatch(/focus-visible:ring-2/)
      const avant = sw.getAttribute('aria-checked')
      expect(avant === 'true' || avant === 'false').toBe(true)
      sw.focus()
      await user.keyboard(' ')
      await waitFor(() => expect(sw).not.toHaveAttribute('aria-checked', avant!))
      await user.keyboard('{Enter}')
      await waitFor(() => expect(sw).toHaveAttribute('aria-checked', avant!))
      await user.click(screen.getByText(nom))
      await waitFor(() => expect(sw).not.toHaveAttribute('aria-checked', avant!))
    }
  })

  it('vérification d’e-mail et MFA : interrupteurs focalisables, inactifs (aria-disabled) tant que le SMTP n’est pas prêt', async () => {
    const user = userEvent.setup()
    render(<AdminSecurityPage />)
    for (const nom of [pp.emailVerifLabel, fr.mfa.enableLabel]) {
      const sw = await screen.findByRole('switch', { name: nom })
      expect(sw).toHaveAttribute('aria-checked', 'false')
      expect(sw).toHaveAttribute('aria-disabled', 'true')
      sw.focus()
      expect(sw).toHaveFocus()
      await user.keyboard(' ')
      expect(sw).toHaveAttribute('aria-checked', 'false')
    }
  })

  it('suppression de compte en libre-service : role="switch" avec aria-checked', async () => {
    const user = userEvent.setup()
    render(<AdminSecurityPage />)
    const sw = await screen.findByRole('switch', { name: pp.selfDeleteLabel })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await user.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'true')
  })

  it('provisionnement automatique SSO : role="switch", clic sur le libellé = une seule bascule', async () => {
    const user = await ouvrirSso()
    const sw = await screen.findByRole('switch', { name: fr.sso.autoProvision })
    expect(sw).toHaveAttribute('aria-checked', 'true')
    sw.focus()
    await user.keyboard(' ')
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'))
    await user.click(screen.getByText(fr.sso.autoProvision))
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
  })

  it('garde : plus aucun <div onClick> dans ce fichier', () => {
    const src = readFileSync(join(process.cwd(), 'src/app/admin/security/page.tsx'), 'utf8')
    expect(src).not.toMatch(/<div\s+onClick=/)
  })
})

describe('/admin/security — étiquettes associées (KO-R8-2)', () => {
  it('politique de mots de passe : chaque champ est retrouvé par son étiquette', async () => {
    render(<AdminSecurityPage />)
    await screen.findByRole('switch', { name: pp.requireUppercase })
    for (const l of [pp.minLength, pp.maxAgeDays, pp.maxFailedAttempts, pp.lockoutDurationMinutes, pp.inactivityDaysLimit]) {
      expect(screen.getByLabelText(l).tagName).toBe('INPUT')
    }
    expect(screen.getByLabelText(pp.resetModeTitle).tagName).toBe('SELECT')
  })

  it('SSO ouvert (OIDC) : champs et listes étiquetés, rôle par défaut traduit sans changer les valeurs', async () => {
    const user = await ouvrirSso()
    for (const l of [fr.sso.oidcIssuerUrl, fr.sso.oidcClientId, fr.sso.oidcClientSecret, fr.sso.oidcScopes, fr.sso.oidcRedirectUri,
      fr.sso.allowedDomains, fr.sso.groupsClaim, fr.sso.roleMapping]) {
      expect(screen.getByLabelText(l)).toBeInTheDocument()
    }
    const role = screen.getByLabelText(fr.sso.defaultRole) as HTMLSelectElement
    expect(role.tagName).toBe('SELECT')
    const options = within(role).getAllByRole('option') as HTMLOptionElement[]
    expect(options.map(o => o.value)).toEqual(['LECTEUR', 'ANALYSTE', 'RISK_MANAGER', 'RSSI', 'ADMIN'])
    expect(options.map(o => o.textContent)).toEqual(['LECTEUR', 'ANALYSTE', 'RISK_MANAGER', 'RSSI', 'ADMIN'].map(r => fr.roles[r as keyof typeof fr.roles]))
    await user.selectOptions(role, 'RSSI')
    expect(role.value).toBe('RSSI')
    // URI de redirection lecture seule : contraste ≥ 4,5:1 (gray-600 sur gray-100 en clair, remappé en sombre).
    const uri = screen.getByLabelText(fr.sso.oidcRedirectUri)
    expect(uri.className).not.toMatch(/(?<![\w:/-])text-gray-(?:400|500)(?![\w/-])/)
    expect(uri.className).toMatch(/(?<![\w:/-])text-gray-600(?![\w/-])/)
    expect(contrastRatio('#4a5565', '#f3f4f6')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#d1d5db', '#1f2937')).toBeGreaterThanOrEqual(4.5)
  })

  it('SSO ouvert (SAML) : champs et liste d’algorithme étiquetés', async () => {
    const user = await ouvrirSso()
    await user.click(screen.getByRole('radio', { name: 'SAML' }))
    for (const l of [fr.sso.samlEntityId, fr.sso.samlSsoUrl, fr.sso.samlCertificate, fr.sso.samlSignAlgo]) {
      expect(screen.getByLabelText(l)).toBeInTheDocument()
    }
  })

  it('enregistrement SSO : le rôle par défaut envoyé reste le code (aucune donnée changée)', async () => {
    const user = await ouvrirSso()
    await user.selectOptions(screen.getByLabelText(fr.sso.defaultRole), 'LECTEUR')
    await user.click(screen.getByRole('button', { name: fr.sso.saveBtn }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([u, i]) => u === '/api/admin/sso-config' && i?.method === 'PUT')).toBe(true))
    const [, init] = fetchMock.mock.calls.find(([u, i]) => u === '/api/admin/sso-config' && i?.method === 'PUT')!
    expect(JSON.parse(String(init!.body))).toMatchObject({ defaultRole: 'LECTEUR', enabled: true, autoProvision: true })
  })
})
