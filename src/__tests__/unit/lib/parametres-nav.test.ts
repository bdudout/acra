// Espace « Paramètres » : un seul menu, le même partout, selon les droits déjà en place.
import { describe, expect, it } from 'vitest'
import { filtrerParametres, menuParametres, sectionConfiguration, type CleParametre } from '@/lib/parametres-nav'
import type { UserRole } from '@/lib/permissions'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as italien } from '@/lib/i18n/it'

const cles = (roleOrg: UserRole, roleCompte: UserRole = roleOrg, demo = false) => menuParametres({ roleOrg, roleCompte, demo }).flatMap(s => s.entrees.map(e => e.cle))

describe('menuParametres', () => {
  it('administrateur d’organisation : utilisateurs, journal d’audit et corbeille enfin accessibles, sans la plateforme', () => {
    const c = cles('ADMIN')
    for (const k of ['secteurs', 'entites', 'utilisateurs', 'audit', 'echelles', 'listes', 'vocabulaire', 'modeles', 'modules', 'importer', 'corbeille', 'stockage', 'assistants', 'cles'] as const) expect(c).toContain(k)
    for (const k of ['plateforme', 'organisations', 'instance', 'securite', 'emails', 'journalisation', 'demo'] as const) expect(c).not.toContain(k)
  })
  it('administrateur dans l’organisation mais compte ordinaire : pas de lien vers /admin, que le serveur lui refuserait', () => {
    const m = menuParametres({ roleOrg: 'ADMIN', roleCompte: 'ANALYSTE' })
    expect(m.flatMap(s => s.entrees).filter(e => e.href.startsWith('/admin'))).toEqual([])
    expect(m.flatMap(s => s.entrees.map(e => e.cle))).toContain('modules')
  })
  it('autres rôles : consultation des échelles et des modèles, imports ; lecteur : rien', () => {
    for (const r of ['RSSI', 'RISK_MANAGER', 'ANALYSTE', 'METIER'] as const) expect(cles(r)).toEqual(['echelles', 'modeles', 'importer'])
    expect(cles('LECTEUR')).toEqual([])
  })
  it('super-administrateur : tout ; « Démo » seulement sur un site de démonstration', () => {
    expect(cles('SUPER_ADMIN')).toEqual(expect.arrayContaining(['modules', 'instance', 'securite']))
    expect(cles('SUPER_ADMIN')).not.toContain('demo')
    expect(cles('SUPER_ADMIN', 'SUPER_ADMIN', true)).toContain('demo')
  })
  it('chaque entrée est unique et nommée dans les cinq langues', () => {
    const toutes = cles('SUPER_ADMIN', 'SUPER_ADMIN', true)
    expect(new Set(toutes).size).toBe(toutes.length)
    for (const l of [fr, en, de, es, italien]) {
      const noms = toutes.map(k => l.parametres.entrees[k].nom)
      expect(noms.every(Boolean)).toBe(true); expect(new Set(noms).size).toBe(noms.length)
    }
  })
})

describe('sectionConfiguration', () => {
  it('anciens liens redirigés, section inconnue ou réservée ⇒ échelles', () => {
    expect(sectionConfiguration('options', true)).toBe('modules')
    expect(sectionConfiguration('exemples', false)).toBe('modeles')
    expect(sectionConfiguration('projets', false)).toBe('modeles')
    expect(sectionConfiguration('ecosysteme', false)).toBe('echelles')
    for (const s of ['options', 'modules', 'listes', 'secteurs', 'inconnue', null]) expect(sectionConfiguration(s, false)).toBe('echelles')
    expect(sectionConfiguration('listes', true)).toBe('listes')
  })
})

describe('filtrerParametres', () => {
  const m = menuParametres({ roleOrg: 'ADMIN', roleCompte: 'ADMIN' })
  const chercher = (q: string) => filtrerParametres(m, q, k => `${fr.parametres.entrees[k].nom} ${fr.parametres.entrees[k].mots}`, s => fr.parametres.sections[s]).flatMap(s => s.entrees.map(e => e.cle))
  it('sans accents ni majuscules, par mots-clés', () => {
    const attendu: [string, CleParametre][] = [['matrice', 'echelles'], ['DEROGATION', 'modules'], ['mcp', 'assistants'], ['webhook', 'cles'], ['excel', 'importer'], ['referentiel', 'listes']]
    for (const [q, k] of attendu) expect(chercher(q), q).toContain(k)
    expect(chercher('zzz')).toEqual([]); expect(chercher('  ')).toHaveLength(m.flatMap(s => s.entrees).length)
  })
})
