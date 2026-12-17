import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
// Import relatif volontaire : sous Node 26 l'alias @/ casse vitest sur l'hôte.
import { DEMO_DEFAULTS, DEMO_PURGE_FK_GEREES, selectPurgeUnits } from '../../../lib/demo'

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
