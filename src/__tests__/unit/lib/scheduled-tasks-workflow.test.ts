// Relecture 1.0.6, constat 10 : la variante cloud (.github/workflows/scheduled-tasks.yml) doit déclencher
// les mêmes tâches que le planificateur du compose (scripts/scheduler.sh), dont le scellement horaire du journal.
import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'

const wf = readFileSync(path.resolve('.github/workflows/scheduled-tasks.yml'), 'utf8')
const scheduler = readFileSync(path.resolve('scripts/scheduler.sh'), 'utf8')

const tachesScheduler = [...new Set([...scheduler.matchAll(/\bhit ([a-z-]+)/g)].map(m => m[1]))].sort()
const crons = [...wf.matchAll(/^\s+- cron: '([^']+)'/gm)].map(m => m[1])
const correspondances = new Map([...wf.matchAll(/^\s+'([^']+)'\)\s+TASK=([a-z-]+) ;;/gm)].map(m => [m[1], m[2]]))
const options = (() => {
  const bloc = wf.slice(wf.indexOf('options:'), wf.indexOf('permissions:'))
  return [...bloc.matchAll(/^\s+- ([a-z-]+)\s*$/gm)].map(m => m[1])
})()

describe('scheduled-tasks.yml aligné sur scripts/scheduler.sh', () => {
  it('chaque expression cron est associée à une tâche, sans doublon', () => {
    expect(new Set(crons).size).toBe(crons.length)
    for (const c of crons) expect(correspondances.get(c), c).toBeTruthy()
    expect([...correspondances.keys()].sort()).toEqual([...crons].sort())
  })
  it('toutes les tâches du planificateur sont planifiées et déclenchables à la main', () => {
    const planifiees = [...new Set(correspondances.values())].sort()
    expect(planifiees).toEqual(tachesScheduler)
    expect([...options].sort()).toEqual(tachesScheduler)
  })
  it('scellement du journal d’audit toutes les heures ; chaque tâche a sa route cron', () => {
    const scellement = [...correspondances].find(([, t]) => t === 'audit-scellement')?.[0]
    expect(scellement).toMatch(/^\d+ \* \* \* \*$/)
    for (const t of tachesScheduler) expect(existsSync(path.resolve(`src/app/api/cron/${t}/route.ts`)), t).toBe(true)
  })
})
