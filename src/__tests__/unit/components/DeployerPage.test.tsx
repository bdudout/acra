/**
 * DeployerPage.test.tsx — page publique « Installer ACRA chez vous ».
 *
 * Verrouille : en suivant les commandes affichées, on obtient un compte pour se connecter ; le guide lié est
 * celui de l'installation (pas celui du site de démonstration), dans la langue du visiteur ; aucun texte
 * français en dur ; le nombre de rôles annoncé est le vrai.
 */
import { existsSync, readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DeployerPage from '@/app/deployer/page'
import { getT, LOCALES, type Locale } from '@/lib/i18n'
import { libellePalier } from '@/lib/niveaux-risque-i18n'

let locale: Locale = 'fr'
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ locale, setLocale: vi.fn(), t: getT(locale) }),
}))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const afficher = (l: Locale) => { locale = l; return render(<DeployerPage />).container.textContent ?? '' }

const GITHUB = 'https://github.com/bdudout/acra'
const commandes = () => [...document.querySelectorAll('ol code')].map(c => c.textContent)
const choisir = (cle: 'poste' | 'organisation' | 'ha') => fireEvent.click(screen.getByRole('radio', { name: getT(locale).deployPage.parcours[cle].nom }))
const copier = (n: number) => screen.getByRole('button', { name: getT(locale).deployPage.copie.copierEtape.replace('{n}', String(n)) })

describe('page Déployer', () => {
  it.each(LOCALES)('%s : par défaut, l’installation pour une organisation, premier compte après le démarrage', l => {
    afficher(l)
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect(screen.getByRole('radio', { name: getT(l).deployPage.parcours.organisation.nom })).toBeChecked()
    expect(commandes()).toEqual([
      `git clone ${GITHUB}.git && cd acra`,
      './scripts/setup.sh',
      'docker compose -f docker-compose.yml -f docker-compose.production.yml up -d --build',
      'docker compose exec app node scripts/create-admin.mjs admin@example.com SUPER_ADMIN',
    ])
  })

  it('essai sur un ordinateur : réglages sans question, démarrage simple, adresse locale', () => {
    afficher('fr')
    choisir('poste')
    expect(commandes().slice(1, 3)).toEqual(['./scripts/setup.sh --auto', 'docker compose up -d'])
    expect(screen.getByRole('link', { name: 'http://localhost:3000' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(getT('fr').deployPage.parcours.poste.nom)
  })

  it('haute disponibilité : aucune commande, le guide dédié', () => {
    afficher('fr')
    choisir('ha')
    expect(commandes()).toEqual([])
    expect(screen.getByRole('link', { name: new RegExp(getT('fr').deployPage.haCta) })).toHaveAttribute('href', `${GITHUB}/blob/main/docs/deploiement-haute-disponibilite.md`)
  })

  it('les commandes et le guide affichés existent dans le dépôt', () => {
    for (const f of ['scripts/setup.sh', 'scripts/create-admin.mjs', 'docker-compose.yml', 'docker-compose.production.yml', 'docs/deploiement-haute-disponibilite.md']) expect(existsSync(f), f).toBe(true)
    expect(readFileSync('scripts/setup.sh', 'utf8')).toContain('--auto')
    expect(readFileSync('docker-compose.production.yml', 'utf8')).toContain('127.0.0.1:3000:3000')
    expect(readFileSync('scripts/create-admin.mjs', 'utf8')).toContain("'SUPER_ADMIN'")
  })

  it('copie la commande et l’annonce', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    afficher('fr')
    await act(async () => { fireEvent.click(copier(2)) })
    expect(writeText).toHaveBeenCalledWith('./scripts/setup.sh')
    expect(screen.getByRole('status')).toHaveTextContent(getT('fr').deployPage.copie.reussie)
    expect(copier(2)).toHaveTextContent(getT('fr').deployPage.copie.copie)
  })

  it('copie refusée : sélectionne la commande et explique quoi faire', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error('refus')) } })
    afficher('fr')
    await act(async () => { fireEvent.click(copier(2)) })
    expect(window.getSelection()?.toString()).toBe('./scripts/setup.sh')
    expect(screen.getByRole('status')).toHaveTextContent(getT('fr').deployPage.copie.refusee)
  })

  it('décrit le trajet des données en liste et propose la liste de contrôle', () => {
    afficher('fr')
    const p = getT('fr').deployPage
    const etapes = within(screen.getByRole('list', { name: p.schemaTitle })).getAllByRole('listitem').map(x => x.textContent)
    expect(etapes[0]).toBe(p.schema.utilisateurs)
    expect(etapes).toHaveLength(5)
    expect(screen.getAllByRole('checkbox')).toHaveLength(5)
    fireEvent.click(screen.getByRole('checkbox', { name: p.avant[0] }))
    expect(screen.getByRole('checkbox', { name: p.avant[0] })).toBeChecked()
  })

  it.each(LOCALES)('%s : le guide ouvre la section d’installation du README de la langue, qui existe', l => {
    afficher(l)
    const href = decodeURI(screen.getByRole('link', { name: new RegExp(getT(l).deployPage.guideCta) }).getAttribute('href')!)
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
