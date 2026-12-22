// ─── Revues d'habilitations (recertification) : hors périmètre release ────────
// Le module n'a pas d'écran (/recertification renvoie 404). Aucun lien interne ne
// doit y mener : ni la barre de navigation, ni une page, ni un composant, ni une lib.
// Les données et le schéma (OrganizationConfig.recertificationActive) sont conservés.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import { buildNav, type NavModules } from '@/lib/navigation'

const SRC = join(__dirname, '..', '..', '..')

function fichiers(dir: string, out: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom)
    if (statSync(p).isDirectory()) {
      if (nom === '__tests__' || nom === 'node_modules') continue
      out.push(p)
      fichiers(p, out)
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(nom)) out.push(p)
  }
  return out.filter(f => !statSync(f).isDirectory())
}

describe('recertification — aucun lien vers une page inexistante', () => {
  it('la page /recertification n’existe pas (module non livré)', () => {
    expect(existsSync(join(SRC, 'app', 'recertification'))).toBe(false)
  })

  it('aucun fichier source ne contient de lien interne vers /recertification', () => {
    const fautifs = fichiers(SRC)
      .filter(f => /["'`(]\/recertification\b/.test(readFileSync(f, 'utf8')))
      .map(f => relative(SRC, f))
    expect(fautifs).toEqual([])
  })

  it('la navigation ne propose jamais le module, même activé', () => {
    const tout: NavModules = {
      registre: true, incidents: true, controles: true, audit: true, kri: true, reglementaire: true,
      profilsOperationnels: true, projets: true, homologations: true, recertification: true, registreIa: true,
      campagnesRcsa: true, appetence: true, rapportsGrc: true, rapportsAccessibles: true, strategie: true,
    }
    for (const role of ['ADMIN', 'RSSI', 'RISK_MANAGER', 'CONFORMITE', 'METIER'] as const) {
      const cles: string[] = buildNav(role, tout).entries.flatMap(e => (e.kind === 'link' ? [e.key] : e.items))
      expect(cles).not.toContain('recertification')
    }
  })
})
