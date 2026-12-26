// Refonte 2026-12, vues 48 à 55 (profil et administration) : aucune action, aucun droit et aucune confirmation ne se perd.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'

const h = vi.hoisted(() => ({ role: 'SUPER_ADMIN', reponses: {} as Record<string, unknown>, setLocale: vi.fn(), setTheme: vi.fn() }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr', setLocale: h.setLocale }) }
})
vi.mock('@/lib/theme', () => ({ useTheme: () => ({ theme: 'light', setTheme: h.setTheme }) }))
const routeur = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => routeur, usePathname: () => '/admin' }))
vi.mock('next-auth/react', () => ({ signOut: vi.fn(), useSession: () => ({ data: { user: { id: 'moi', role: h.role } }, status: 'authenticated' }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/VersionCard', () => ({ default: () => <div>carte-version</div> }))

import ProfilePage from '@/app/profile/page'
import AdminDashboardPage from '@/app/admin/page'
import AdminUsersPage from '@/app/admin/users/page'
import OrganizationsAdminPage from '@/app/admin/organizations/page'
import AdminInstancePage from '@/app/admin/instance/page'
import AdminSecurityPage from '@/app/admin/security/page'
import AuditLogPage from '@/app/admin/audit/page'

const USERS = [
  { id: 'moi', name: 'Alex Morel', email: 'alex@acra.example', role: 'SUPER_ADMIN', orgRole: null, isActive: true, createdAt: '2026-12-01T00:00:00Z', _count: { analyses: 0 } },
  { id: 'u2', name: 'Lou Garnier', email: 'lou@acra.example', role: 'ANALYSTE', orgRole: 'ANALYSTE', isActive: true, createdAt: '2026-12-01T00:00:00Z', _count: { analyses: 5 } },
  { id: 'u3', name: 'Maxime Faure', email: 'maxime@acra.example', role: 'DPO', orgRole: 'DPO', isActive: false, createdAt: '2026-12-01T00:00:00Z', _count: { analyses: 0 } },
]
const LOGS = [
  { id: 'l1', action: 'ORGANIZATION_CONFIG_UPDATED', userId: 'cmy0opsgc000001qhidentifiantcomplet', userEmail: null, userRole: 'ADMIN', targetId: 'o1', targetType: 'organization', ip: '10.0.0.1', details: '{"module":"kri"}', createdAt: '2026-12-23T22:08:56Z' },
  { id: 'l2', action: 'CODE_SANS_LIBELLE', userId: null, userEmail: 'camille@acra.example', userRole: 'SUPER_ADMIN', targetId: null, targetType: null, ip: null, details: null, createdAt: '2026-12-23T22:08:53Z' },
]
const ORGS = [
  { id: 'root', nom: 'Groupe', slug: 'g', parentId: null, path: '/root/', actif: true, logo: 'data:image/png;base64,AA', _count: { enfants: 1, membres: 1, analyses: 2 } },
  { id: 'vide', nom: 'Filiale vide', slug: 'v', parentId: 'root', path: '/root/vide/', actif: true, _count: { enfants: 0, membres: 0, analyses: 0 } },
]
let appels: { url: string; init?: RequestInit }[]
beforeEach(() => {
  h.role = 'SUPER_ADMIN'; appels = []; routeur.push.mockClear(); routeur.replace.mockClear()
  h.reponses = {
    '/api/admin/users': { users: USERS },
    '/api/admin/audit-log': { logs: LOGS, total: 2, pages: 3, availableActions: ['CODE_SANS_LIBELLE', 'ORGANIZATION_CONFIG_UPDATED'] },
    '/api/admin/audit-log/retention': { retentionMois: null, min: 12, max: 240, purges: [] },
    '/api/admin/organizations': { organizations: ORGS },
    '/api/admin/organizations/root/members': { members: [{ id: 'm1', role: 'RSSI', scope: 'NODE', user: { id: 'u9', name: 'Sacha', email: 'sacha@acra.example' } }] },
    '/api/admin/scales-scope': { scalesScope: 'SHARED' },
    '/api/admin/methodes-config': { active: ['EBIOS_RM', 'ISO_27005'], implemented: ['EBIOS_RM', 'ISO_27005', 'ISO_31000'] },
    '/api/admin/membership-config': { mode: 'AUTO', effective: 'DIRECT', instanceOpen: false, notify: true },
    '/api/admin/taches': { taches: [{ tache: 'relances', derniere: null, dernierSucces: null, echecs7j: 0 }], webhooks: { enEchec: 0, enAttente: 0 }, cronConfigure: true },
    '/api/user/profile': { user: { name: 'Camille', email: 'camille@acra.example', phone: '', recapActionsActif: true }, selfServiceAccountDeletion: true },
    '/api/auth/password-policy': {},
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    appels.push({ url, init })
    return new Response(JSON.stringify(h.reponses[url.split('?')[0]] ?? {}), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
})
const ecritures = () => appels.filter(a => a.init?.method && a.init.method !== 'GET')

describe('48 — profil', () => {
  it('garde identité, récapitulatif, 5 langues, 3 thèmes, mot de passe et suppression de compte', async () => {
    render(<ProfilePage />)
    await screen.findByRole('heading', { name: fr.profile.deleteAccountTitle })
    for (const l of [fr.profile.nameLabel, fr.profile.emailLabel, fr.profile.phoneLabel, fr.profile.newPassword, fr.profile.confirmPassword]) expect(screen.getByLabelText(l)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: new RegExp(fr.profile.recapToggle) })).toBeChecked()
    const langues = within(screen.getByRole('group', { name: fr.interfaceLanguage })).getAllByRole('button')
    expect(langues).toHaveLength(5)
    expect(langues.filter(b => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1)
    const themes = within(screen.getByRole('group', { name: fr.profile.themeTitle })).getAllByRole('button')
    expect(themes).toHaveLength(3)
    fireEvent.click(themes[1]); expect(h.setTheme).toHaveBeenCalledWith('dark')
    // La suppression reste soumise à la case et au mot de passe, et vient après les réglages courants.
    const supprimer = screen.getByRole('button', { name: fr.profile.deleteAccountButton })
    expect(supprimer).toBeDisabled()
    expect(screen.getByLabelText(fr.profile.nameLabel).compareDocumentPosition(supprimer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
  it('sans l’option d’instance : pas de suppression de compte', async () => {
    h.reponses['/api/user/profile'] = { user: { name: 'Camille', email: 'c@acra.example' }, selfServiceAccountDeletion: false }
    render(<ProfilePage />)
    await waitFor(() => expect(screen.getByLabelText(fr.profile.nameLabel)).toHaveValue('Camille'))
    expect(screen.queryByText(fr.profile.deleteAccountTitle)).toBeNull()
  })
})

describe('49 — accueil de l’administration', () => {
  it('compteurs, rôles, activité lisible avec son code, raccourcis ; version pour le super-administrateur', async () => {
    render(<AdminDashboardPage />)
    expect(await screen.findByText('Configuration de l’organisation modifiée')).toBeInTheDocument()
    expect(screen.getByText('ORGANIZATION_CONFIG_UPDATED')).toBeInTheDocument()
    expect(screen.getByText('CODE_SANS_LIBELLE')).toBeInTheDocument()
    expect(screen.getByText('carte-version')).toBeInTheDocument()
    for (const x of [fr.adminDashboard.kpiTotalUsers, fr.adminDashboard.kpiActiveUsers, fr.adminDashboard.kpiSuspended, fr.adminDashboard.kpiAudit]) expect(screen.getAllByText(x).length).toBeGreaterThan(0)
    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href'))
    for (const x of ['/admin/users', '/admin/security', '/admin/audit', '/admin/instance']) expect(hrefs).toContain(x)
  })
  it('administrateur d’organisation : pas de carte de version', async () => {
    h.role = 'ADMIN'
    render(<AdminDashboardPage />)
    await screen.findByText(fr.adminDashboard.rolesTitle)
    expect(screen.queryByText('carte-version')).toBeNull()
  })
})

describe('50 — utilisateurs', () => {
  const ligne = async (nom: string) => (await screen.findByText(nom)).closest('tr')!
  const ouvrirMenu = (tr: HTMLElement, nom: string) => fireEvent.click(within(tr).getByRole('button', { name: fr.nav.plusActionsDe.replace('{nom}', nom) }))

  it('réinitialiser visible ; suspendre et supprimer séparés dans le menu ; chaque action passe par sa confirmation', async () => {
    render(<AdminUsersPage />)
    const tr = await ligne('Lou Garnier')
    fireEvent.click(within(tr).getByRole('button', { name: fr.admin.resetPwdBtn }))
    expect(screen.getByText(fr.admin.resetPwdConfirm('lou@acra.example'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: fr.cancel }))
    ouvrirMenu(tr, 'Lou Garnier')
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map(m => m.textContent)).toEqual([fr.admin.suspendBtn, fr.admin.deleteBtn])
    expect(screen.getByRole('menu').querySelector('hr')).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: fr.admin.suspendBtn }))
    expect(screen.getByText(fr.admin.suspendConfirm('lou@acra.example'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: fr.cancel }))
    ouvrirMenu(tr, 'Lou Garnier')
    fireEvent.click(screen.getByRole('menuitem', { name: fr.admin.deleteBtn }))
    expect(screen.getByText(fr.admin.deleteConfirm('lou@acra.example'))).toBeInTheDocument()
    expect(ecritures()).toEqual([])
  })
  it('compte suspendu : réactiver ; soi-même : aucune action', async () => {
    render(<AdminUsersPage />)
    ouvrirMenu(await ligne('Maxime Faure'), 'Maxime Faure')
    expect(screen.getByRole('menuitem', { name: fr.admin.activateBtn })).toBeInTheDocument()
    const moi = await ligne('Alex Morel')
    expect(within(moi).queryAllByRole('button')).toEqual([])
  })
  it('un ADMIN ne modifie pas le rôle d’un super-administrateur', async () => {
    h.role = 'ADMIN'
    h.reponses['/api/admin/users'] = { users: [{ ...USERS[0], id: 'sa', name: 'Super' }, USERS[1]] }
    render(<AdminUsersPage />)
    expect(within(await ligne('Super')).getByRole('combobox')).toBeDisabled()
    const roles = within(within(await ligne('Lou Garnier')).getByRole('combobox')).getAllByRole('option').map(o => (o as HTMLOptionElement).value)
    expect(roles).not.toContain('SUPER_ADMIN')
  })
  it('créer, importer, recherche et filtres ; les comptes précèdent la description des rôles, qui s’ouvre à la demande', async () => {
    render(<AdminUsersPage />)
    await ligne('Lou Garnier')
    expect(screen.getByRole('button', { name: fr.admin.createBtn })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.admin.bulkImport.btn })).toBeInTheDocument()
    for (const f of [fr.admin.filterAll, fr.admin.filterActive]) expect(screen.getByRole('button', { name: f })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${fr.admin.filterInactive}`) }))
    expect(screen.queryByText('Lou Garnier')).toBeNull()
    const guide = screen.getByRole('button', { name: fr.admin.rolesGuideTitle })
    expect(guide).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('table').compareDocumentPosition(guide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(guide)
    expect(screen.getByText(fr.roleDescriptions.SUPER_ADMIN)).toBeVisible()
  })
})

describe('51 — organisations', () => {
  it('la fiche n’apparaît qu’à la sélection, avec logo, membres, export et suppression selon le contenu', async () => {
    render(<OrganizationsAdminPage />)
    const o = fr.admin.org
    const groupe = await screen.findByRole('button', { name: /Groupe/ })
    expect(screen.getByText(o.selectHint)).toBeInTheDocument()
    expect(screen.queryByText(o.dataManagement)).toBeNull()
    fireEvent.click(groupe)
    expect(groupe).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByText(/sacha@acra.example/)).toBeInTheDocument()
    expect(screen.getByText(o.logoChange)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: o.logoReset })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: o.addMember })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: o.remove })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: o.exportData })).toHaveAttribute('href', '/api/admin/organizations/root/export')
    expect(screen.getByRole('button', { name: o.delete })).toBeDisabled()
    expect(screen.getByRole('button', { name: o.closeOrganization })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /Filiale vide/ }))
    expect(screen.getByRole('button', { name: o.delete })).toBeEnabled()
    // Fermeture : saisie exacte demandée ; annuler n'envoie rien.
    const prompt = vi.fn(() => null); vi.stubGlobal('prompt', prompt)
    fireEvent.click(screen.getByRole('button', { name: o.closeOrganization }))
    expect(prompt).toHaveBeenCalledWith(o.closePrompt.replace('{name}', 'Filiale vide'))
    expect(ecritures()).toEqual([])
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    expect(screen.getByRole('button', { name: o.create })).toBeInTheDocument()
  })
})

describe('52 — instance', () => {
  it('super-administrateur : politique par module, interfaces, méthodes, tâches, rattachement, clés et webhooks', async () => {
    render(<AdminInstancePage />)
    const kri = await screen.findByRole('combobox', { name: fr.a11y.policyFor.replace('{module}', fr.features.kriTitle) })
    expect([...(kri as HTMLSelectElement).options].map(o => o.value)).toEqual(['PER_ORG', 'FORCE_ON', 'FORCE_OFF'])
    fireEvent.click(screen.getByRole('button', { name: fr.interfacesConfig.sectionTitle }))
    expect(screen.getByRole('checkbox', { name: fr.interfacesConfig.apiTitle })).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: fr.methodesConfig.sectionTitle }))
    expect(screen.getByRole('checkbox', { name: fr.methodes.ebiosRm })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: fr.methodes.ebiosRm })).toBeChecked()
    fireEvent.click(await screen.findByRole('button', { name: fr.membershipConfig.sectionTitle }))
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect(screen.getByText(fr.tachesPlanifiees.sectionTitle)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: new RegExp(fr.tachesPlanifiees.relancer) })).toBeEnabled()
    expect(screen.getByRole('button', { name: fr.apiKeys.create })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.webhooks.create })).toBeInTheDocument()
    expect(ecritures()).toEqual([])
  })
  it('administrateur d’organisation : clés et webhooks seulement', async () => {
    h.role = 'ADMIN'
    render(<AdminInstancePage />)
    expect(await screen.findByRole('button', { name: fr.apiKeys.create })).toBeInTheDocument()
    for (const x of [fr.modulesPolicy.sectionTitle, fr.branding.sectionTitle, fr.interfacesConfig.sectionTitle, fr.methodesConfig.sectionTitle, fr.tachesPlanifiees.sectionTitle]) expect(screen.queryByText(x)).toBeNull()
  })
})

describe('53 — sécurité', () => {
  it('état écrit à côté de chaque interrupteur, avertissements SMTP et secrets visibles, rien d’activé', async () => {
    render(<AdminSecurityPage />)
    const maj = await screen.findByRole('switch', { name: fr.passwordPolicy.requireUppercase })
    expect(maj.closest('label')).toHaveTextContent(fr.interfacesConfig.enabled)
    for (const s of screen.getAllByRole('switch')) expect(s.closest('label')?.textContent).toMatch(new RegExp(`${fr.interfacesConfig.enabled}|${fr.interfacesConfig.disabled}`))
    expect(screen.getAllByText(new RegExp(fr.mfa.smtpRequired))).toHaveLength(2)
    expect(screen.getAllByRole('link', { name: fr.mfa.smtpConfigLink })).toHaveLength(2)
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && !!el.textContent?.includes(fr.sso.keysWarning))).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    fireEvent.click(await screen.findByRole('switch', { name: fr.sso.enableLabel }))
    expect(screen.getByLabelText(fr.sso.oidcClientSecret)).toHaveAttribute('type', 'password')
    expect(ecritures()).toEqual([])
  })
})

describe('54 — journal d’audit', () => {
  it('libellé puis code exact ; filtre et export gardent le code ; identifiant entier ; rôle et cible traduits', async () => {
    render(<AuditLogPage />)
    const code = await screen.findByText('ORGANIZATION_CONFIG_UPDATED', { selector: 'code' })
    const tr = code.closest('tr')!
    expect(tr).toHaveTextContent('Configuration de l’organisation modifiée')
    expect(within(tr).getByText('cmy0opsgc000001qhidentifiantcomplet').className).not.toMatch(/truncate/)
    expect(within(tr).getByText(fr.roles.ADMIN)).toBeInTheDocument()
    expect(within(tr).getByText('Organisation')).toBeInTheDocument()
    expect(screen.getAllByText('CODE_SANS_LIBELLE', { selector: 'code' })).toHaveLength(1)
    const filtre = screen.getByLabelText(fr.audit.filterAction) as HTMLSelectElement
    expect([...filtre.options].map(o => o.textContent)).toContain('Configuration de l’organisation modifiée (ORGANIZATION_CONFIG_UPDATED)')
    await act(async () => { fireEvent.change(filtre, { target: { value: 'ORGANIZATION_CONFIG_UPDATED' } }) })
    expect(appels.some(a => a.url.includes('action=ORGANIZATION_CONFIG_UPDATED'))).toBe(true)
    expect(screen.getByRole('link', { name: fr.audit.exportCsv })).toHaveAttribute('href', '/api/admin/audit-log/export?action=ORGANIZATION_CONFIG_UPDATED')
    const voir = screen.getByRole('button', { name: fr.audit.show })
    fireEvent.click(voir)
    expect(screen.getByText(/"module": "kri"/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.audit.hide })).toHaveAttribute('aria-expanded', 'true')
    for (const b of [fr.audit.reset, fr.audit.refresh]) expect(screen.getByRole('button', { name: b })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: new RegExp(fr.audit.next) })).toBeEnabled()
  })
  it('intégrité et rétention : super-administrateur seulement', async () => {
    const { unmount } = render(<AuditLogPage />)
    expect(await screen.findByRole('region', { name: fr.auditRetention.titre })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.auditIntegrite.verifier })).toBeInTheDocument()
    unmount(); h.role = 'ADMIN'
    render(<AuditLogPage />)
    await screen.findByText('ORGANIZATION_CONFIG_UPDATED', { selector: 'code' })
    expect(screen.queryByText(fr.auditIntegrite.titre)).toBeNull()
    expect(screen.queryByText(fr.auditRetention.titre)).toBeNull()
  })
})
