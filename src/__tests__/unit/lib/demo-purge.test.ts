import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
// Import relatif volontaire : sous Node 26 l'alias @/ casse vitest sur l'hôte.
import { DEMO_DEFAULTS, DEMO_PURGE_FK_GEREES, selectPurgeUnits, selectWarningUnits, needsPurgeWarning, purgeReason, demoWarningContent } from '../../../lib/demo'

const DAY = 24 * 60 * 60 * 1000
const now = new Date('2026-12-17T12:00:00Z')
const ilYa = (j: number) => new Date(now.getTime() - j * DAY)

// ─── Garde de schéma : la purge démo connaît toute clé étrangère bloquante ───
type Fk = { cle: string; cible: string; onDelete: string }

/** Relations porteuses de clé (`fields:`) du schéma, avec leur onDelete effectif. */
function clesEtrangeres(): Fk[] {
  const schema = readFileSync(join(process.cwd(), 'prisma/schema.prisma'), 'utf8')
  const fks: Fk[] = []
  for (const [, modele, corps] of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    for (const ligne of corps.split('\n')) {
      const m = ligne.match(/^\s*(\w+)\s+(\w+)(\??)\s+@relation\(([^)]*)\)/)
      if (!m || !/fields:/.test(m[4])) continue
      // Défaut Prisma : SetNull si la relation est facultative, Restrict sinon.
      const onDelete = m[4].match(/onDelete:\s*(\w+)/)?.[1] ?? (m[3] ? 'SetNull' : 'Restrict')
      fks.push({ cle: `${modele}.${m[1]}`, cible: m[2], onDelete })
    }
  }
  return fks
}

describe('purge démo — garde de schéma (clés étrangères)', () => {
  const fks = clesEtrangeres()

  it('lit bien le schéma (des relations vers Organization existent)', () => {
    expect(fks.filter(f => f.cible === 'Organization').length).toBeGreaterThan(20)
  })

  it('toute clé vers Organization est en cascade, ou gérée explicitement par la purge', () => {
    const nonGerees = fks
      .filter(f => f.cible === 'Organization' && f.onDelete !== 'Cascade' && !(f.cle in DEMO_PURGE_FK_GEREES))
      .map(f => `${f.cle} (${f.onDelete})`)
    expect(nonGerees, 'Ajoutez onDelete: Cascade, ou traitez la clé dans purgeExpiredDemoOrgs et listez-la dans DEMO_PURGE_FK_GEREES').toEqual([])
  })

  it('toute clé bloquante (Restrict/NoAction), quelle que soit sa cible, est gérée explicitement', () => {
    const bloquantes = fks
      .filter(f => f.onDelete !== 'Cascade' && f.onDelete !== 'SetNull' && !(f.cle in DEMO_PURGE_FK_GEREES))
      .map(f => `${f.cle} -> ${f.cible} (${f.onDelete})`)
    expect(bloquantes).toEqual([])
  })

  it('la liste ne contient pas d\'entrée périmée', () => {
    const existantes = new Map(fks.map(f => [f.cle, f.onDelete]))
    const perimees = Object.keys(DEMO_PURGE_FK_GEREES).filter(k => !existantes.has(k) || existantes.get(k) === 'Cascade')
    expect(perimees).toEqual([])
  })
})

