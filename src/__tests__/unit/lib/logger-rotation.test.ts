// Journaux applicatifs (/tmp/logs) : sans plafond, combined.log remplissait la couche du conteneur.
import { afterEach, expect, it, vi } from 'vitest'

const fichiers = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('winston', () => {
  const f = Object.assign(() => ({}), { combine: () => ({}), timestamp: () => ({}), errors: () => ({}), json: () => ({}), colorize: () => ({}), printf: () => ({}) })
  return {
    createLogger: () => ({ info() {}, error() {}, warn() {} }), format: f,
    transports: { Console: class {}, File: class { constructor(o: Record<string, unknown>) { fichiers.push(o) } } },
  }
})
vi.mock('fs', async o => ({ ...(await o<typeof import('fs')>()), mkdirSync: vi.fn() }))
afterEach(() => vi.unstubAllEnvs())

it('chaque fichier de journal est plafonné et tourne (10 Mo × 3)', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  await import('@/lib/logger')
  expect(fichiers).toHaveLength(2)
  for (const o of fichiers) expect(o).toMatchObject({ maxsize: 10 * 1024 * 1024, maxFiles: 3, tailable: true })
})
