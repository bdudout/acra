// v2-rejeu-6 (KO-R6-2) : à 375 px, la ligne « Propriétaire » du panneau de partage débordait (scrollWidth 380 à 415)
// pour l'analyste propriétaire : le conteneur du nom n'avait ni min-w-0 ni césure, le badge ne pouvait pas passer à la ligne.
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AccessPanel from '@/components/AccessPanel'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

const EMAIL = 'analyste.proprietaire.tres.long@organisation-exemple.example'

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } })))
})
afterEach(() => vi.unstubAllGlobals())

function classes(el: Element | null): string[] {
  return (el?.getAttribute('class') ?? '').split(/\s+/)
}

describe('AccessPanel — ligne du propriétaire sans débordement mobile (KO-R6-2)', () => {
  it('la ligne passe à la ligne, le texte se rétrécit et se coupe, l’e-mail est lisible sur le fond teinté', () => {
    render(<AccessPanel analyseId="a1" statut="EN_COURS" ownerId="u1" ownerName={null} ownerEmail={EMAIL}
      currentUserId="u1" currentUserRole="ANALYSTE" canManage canSubmit={false} canApprove={false} />)
    const badge = screen.getByText('Propriétaire')
    const ligne = badge.parentElement
    expect(classes(ligne)).toEqual(expect.arrayContaining(['flex-wrap', 'min-w-0']))
    const texte = ligne?.children[1] ?? null
    // v2-rejeu-8 §5 : comme pour les autres collaborateurs, le bloc nom/e-mail occupe la ligne à côté de l'avatar
    // sous 640 px et le badge passe dessous, au lieu de couper l'e-mail en plein mot.
    expect(classes(texte)).toEqual(expect.arrayContaining(['flex-1', 'min-w-[8rem]', 'basis-[calc(100%-2.75rem)]', 'sm:basis-0']))
    expect(classes(badge)).toEqual(expect.arrayContaining(['shrink-0']))
    // Le nom (repli sur l'e-mail) et l'e-mail se coupent aux limites de mots, et en dernier recours seulement dans un mot.
    const emails = screen.getAllByText(EMAIL, { exact: false })
    for (const e of emails) {
      expect(classes(e)).toEqual(expect.arrayContaining(['break-words']))
      expect(classes(e)).not.toContain('break-all')
    }
    // e-mail du propriétaire sur bg-ebios-50 : gray-500 = 4,33:1 → gray-600 (KO-R6-4)
    expect(classes(emails[emails.length - 1])).toContain('text-gray-600')
  })
})
