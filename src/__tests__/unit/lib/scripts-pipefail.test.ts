import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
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

// Même piège pour un texte de PLUSIEURS lignes : la rotation pouvait effacer un point à conserver, et le bail refuser la sauvegarde.
describe('scripts — texte de plusieurs lignes cherché sans tube', () => {
  it.each(readdirSync('scripts').filter(f => f.endsWith('.sh')))('%s : `grep -q … <<< "$texte"`', f => {
    const lignes = readFileSync(`scripts/${f}`, 'utf8').split('\n').filter(l => !/^\s*#/.test(l))
    expect(lignes.filter(l => /(printf '%s\\n'|git show)[^|]*\|\s*grep -\w*q/.test(l))).toEqual([])
  })
  it('la forme retenue trouve une première ligne suivie de beaucoup d’autres', () => {
    const r = spawnSync('bash', ['-c', `set -Eeuo pipefail; l="$(printf 'garde\\n'; seq 1 60000)"; for i in 1 2 3 4 5; do grep -qx garde <<< "$l" || echo rate; done; echo fin`])
    expect(r.stdout.toString()).toBe('fin\n')
  })
})
