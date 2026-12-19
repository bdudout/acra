// Rejeu 12 (2026-12-17) : KO-R12-1 (liste TIC du registre déborde à 375 px), KO-R12-2 (barre d'actions du registre TIC),
// KO-R12-3 (textes gray-400 à 2,6:1 sur les écrans de prise en main).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const lire = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('KO-R12-1 — liste « famille TIC » du registre des risques', () => {
  it('a une largeur bornée à celle de sa carte', () => {
    const s = lire('src/components/RegistreRisques.tsx')
    const i = s.indexOf('id="registre-famille-tic"')
    expect(s.slice(i, i + 400)).toMatch(/w-full|max-w-full/)
  })
})

describe('KO-R12-2 — barre d\'actions du registre TIC', () => {
  it('passe à la ligne sur mobile', () => {
    const s = lire('src/components/RegistreTicManager.tsx')
    expect(s).toMatch(/<div className="flex flex-wrap items-center gap-2">\s*\{\/\* eslint-disable-next-line @next\/next\/no-html-link-for-pages/)
  })
})

describe('KO-R12-3 — textes secondaires lisibles', () => {
  it('RegistreTicManager et la déclaration d\'incident n\'emploient plus text-gray-400', () => {
    expect(lire('src/components/RegistreTicManager.tsx')).not.toMatch(/(?<![\w:-])text-gray-400/)
    expect(lire('src/components/IncidentsManager.tsx')).not.toMatch(/(?<![\w:-])text-gray-400/)
  })
  it('le message vide du registre TIC n\'est pas en gray-500 en sombre (3,03:1)', () => {
    expect(lire('src/components/RegistreTicManager.tsx')).not.toMatch(/text-center text-gray-\d+ dark:text-gray-500/)
  })
})