// ─── Sélection des sous-arbres à purger ──────────────────────────────────────
describe('selectPurgeUnits', () => {
  const org = (id: string, path: string, createdAt: Date, lastActivityAt: Date, parentId: string | null = null) =>
    ({ id, parentId, path, createdAt, lastActivityAt })

  it('purge une racine expirée avec ses descendants, les plus profonds d\'abord', () => {
    const units = selectPurgeUnits([
      org('a', '/a/', ilYa(100), ilYa(40)),
      org('a1', '/a/a1/', ilYa(100), ilYa(40), 'a'),
      org('a11', '/a/a1/a11/', ilYa(100), ilYa(40), 'a1'),
    ], DEMO_DEFAULTS, now)
    expect(units).toEqual([{ rootId: 'a', orgIds: ['a11', 'a1', 'a'] }])
  })

  it('une descendante encore active retient la racine', () => {
    const units = selectPurgeUnits([
      org('a', '/a/', ilYa(60), ilYa(40)),
      org('a1', '/a/a1/', ilYa(60), ilYa(1), 'a'),
    ], DEMO_DEFAULTS, now)
    expect(units).toEqual([])
  })

  it('le plafond dur de la racine s\'applique même si une descendante est active', () => {
    const units = selectPurgeUnits([
      org('a', '/a/', ilYa(95), ilYa(40)),
      org('a1', '/a/a1/', ilYa(95), ilYa(1), 'a'),
    ], DEMO_DEFAULTS, now)
    expect(units.map(u => u.rootId)).toEqual(['a'])
  })

  it('une sous-organisation expirée sous une racine active est purgée seule (avec ses descendants)', () => {
    const units = selectPurgeUnits([
      org('a', '/a/', ilYa(10), ilYa(1)),
      org('a1', '/a/a1/', ilYa(40), ilYa(40), 'a'),
    ], DEMO_DEFAULTS, now)
    expect(units).toEqual([{ rootId: 'a1', orgIds: ['a1'] }])
  })

  it('une organisation désactivée n\'est jamais racine de purge, mais part avec son parent', () => {
    const units = selectPurgeUnits([
      { ...org('a', '/a/', ilYa(100), ilYa(40)), actif: false },
      org('b', '/b/', ilYa(100), ilYa(40)),
      { ...org('b1', '/b/b1/', ilYa(100), ilYa(40), 'b'), actif: false },
    ], DEMO_DEFAULTS, now)
    expect(units).toEqual([{ rootId: 'b', orgIds: ['b1', 'b'] }])
  })

  it('ne retient jamais « global » et ignore une org hors arbre connu', () => {
    const units = selectPurgeUnits([
      org('global', '/global/', ilYa(400), ilYa(400)),
      org('b', '/b/', ilYa(100), ilYa(40)),
    ], DEMO_DEFAULTS, now)
    expect(units).toEqual([{ rootId: 'b', orgIds: ['b'] }])
  })
})

