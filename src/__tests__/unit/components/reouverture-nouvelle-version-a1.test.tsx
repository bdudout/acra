// @vitest-environment jsdom
/**
 * Rejeu v2 de la recette 2026-12-16, A1 : un RISK_MANAGER qui rouvre une analyse approuvée arrivait sur « Accès non
 * autorisé » (la version EN_COURS n'est plus publiée et il n'a aucun partage). Les droits ne changent pas : POST
 * /revisions indique si son auteur voit encore la version (`visibleApres`) ; sinon, il est renvoyé vers la liste des
 * analyses avec le message « Nouvelle version vX.Y créée, rendue à l'auteur pour modification » (traduit ×5).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { destinationApresNouvelleVersion, PARAM_NOUVELLE_VERSION } from '@/lib/version-analyse'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

const i18n = vi.hoisted(() => ({ locale: 'fr' as string }))
vi.mock('@/lib/i18n/context', async () => {
  const mods = {
    fr: (await import('@/lib/i18n/fr')).fr, en: (await import('@/lib/i18n/en')).en, de: (await import('@/lib/i18n/de')).de,
    es: (await import('@/lib/i18n/es')).es, it: (await import('@/lib/i18n/it')).it,
  } as Record<string, unknown>
  return { useTranslation: () => ({ t: mods[i18n.locale], locale: i18n.locale, setLocale: () => {} }) }
})
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), params: new URLSearchParams() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: nav.refresh, push: nav.push, replace: nav.replace }),
  useSearchParams: () => nav.params,
  usePathname: () => '/analyses',
}))

import ResidualRisksPanel from '@/components/ResidualRisksPanel'
import RevisionPanel from '@/components/RevisionPanel'
import NouvelleVersionRendue from '@/components/NouvelleVersionRendue'
import { resumeRisquesResiduels } from '@/lib/acceptation-residuels'

afterEach(() => {
  cleanup(); vi.unstubAllGlobals(); i18n.locale = 'fr'
  nav.refresh.mockReset(); nav.push.mockReset(); nav.replace.mockReset(); nav.params = new URLSearchParams()
})

describe('destinationApresNouvelleVersion', () => {
  it('version encore visible (ADMIN, propriétaire, partage) : rester sur la fiche', () => {
    expect(destinationApresNouvelleVersion(true, '1.1')).toBeNull()
    expect(destinationApresNouvelleVersion(undefined, '1.1')).toBeNull()
  })
  it('version invisible pour qui l’a créée : liste des analyses avec la version', () => {
    expect(destinationApresNouvelleVersion(false, '1.1')).toBe(`/analyses?${PARAM_NOUVELLE_VERSION}=1.1`)
    expect(destinationApresNouvelleVersion(false, '2.0')).toBe(`/analyses?${PARAM_NOUVELLE_VERSION}=2.0`)
  })
})

describe('message traduit ×5', () => {
  it.each([['fr', fr], ['en', en], ['de', de], ['es', es], ['it', itLang]] as const)('%s : clé présente avec {version}', (_l, t) => {
    expect(t.analyses.nouvelleVersionRendue).toContain('{version}')
  })
  it('fr : libellé attendu', () => {
    expect(fr.analyses.nouvelleVersionRendue).toBe('Nouvelle version v{version} créée, rendue à l’auteur pour modification.')
  })
})

describe('NouvelleVersionRendue (liste des analyses)', () => {
  it('paramètre présent : message de statut avec la version', () => {
    nav.params = new URLSearchParams(`${PARAM_NOUVELLE_VERSION}=1.1`)
    render(<NouvelleVersionRendue />)
    expect(screen.getByRole('status')).toHaveTextContent(fr.analyses.nouvelleVersionRendue.replace('{version}', '1.1'))
  })
  it('rendu en tête de la liste des analyses', () => {
    expect(readFileSync(join(process.cwd(), 'src/components/AnalysesClient.tsx'), 'utf8')).toMatch(/<main id="main-content"[^\n]*\n\s*<NouvelleVersionRendue \/>/)
  })
  it('valeur non conforme ou absente : rien', () => {
    nav.params = new URLSearchParams(`${PARAM_NOUVELLE_VERSION}=<script>`)
    const { container } = render(<NouvelleVersionRendue />)
    expect(container).toBeEmptyDOMElement()
    cleanup(); nav.params = new URLSearchParams()
    expect(render(<NouvelleVersionRendue />).container).toBeEmptyDOMElement()
  })
})

const ok = (visibleApres: boolean) => vi.fn(async (_u: string, init?: RequestInit) => init?.method === 'POST'
  ? new Response(JSON.stringify({ version: '1.1', visibleApres, revision: { id: 'r1', version: '1.1', cycle: 'STRATEGIQUE', note: null, ateliers: [], createdAt: '2026-12-16T10:00:00.000Z' } }), { status: 200 })
  : new Response(JSON.stringify({ version: '1.0', revisions: [] }), { status: 200 }))

describe('« Rouvrir en nouvelle version » (ResidualRisksPanel)', () => {
  const props = { analyseId: 'a1', statut: 'ACCEPTES' as const, le: null, commentaire: null, canAct: true, gelActive: true, canReopen: true, locale: 'fr', statutAnalyse: 'APPROUVE', resume: resumeRisquesResiduels([{ niveauResiduel: 4 }]), risquesHref: '/x' }
  function stubLocation() {
    const loc = { assign: vi.fn(), reload: vi.fn() }
    vi.stubGlobal('location', loc)
    return loc
  }
  it('le RM ne voit plus la version EN_COURS : renvoyé vers la liste avec le message', async () => {
    vi.stubGlobal('fetch', ok(false))
    const loc = stubLocation()
    render(<ResidualRisksPanel {...props} />)
    fireEvent.click(screen.getByRole('button', { name: fr.residualRisks.reopen }))
    await waitFor(() => expect(loc.assign).toHaveBeenCalledWith(`/analyses?${PARAM_NOUVELLE_VERSION}=1.1`))
    expect(loc.reload).not.toHaveBeenCalled()
  })
  it('qui voit la version (ADMIN, propriétaire, partage) : rechargement de la fiche', async () => {
    vi.stubGlobal('fetch', ok(true))
    const loc = stubLocation()
    render(<ResidualRisksPanel {...props} />)
    fireEvent.click(screen.getByRole('button', { name: fr.residualRisks.reopen }))
    await waitFor(() => expect(loc.reload).toHaveBeenCalled())
    expect(loc.assign).not.toHaveBeenCalled()
  })
})

describe('« Nouvelle révision » (RevisionPanel)', () => {
  async function enregistrer() {
    render(<RevisionPanel analyseId="a1" initialVersion="1.0" canRevise />)
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle révision' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la révision' }))
  }
  it('version invisible : renvoi vers la liste avec le message', async () => {
    vi.stubGlobal('fetch', ok(false))
    await enregistrer()
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/analyses?${PARAM_NOUVELLE_VERSION}=1.1`))
    expect(nav.refresh).not.toHaveBeenCalled()
  })
  it('version visible : la fiche est rafraîchie sur place', async () => {
    vi.stubGlobal('fetch', ok(true))
    await enregistrer()
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled())
    expect(nav.push).not.toHaveBeenCalled()
  })
})
