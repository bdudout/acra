/**
 * DeployerPage.test.tsx — page publique « Installer ACRA chez vous ».
 *
 * Verrouille : en suivant les commandes affichées, on obtient un compte pour se connecter ; le guide lié est
 * celui de l'installation (pas celui du site de démonstration), dans la langue du visiteur ; aucun texte
 * français en dur ; le nombre de rôles annoncé est le vrai.
 */
import { readFileSync } from 'node:fs'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DeployerPage from '@/app/deployer/page'
import { getT, LOCALES, type Locale } from '@/lib/i18n'
import { libellePalier } from '@/lib/niveaux-risque-i18n'

let locale: Locale = 'fr'
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ locale, setLocale: vi.fn(), t: getT(locale) }),
}))
afterEach(cleanup)

const afficher = (l: Locale) => { locale = l; return render(<DeployerPage />).container.textContent ?? '' }

describe('page Déployer', () => {
  it.each(LOCALES)('%s : la création du premier compte figure après le démarrage', l => {
    const texte = afficher(l)
    const demarrage = texte.indexOf('docker compose up -d')
    expect(demarrage).toBeGreaterThan(-1)
    expect(texte.indexOf('scripts/create-admin.mjs admin@example.com SUPER_ADMIN')).toBeGreaterThan(demarrage)
  })

  it.each(LOCALES)('%s : le guide ouvre la section d’installation du README de la langue, qui existe', l => {
    afficher(l)
    const href = decodeURI(screen.getByRole('link', { name: getT(l).deployPage.guideCta }).getAttribute('href')!)
    const m = href.match(/blob\/main\/(README[a-z.]*\.md)#(.+)$/)
    expect(m, href).not.toBeNull()
    expect(m![1]).toBe(l === 'fr' ? 'README.md' : `README.${l}.md`)
    // Ancre GitHub : minuscules, emoji et ponctuation retirés, espaces en tirets.
    const ancres = readFileSync(m![1], 'utf8').split('\n').filter(x => /^#{2,3} /.test(x))
      .map(x => x.replace(/^#+ /, '').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-'))
    expect(ancres).toContain(m![2])
  })

  it.each(LOCALES)('%s : annonce le nombre réel de rôles', l => {
    const bloc = readFileSync('prisma/schema.prisma', 'utf8').match(/enum UserRole \{([\s\S]*?)\n\}/)![1]
    const nb = bloc.split('\n').filter(x => /^\s*[A-Z_]+/.test(x)).length
    expect(getT(l).deployPage.arch.authentification.v).toContain(String(nb))
  })

  it.each(LOCALES.filter(l => l !== 'fr'))('%s : aucun texte français en dur', l => {
    expect(afficher(l)).not.toMatch(/Base de données|Dépendances|Aucune —|Go RAM|sauvegardes régulières|génère les|ou Nginx|ou Ubuntu|rôles/)
  })
})

describe('exemple d’analyse de l’accueil', () => {
  it.each(LOCALES)('%s : un score de 12 est Critique et un score de 8 Majeur', l => {
    const attendu = `${libellePalier('Critique', l)} → ${libellePalier('Majeur', l)}`
    expect(getT(l).landing.modules.items.analyses.detail).toContain(attendu)
  })
})
