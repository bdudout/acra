// ─── Menu de l'espace « Paramètres » (PUR) ────────────────────────────────────
// Un seul menu pour tous les écrans de réglage : configuration de l'organisation, administration, connexions, plateforme.
// Les adresses d'origine restent valables. Affichage seulement : chaque écran et chaque API gardent leur propre contrôle.
// Testé : parametres-nav.test.ts.
import { isAdminRole, type UserRole } from './permissions'

export type CleSection = 'organisation' | 'methode' | 'modules' | 'donnees' | 'connexions' | 'plateforme'
export type CleParametre =
  | 'secteurs' | 'entites' | 'utilisateurs' | 'audit'
  | 'echelles' | 'listes' | 'vocabulaire' | 'modeles'
  | 'modules'
  | 'importer' | 'corbeille' | 'stockage'
  | 'assistants' | 'cles'
  | 'plateforme' | 'organisations' | 'instance' | 'securite' | 'emails' | 'journalisation' | 'demo'

export interface EntreeParametre { cle: CleParametre; href: string }
export interface SectionParametres { cle: CleSection; entrees: EntreeParametre[] }

/** Sections servies par /configuration?section=… (sans rechargement). */
export const SECTIONS_CONFIGURATION = ['echelles', 'modeles', 'listes', 'modules', 'secteurs'] as const
export type SectionConfiguration = (typeof SECTIONS_CONFIGURATION)[number]

/** Anciens noms d'onglets, encore présents dans des liens enregistrés. */
const ANCIENS: Record<string, SectionConfiguration> = { options: 'modules', exemples: 'modeles', projets: 'modeles', ecosysteme: 'echelles' }

/** Sections réservées à l'administrateur de l'organisation (les autres se consultent en lecture seule). */
const RESERVEES: readonly SectionConfiguration[] = ['listes', 'modules', 'secteurs']

/** Section demandée dans l'adresse ; inconnue ou interdite ⇒ « Échelles ». */
export function sectionConfiguration(demandee: string | null | undefined, estAdmin: boolean): SectionConfiguration {
  const s = SECTIONS_CONFIGURATION.find(x => x === demandee) ?? ANCIENS[demandee ?? ''] ?? 'echelles'
  return RESERVEES.includes(s) && !estAdmin ? 'echelles' : s
}

/**
 * Menu visible. `roleOrg` : rôle dans l'organisation active (configuration, assistants, clés) ; `roleCompte` : rôle du compte,
 * seul reconnu par l'espace /admin (utilisateurs, corbeille, stockage, journal d'audit, plateforme).
 */
export function menuParametres({ roleOrg, roleCompte, demo = false }: { roleOrg: UserRole; roleCompte: UserRole; demo?: boolean }): SectionParametres[] {
  if (roleOrg === 'LECTEUR' && !isAdminRole(roleCompte)) return []
  const adminOrg = isAdminRole(roleOrg)
  const adminCompte = isAdminRole(roleCompte)
  const superAdmin = roleCompte === 'SUPER_ADMIN'
  const si = (visible: boolean, cle: CleParametre, href: string): EntreeParametre[] => (visible ? [{ cle, href }] : [])
  const section = (s: SectionConfiguration) => `/configuration?section=${s}`
  const sections: SectionParametres[] = [
    { cle: 'organisation', entrees: [
      ...si(adminOrg, 'secteurs', section('secteurs')),
      ...si(adminOrg, 'entites', '/configuration/entites'),
      ...si(adminCompte, 'utilisateurs', '/admin/users'),
      ...si(adminCompte, 'audit', '/admin/audit'),
    ] },
    { cle: 'methode', entrees: [
      ...si(true, 'echelles', section('echelles')),
      ...si(adminOrg, 'listes', section('listes')),
      ...si(adminOrg, 'vocabulaire', '/configuration/personnalisation'),
      ...si(true, 'modeles', section('modeles')),
    ] },
    { cle: 'modules', entrees: si(adminOrg, 'modules', section('modules')) },
    { cle: 'donnees', entrees: [
      ...si(true, 'importer', '/configuration/importer'),
      ...si(adminCompte, 'corbeille', '/admin/recovery'),
      ...si(adminCompte, 'stockage', '/admin/storage'),
    ] },
    { cle: 'connexions', entrees: [
      ...si(adminOrg, 'assistants', '/mcp-activite'),
      ...si(adminOrg, 'cles', '/configuration/connexions'),
    ] },
    { cle: 'plateforme', entrees: superAdmin ? [
      { cle: 'plateforme', href: '/admin' }, { cle: 'organisations', href: '/admin/organizations' }, { cle: 'instance', href: '/admin/instance' },
      { cle: 'securite', href: '/admin/security' }, { cle: 'emails', href: '/admin/smtp' }, { cle: 'journalisation', href: '/admin/journalisation' },
      ...si(demo, 'demo', '/admin/demo'),
    ] : [] },
  ]
  return sections.filter(s => s.entrees.length > 0)
}

const normaliser = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** Filtre du menu : chaque mot doit se retrouver dans le libellé, les mots-clés ou le titre de la section. */
export function filtrerParametres(sections: SectionParametres[], recherche: string, texte: (cle: CleParametre) => string, titre: (cle: CleSection) => string): SectionParametres[] {
  const mots = normaliser(recherche).split(/\s+/).filter(Boolean)
  if (!mots.length) return sections
  return sections
    .map(s => ({ ...s, entrees: s.entrees.filter(e => { const t = normaliser(`${texte(e.cle)} ${titre(s.cle)}`); return mots.every(m => t.includes(m)) }) }))
    .filter(s => s.entrees.length > 0)
}
