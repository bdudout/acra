import { existsSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isPublicPath } from '@/lib/public-paths'
import { urlPublique } from '@/lib/url-publique'
import robots, { dynamic as dynRobots } from '@/app/robots'
import sitemap, { dynamic as dynSitemap } from '@/app/sitemap'

// Recette du 2026-12-28 : robots.txt et sitemap.xml renvoyaient vers la connexion, avec une adresse figée à la construction.
describe('référencement du site public', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('robots.txt et sitemap.xml se lisent sans connexion, au chemin exact', () => {
    expect(isPublicPath('/robots.txt')).toBe(true)
    expect(isPublicPath('/sitemap.xml')).toBe(true)
    expect(isPublicPath('/robots.txt/x')).toBe(false)
  })
  it('adresse lue à l’exécution : variable publique, puis NEXTAUTH_URL', () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL', '')
    vi.stubEnv('NEXTAUTH_URL', 'https://grc.exemple.fr/')
    expect(urlPublique()).toBe('https://grc.exemple.fr')
    expect(robots().sitemap).toBe('https://grc.exemple.fr/sitemap.xml')
    vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://public.exemple.fr')
    expect(sitemap()[0].url).toBe('https://public.exemple.fr')
    vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'pas une adresse')
    expect(urlPublique()).toBe('https://grc.exemple.fr')
    expect([dynRobots, dynSitemap]).toEqual(['force-dynamic', 'force-dynamic'])
  })
  it('chaque page du plan de site existe et est publique', () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://public.exemple.fr')
    for (const { url } of sitemap()) {
      const chemin = new URL(url).pathname
      expect(isPublicPath(chemin), chemin).toBe(true)
      expect(existsSync(`src/app${chemin === '/' ? '' : chemin}/page.tsx`), chemin).toBe(true)
    }
  })
})
