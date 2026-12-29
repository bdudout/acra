// Audit d'utilité 2026-12-23 (n° 1, 6, 7, 8) et menu selon le rôle EFFECTIF dans l'organisation active (M1).
import { totauxRisques } from '../../helpers/totaux-risques'
import { readFileSync } from 'node:fs'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImgHTMLAttributes, ReactNode } from 'react'
import { fr } from '@/lib/i18n/fr'

const ctx = vi.hoisted(() => ({ user: { id: 'u1', name: 'Alice', role: 'ANALYSTE' }, effectif: 'RSSI', props: null as null | Record<string, unknown> }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: ctx.user })) }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: ctx.user }, status: 'authenticated' }), signOut: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => { throw new Error('redirect') }), usePathname: () => '/dashboard',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: ReactNode }) => <a href={href} {...p}>{children}</a> }))
vi.mock('next/image', () => ({ default: ({ priority: _p, ...p }: ImgHTMLAttributes<HTMLImageElement> & { priority?: boolean }) => <img {...p} /> }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr', setLocale: vi.fn() }) }
})
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ activeOrgId: 'o1', role: ctx.effectif, scope: {} })) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ kriActive: true, campagnesRcsaActive: true, registreRisquesActive: true, secondeLigneActive: true })) }))
vi.mock('@/components/KriManager', () => ({ default: (p: Record<string, unknown>) => { ctx.props = p; return null } }))
vi.mock('@/components/CampagnesManager', () => ({ default: (p: Record<string, unknown>) => { ctx.props = p; return null } }))
vi.mock('@/components/BrandingProvider', () => ({ useBranding: () => ({ nom: 'ACRA', baseline: '' }) }))
vi.mock('@/components/GlobalSearch', () => ({ default: () => null }))
vi.mock('@/components/OrgSwitcher', () => ({ default: () => null }))
vi.mock('@/components/ATraiterLien', () => ({ default: () => null }))
vi.mock('@/lib/use-filtres-url', async () => {
  const { useState } = await import('react')
  return { useFiltresUrl: () => useState<Record<string, unknown>>({}) }
})
vi.mock('@/components/NouvelleAnalyseMenu', () => ({ default: () => null }))
vi.mock('@/components/ProjetsSuivi', () => ({ default: () => null }))
vi.mock('@/components/HeatmapGridHtml', () => ({ default: () => null }))

import KriPage from '@/app/kri/page'
import CampagnesPage from '@/app/campagnes/page'
import Navbar from '@/components/Navbar'
import PilotageGrc from '@/components/PilotageGrc'
import EntitesRolesManager from '@/components/EntitesRolesManager'
import { NAV_MODULES_STORAGE_KEY, __resetNavModulesCacheForTest } from '@/lib/nav-modules-cache'

let reponses: Record<string, unknown> = {}
beforeEach(() => {
  ctx.user = { id: 'u1', name: 'Alice', role: 'ANALYSTE' }; ctx.effectif = 'RSSI'
  localStorage.clear(); __resetNavModulesCacheForTest(); reponses = {}
  vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: true, status: 200, json: async () => reponses[String(u).split('?')[0]] ?? {} })))
})

describe('n° 1 — KRI et campagnes RCSA : droits sur le rôle effectif', () => {
  const props = async (page: () => Promise<React.JSX.Element>) => {
    ctx.props = null
    await act(async () => { render(await page()) })
    return ctx.props!
  }
  it.each(['RSSI', 'CONTROLEUR'])('%s invité (rôle de compte Analyste) : boutons présents', async role => {
    ctx.effectif = role
    expect((await props(KriPage)).canDefine).toBe(true)
    expect(await props(CampagnesPage)).toMatchObject({ canPilot: true, canCote: true })
  })
  it('LECTEUR dans l’organisation, ADMIN de compte : boutons absents', async () => {
    ctx.user = { ...ctx.user, role: 'ADMIN' }; ctx.effectif = 'LECTEUR'
    expect((await props(KriPage)).canDefine).toBe(false)
    expect(await props(CampagnesPage)).toMatchObject({ canPilot: false, canCote: false })
  })
  it('tableau de bord : compteur « À approuver » et raccourci d’approbation sur le rôle effectif', () => {
    const s = readFileSync('src/app/dashboard/page.tsx', 'utf8')
    expect(s).toMatch(/const peutApprouver = .*roleEffectif/)
    expect(s).toMatch(/\.\.\.\(peutApprouver\s*\?/)
    expect(s).toMatch(/stats\.soumises > 0 && peutApprouver &&/)
  })
})

describe('Menu — rôle effectif dans l’organisation active', () => {
  const MODULES = { registreRisquesActive: true, homologationsActive: true }
  const menu = async (role: string | undefined) => {
    reponses['/api/modules'] = { ...MODULES, role }
    await act(async () => { render(<Navbar />) })
    return within(document.getElementById('mobile-main-navigation')!)
  }
  const GOUVERNANCE = [fr.nav.homologations, fr.nav.derogations, fr.nav.documents, fr.nav.referentiels]
  it.each(['ADMIN', 'RSSI'])('%s d’organisation, Analyste de compte : modules de gouvernance présents', async role => {
    const m = await menu(role)
    for (const nom of GOUVERNANCE) expect(m.getByRole('link', { name: nom, hidden: true })).toBeTruthy()
  })
  it('RSSI de compte, LECTEUR dans l’organisation : modules de gouvernance absents, pas de lien Configuration', async () => {
    ctx.user = { ...ctx.user, role: 'RSSI' }
    const m = await menu('LECTEUR')
    for (const nom of GOUVERNANCE) expect(m.queryByRole('link', { name: nom, hidden: true })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Menu utilisateur/ }))
    expect(screen.queryByRole('menuitem', { name: fr.parametres.titre })).toBeNull()
  })
  it('l’espace d’instance reste réservé au super-admin de compte', async () => {
    await menu('ADMIN')
    fireEvent.click(screen.getByRole('button', { name: /Menu utilisateur/ }))
    expect(screen.queryByRole('menuitem', { name: fr.nav.admin })).toBeNull()
    expect(screen.getByRole('menuitem', { name: fr.parametres.titre })).toBeTruthy()
  })
  it('le rôle est conservé dans le cache du menu (pas de réorganisation au rechargement)', async () => {
    await menu('RSSI')
    expect(JSON.parse(localStorage.getItem(NAV_MODULES_STORAGE_KEY)!).modules.role).toBe('RSSI')
  })
})

