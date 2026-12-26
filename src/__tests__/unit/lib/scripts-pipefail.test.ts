import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

// `producteur | grep -q` sous `pipefail` : grep ferme le tube au premier résultat, le producteur reçoit SIGPIPE et le
// test échoue à tort (sauvegarde refusée, instance crue arrêtée). Il faut lire toute la sortie : `grep … >/dev/null`.
describe('scripts sous pipefail — service db détecté sans échec à tort', () => {
  it.each(['scripts/acra-snapshot.sh', 'scripts/update.sh'])('%s : la détection lit toute la sortie', fichier => {
    const ligne = readFileSync(fichier, 'utf8').split('\n').find(l => l.includes('ps --status running --services') && l.includes('grep'))
    const filtre = ligne?.match(/\| (grep [^|&]*?)\s*(?:\|\||&&)/)?.[1]
    expect(filtre).toBeTruthy()
    const r = spawnSync('bash', ['-c', `set -o pipefail; (echo db; sleep 0.1; echo app) | ${filtre}`])
    expect(r.status).toBe(0)
    expect(spawnSync('bash', ['-c', `set -o pipefail; echo app | ${filtre}`]).status).toBe(1)
  })
})
