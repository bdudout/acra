/**
 * Rejeu v2 de la recette 2026-12-16 :
 * - KO-R4 (mobile 375 px) : /configuration > Échelles > Aperçu déborde (fieldset sans min-w-0) ; l'onglet
 *   « Référentiels et options » déborde en allemand (libellé de secteur sans min-w-0 ni break-words).
 *   jsdom ne calcule pas la mise en page : contrôle des classes de structure, dans les 5 langues.
 * - O4 : le menu « … » de qualité d'une ligne du registre (dans un `card overflow-x-auto`) était rogné à gauche :
 *   il est désormais rendu hors du conteneur (portail, position fixe mesurée et bornée au viewport).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fireEvent, render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const i18n = vi.hoisted(() => ({ locale: 'fr' as string }))
vi.mock('@/lib/i18n/context', async () => {
  const mods = {
    fr: (await import('@/lib/i18n/fr')).fr, en: (await import('@/lib/i18n/en')).en, de: (await import('@/lib/i18n/de')).de,
    es: (await import('@/lib/i18n/es')).es, it: (await import('@/lib/i18n/it')).it,
  } as Record<string, unknown>
  return { useTranslation: () => ({ t: mods[i18n.locale], locale: i18n.locale, setLocale: () => {} }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

import SecteursMasquesEditor from '@/components/SecteursMasquesEditor'
import QualiteDonnee from '@/components/QualiteDonnee'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
afterEach(() => { cleanup(); i18n.locale = 'fr' })

describe('KO-R4 — /configuration à 375 px', () => {
  it('Échelles : le fieldset des onglets (dont l’Aperçu) peut rétrécir (min-w-0)', () => {
    expect(src('src/app/configuration/page.tsx')).toMatch(/<fieldset disabled=\{!peutEditerEchelles\} className=\{`min-w-0\b/)
  })
  it('Référentiels et options : le fieldset des patterns peut rétrécir, ses libellés passent à la ligne', () => {
    const s = src('src/app/configuration/page.tsx')
    expect(s).toMatch(/<fieldset className="mt-5 min-w-0">/)
    expect(s).toMatch(/<span className="min-w-0 break-words">\{patternLabel\(pattern\.code, locale\)\}<\/span>/)
  })
  it.each(['fr', 'en', 'de', 'es', 'it'])('secteurs masqués (%s) : fieldset min-w-0, libellés min-w-0 + break-words', (loc) => {
    i18n.locale = loc
    const { container } = render(<SecteursMasquesEditor initial={[]} />)
    expect(container.querySelector('fieldset')?.className).toMatch(/\bmin-w-0\b/)
    const libelles = container.querySelectorAll('label')
    expect(libelles.length).toBeGreaterThan(10)
    libelles.forEach(l => {
      expect(l.className).toMatch(/\bmin-w-0\b/)
      const texte = l.querySelector('span')
      expect(texte?.className).toMatch(/\bmin-w-0\b/)
      expect(texte?.className).toMatch(/\bbreak-words\b/)
      expect(texte?.textContent?.length).toBeGreaterThan(0)
    })
  })
})

describe('O4 — menu « … » de qualité rendu hors du conteneur défilant', () => {
  it('le menu est porté dans document.body, en position fixe, borné à gauche du viewport', () => {
    render(
      <div data-testid="tableau" className="card overflow-x-auto">
        <QualiteDonnee cibleType="RISK_ITEM" cibleId="r1" statut="BROUILLON" contestee={false} peutDemander />
      </div>,
    )
    const declencheur = screen.getByRole('button', { name: 'Actions sur la qualité de la donnée' })
    // Déclencheur collé au bord gauche : un menu ancré à droite déborderait à gauche.
    declencheur.getBoundingClientRect = () => ({ left: 10, right: 30, top: 100, bottom: 120, width: 20, height: 20, x: 10, y: 100, toJSON: () => ({}) })
    fireEvent.click(declencheur)
    const menu = screen.getByRole('menu')
    expect(screen.getByTestId('tableau').contains(menu)).toBe(false)
    expect(menu.parentElement).toBe(document.body)
    expect(menu.style.position).toBe('fixed')
    expect(Number.parseFloat(menu.style.left)).toBeGreaterThanOrEqual(8)
    expect(menu.style.visibility).toBe('visible')
    // Toujours utilisable au clavier : focus sur la 1re action, Échap referme et rend le focus.
    expect(document.activeElement).toBe(screen.getAllByRole('menuitem')[0])
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(declencheur)
  })
})

describe('KO-R4bis : SectorSettings (onglet Référentiels et options, allemand) ne déborde pas à 375 px', () => {
  const src = readFileSync(join(process.cwd(), 'src/components/SectorSettings.tsx'), 'utf8')
  it('la grille est à une colonne en mobile et ses éléments sont réductibles (min-w-0)', () => {
    expect(src).toMatch(/grid-cols-1[^"]*sm:grid-cols-2/)
    expect(src).toMatch(/flex min-w-0 items-center justify-between gap-2 rounded-lg border/)
  })
})
