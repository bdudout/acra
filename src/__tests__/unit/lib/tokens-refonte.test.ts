// Refonte 2026-12 : palette (encre, indigo, fond, thème sombre) portée par les variables existantes, contrastes WCAG.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/contrast-color'

const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')
const clair = css.slice(css.indexOf('@theme {'), css.indexOf('\n}\n', css.indexOf('@theme {')))
const debutSombre = css.indexOf('\n.dark {')
const sombre = debutSombre < 0 ? '' : css.slice(debutSombre, css.indexOf('\n}\n', debutSombre))
const variable = (bloc: string, nom: string) => bloc.match(new RegExp(`--color-${nom}:\\s*(#[0-9a-fA-F]{6})`))?.[1].toLowerCase()
const regle = (classe: string) => css.match(new RegExp(`\\.dark \\.${classe}\\s*\\{[^}]*?(#[0-9a-fA-F]{6})`))?.[1].toLowerCase() as string

describe('palette de la refonte', () => {
  it('clair : encre, fond et indigo', () => {
    expect(variable(clair, 'gray-900')).toBe('#17243a')
    expect(variable(clair, 'gray-50')).toBe('#f8fafc')
    expect(variable(clair, 'ebios-700')).toBe('#4338ca')
  })
  it('sombre : fond, surface et accent', () => {
    expect(variable(sombre, 'gray-950')).toBe('#10192a')
    expect(variable(sombre, 'gray-800')).toBe('#18253b')
    expect(variable(sombre, 'ebios-300')).toBe('#b9b4ff')
    expect(regle('bg-white')).toBe('#18253b')
    expect(regle('bg-gray-50')).toBe('#10192a')
    expect(regle('text-ebios-700')).toBe('#b9b4ff')
  })
  it('sombre : textes ≥ 4,5:1 sur toutes les surfaces', () => {
    const fonds = ['bg-white', 'bg-gray-50', 'bg-gray-100', 'bg-gray-200'].map(regle)
    for (const texte of ['text-gray-900', 'text-gray-700', 'text-gray-600', 'text-gray-500', 'text-ebios-700', 'text-ebios-600'])
      for (const fond of fonds) expect(contrastRatio(regle(texte), fond), `${texte} sur ${fond}`).toBeGreaterThanOrEqual(4.5)
  })
  it('sombre : contour des champs ≥ 3:1 sur la surface', () => {
    expect(contrastRatio(regle('border-gray-300'), regle('bg-white'))).toBeGreaterThanOrEqual(3)
  })
  it('sombre : les utilitaires de menu portent leur propre fond (les surcharges .dark .bg-white ne les atteignent pas)', () => {
    const menu = css.slice(css.indexOf('@utility menu-flottant'), css.indexOf('@utility menu-element'))
    expect(menu).toMatch(/\.dark & \{ @apply [^}]*bg-gray-800/)
  })
  it('un cadre commun de 1180 px, marge de 4 % et 16 px au moins', () => {
    const c = css.slice(css.indexOf('@utility cadre'), css.indexOf('}', css.indexOf('@utility cadre')))
    expect(c).toMatch(/width:\s*min\(1180px,\s*92%,\s*calc\(100% - 2rem\)\)/)
    expect(c).toMatch(/margin-inline:\s*auto/)
  })
})
