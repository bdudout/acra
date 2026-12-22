import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'

// Un serveur peut héberger d'autres sites derrière le même Caddy. Ils vivent dans `caddy-sites/`
// (hors dépôt), pour que le contrôle « fichiers du serveur = révision » ne les efface jamais.
const lire = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')

describe('Caddy — sites locaux du serveur', () => {
  it('le Caddyfile importe le dossier des sites locaux', () => {
    expect(lire('Caddyfile')).toMatch(/^import \/etc\/caddy\/sites-locaux\/\*\.caddy$/m)
  })

  it('la composition de démo monte ce dossier en lecture seule', () => {
    expect(lire('docker-compose.demo.yml')).toContain('./caddy-sites:/etc/caddy/sites-locaux:ro')
  })

  it('les fichiers locaux ne sont pas versionnés', () => {
    expect(lire('.gitignore')).toMatch(/^\/?caddy-sites\/?\*?/m)
  })
})
