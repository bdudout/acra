import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// docker-compose.yml retire toutes les capacités du service app (cap_drop ALL) : root ne peut alors ni écrire dans les
// documents (uid 1001) ni en changer le propriétaire. Les commandes de restauration demandent donc ces droits pour elles seules.
const lignes = (f: string) => readFileSync(f, 'utf8').split('\n').filter(l => /-u 0\b/.test(l) && !l.trimStart().startsWith('#'))

describe('documents : commandes root compatibles avec cap_drop ALL', () => {
  it('le service app ne garde aucune capacité', () => expect(readFileSync('docker-compose.yml', 'utf8')).toContain('cap_drop: ["ALL"]'))
  it('acra-snapshot.sh : compose run ajoute les capacités nécessaires', () => {
    const l = lignes('scripts/acra-snapshot.sh').filter(x => x.includes(' run '))
    expect(l).toHaveLength(1)
    for (const c of ['CHOWN', 'DAC_OVERRIDE', 'FOWNER']) expect(l[0]).toContain(`--cap-add ${c}`)
  })
  it.each(['scripts/update.sh', 'scripts/update-lib.sh'])('%s : compose exec chown est privilégié', f => {
    const l = lignes(f).filter(x => x.includes('chown'))
    expect(l).toHaveLength(1)
    expect(l[0]).toContain('exec -T --privileged -u 0 app chown')
  })
})