describe('n° 6 — cockpit : destinations cohérentes avec les chiffres', () => {
  it('contrôles sous 80 % → /controles ; incidents ouverts → signalés et qualifiés', async () => {
    const vide = totauxRisques({ total: 0, eleve: 0, moyen: 0, faible: 0, nonCote: 0 })
    reponses['/api/grc/rollup'] = {
      active: true, orgCount: 1, modules: { incidents: true, controles: true, audit: false, appetit: false, kri: false, reglementaire: false }, parOrg: [],
      consolide: {
        risques: vide, actions: { total: 0, faits: 0, enCours: 0, aFaire: 0, enRetard: 0, tauxAvancement: 0 },
        incidents: { total: 5, ouverts: 3, perteNette: 0, aQualifier: 0 }, controles: { controles: 2, evaluees: 2, conformes: 1, anomalies: 1, tauxConformite: 50 },
      },
    }
    render(<PilotageGrc lireConformite={false} />)
    fireEvent.click(await screen.findByRole('button', { name: n => n.includes(fr.pilotage.verdictAlertes) }))
    expect(screen.getByRole('link', { name: 'Contrôles sous 80 % de conformité' })).toHaveAttribute('href', '/controles')
    expect(screen.getByRole('link', { name: new RegExp(fr.pilotage.incidentsOuverts) })).toHaveAttribute('href', '/incidents?statut=OUVERTS')
  })
})

describe('n° 7 — /configuration?section=', () => {
  const E = fr.parametres.entrees
  const ouvrir = async (section: string, activeRole: string) => {
    reponses['/api/org/active'] = { activeOrgId: 'o1', activeRole }
    window.history.replaceState(null, '', `/configuration?section=${section}`)
    const { default: Page } = await import('@/app/configuration/page')
    render(<Page />)
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    window.history.replaceState(null, '', '/')
  }
  const actif = (nom: string) => screen.getByRole('link', { name: nom, current: 'page', hidden: true }) !== null
  // Anciennes adresses comprises : « options », « exemples », « projets » et « ecosysteme » mènent à leur nouvelle section.
  it.each([['options', E.modules.nom], ['modules', E.modules.nom], ['exemples', E.modeles.nom], ['projets', E.modeles.nom], ['ecosysteme', E.echelles.nom], ['echelles', E.echelles.nom]])('%s ouvre sa section (ADMIN)', async (section, nom) => {
    await ouvrir(section, 'ADMIN')
    expect(actif(nom)).toBe(true)
  })
  it('options demandé sans être administrateur, ou section inconnue : « Échelles »', async () => {
    await ouvrir('options', 'ANALYSTE')
    expect(actif(E.echelles.nom)).toBe(true)
  })
  it('les textes qui parlent des modules pointent vers la section des modules', () => {
    for (const f of ['src/components/RgpdOnglets.tsx', 'src/components/PetiteStructureGuide.tsx', 'src/components/workshops/Atelier1.tsx']) {
      const s = readFileSync(f, 'utf8')
      expect(s, f).toContain('href="/configuration?section=modules"')
      expect(s, f).not.toContain('href="/configuration"')
    }
  })
})

describe('n° 8 — invitation : description du rôle choisi', () => {
  it('changer le rôle change la phrase', async () => {
    reponses['/api/organizations/o1/entites'] = { entites: [{ id: 'o1', nom: 'Org', parentId: null, actif: true, depth: 0, isRoot: true, membres: 1, analyses: 0 }] }
    render(<EntitesRolesManager orgId="o1" />)
    fireEvent.click(await screen.findByRole('button', { name: /Org/ }))
    await waitFor(() => expect(screen.getByText(fr.roleDescriptions.ANALYSTE)).toBeInTheDocument())
    const liste = screen.getByRole('combobox', { name: fr.entites.roleLabel })
    expect(liste).toHaveAccessibleDescription(fr.roleDescriptions.ANALYSTE)
    fireEvent.change(liste, { target: { value: 'DPO' } })
    expect(screen.getByText(fr.roleDescriptions.DPO)).toBeInTheDocument()
    expect(screen.queryByText(fr.roleDescriptions.ANALYSTE)).toBeNull()
  })
})