// ─── Préavis de purge : mêmes sous-arbres que la purge ───────────────────────
describe('selectWarningUnits', () => {
  const org = (id: string, createdAt: Date, lastActivityAt: Date, parentId: string | null = null, warnedAt: Date | null = null) =>
    ({ id, parentId, createdAt, lastActivityAt, warnedAt })

  it('une sous-organisation active retient sa racine : pas de préavis pour une org qui ne sera pas purgée', () => {
    // Seule, « a » (inactive depuis 25 j) serait dans la fenêtre ; sa fille active la retient.
    expect(selectWarningUnits([org('a', ilYa(60), ilYa(25)), org('a1', ilYa(60), ilYa(1), 'a')], DEMO_DEFAULTS, now)).toEqual([])
    // Cohérent avec la purge : à l'échéance supposée de « a », rien n'est purgé.
    expect(selectPurgeUnits([org('a', ilYa(60), ilYa(25)), org('a1', ilYa(60), ilYa(1), 'a')], DEMO_DEFAULTS, new Date(now.getTime() + 6 * DAY))).toEqual([])
  })

  it('une racine expirante prévient une seule fois pour tout son sous-arbre', () => {
    const units = selectWarningUnits([
      org('a', ilYa(25), ilYa(25)),
      org('a1', ilYa(25), ilYa(25), 'a'),
      org('a11', ilYa(25), ilYa(25), 'a1'),
    ], DEMO_DEFAULTS, now)
    expect(units.map(u => u.rootId)).toEqual(['a'])
    expect(units[0]).toMatchObject({ daysUntilPurge: 5, reason: 'INACTIVITY' })
  })

  it('PLAFOND DUR : une organisation active de 87 jours sur 90 est prévenue (3 jours restants)', () => {
    const units = selectWarningUnits([org('a', ilYa(87), new Date(now.getTime() - 3600_000))], DEMO_DEFAULTS, now)
    expect(units).toEqual([expect.objectContaining({ rootId: 'a', daysUntilPurge: 3, reason: 'HARD_CAP' })])
  })

  it('plafond dur : la racine est prévenue même si une descendante est active', () => {
    const units = selectWarningUnits([org('a', ilYa(87), ilYa(40 - 15)), org('a1', ilYa(87), ilYa(1), 'a')], DEMO_DEFAULTS, now)
    expect(units.map(u => u.rootId)).toEqual(['a'])
  })

  it('une sous-organisation qui expire seule (racine active) est prévenue elle-même', () => {
    const units = selectWarningUnits([org('a', ilYa(10), ilYa(1)), org('a1', ilYa(25), ilYa(25), 'a')], DEMO_DEFAULTS, now)
    expect(units.map(u => u.rootId)).toEqual(['a1'])
  })

  it('une descendante qui expire APRÈS sa racine n\'est pas prévenue (elle part avec la racine)', () => {
    const units = selectWarningUnits([org('a', ilYa(86), ilYa(25)), org('a1', ilYa(25), ilYa(25), 'a')], DEMO_DEFAULTS, now)
    expect(units.map(u => u.rootId)).toEqual(['a'])
  })

  it('déjà prévenue dans la fenêtre courante → rien ; jamais « global » ni une org désactivée', () => {
    expect(selectWarningUnits([org('a', ilYa(25), ilYa(25), null, ilYa(1))], DEMO_DEFAULTS, now)).toEqual([])
    expect(selectWarningUnits([org('global', ilYa(25), ilYa(25))], DEMO_DEFAULTS, now)).toEqual([])
    expect(selectWarningUnits([{ ...org('a', ilYa(25), ilYa(25)), actif: false }], DEMO_DEFAULTS, now)).toEqual([])
  })
})

describe('needsPurgeWarning — fenêtre courante', () => {
  it('plafond dur : déjà prévenue dans la fenêtre, puis active → pas de second préavis (l\'échéance ne recule pas)', () => {
    expect(needsPurgeWarning({ createdAt: ilYa(87), lastActivityAt: ilYa(0), warnedAt: ilYa(2) }, DEMO_DEFAULTS, now)).toBe(false)
  })
  it('inactivité : un préavis d\'une fenêtre PASSÉE n\'empêche pas le préavis de la nouvelle échéance', () => {
    // Prévenue il y a 30 j (ancienne échéance), redevenue active, de nouveau proche de l'expiration.
    expect(needsPurgeWarning({ createdAt: ilYa(60), lastActivityAt: ilYa(25), warnedAt: ilYa(30) }, DEMO_DEFAULTS, now)).toBe(true)
  })
})

describe('purgeReason et contenu du préavis', () => {
  it('distingue le plafond dur de l\'inactivité', () => {
    expect(purgeReason({ createdAt: ilYa(87), lastActivityAt: ilYa(0) }, DEMO_DEFAULTS)).toBe('HARD_CAP')
    expect(purgeReason({ createdAt: ilYa(25), lastActivityAt: ilYa(25) }, DEMO_DEFAULTS)).toBe('INACTIVITY')
  })
  it('plafond dur : le message ne promet pas qu\'une reconnexion prolonge l\'espace', () => {
    const c = demoWarningContent('Acme', 3, 'HARD_CAP', 90)
    const tout = [c.subject, c.heading, ...c.paragraphs].join(' ')
    expect(tout).toContain('3 jours')
    expect(tout).toContain('90 jours')
    expect(tout).not.toMatch(/compte à rebours repart|faute d'activité/)
  })
  it('inactivité : le message invite à se reconnecter', () => {
    const c = demoWarningContent('Acme', 1, 'INACTIVITY', 90)
    expect(c.paragraphs.join(' ')).toMatch(/1 jour .*faute d'activité/)
    expect(c.paragraphs.join(' ')).toContain('reconnectez-vous')
  })
})
