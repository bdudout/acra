import { describe, expect, it } from 'vitest'
import { importsDisponibles } from '@/lib/imports-disponibles'
const tout = { incidentsActive: true, reglementaireActive: true, conformiteActive: true, secondeLigneActive: false }
const cles = (o: Partial<Parameters<typeof importsDisponibles>[0]>) => importsDisponibles({ role: 'ADMIN', roleCompte: 'ADMIN', peutCreerAnalyse: true, modules: tout, ...o }).map(i => i.cle)
describe('importsDisponibles', () => {
  it('administrateur, tous modules : les huit imports, les tiers en premier', () => {
    expect(cles({})).toEqual(['tiers', 'analyses', 'processus', 'contrats', 'incidents', 'conformite', 'entites', 'utilisateurs'])
  })
  it('un module inactif retire son import', () => {
    const c = cles({ modules: { ...tout, incidentsActive: false, reglementaireActive: false, conformiteActive: false } })
    expect(c).toEqual(['tiers', 'analyses', 'processus', 'entites', 'utilisateurs'])
  })
  it('analyste : seulement les analyses ; lecteur : rien ; compte ordinaire : pas les utilisateurs', () => {
    expect(cles({ role: 'ANALYSTE', roleCompte: 'ANALYSTE', modules: { ...tout, secondeLigneActive: true } })).toEqual(['analyses'])
    // Sans seconde ligne, l'analyste qualifie déjà les incidents : il peut donc les importer.
    expect(cles({ role: 'ANALYSTE', roleCompte: 'ANALYSTE' })).toEqual(['analyses', 'incidents'])
    expect(cles({ role: 'LECTEUR', roleCompte: 'LECTEUR', peutCreerAnalyse: false })).toEqual([])
    expect(cles({ roleCompte: 'ANALYSTE' })).not.toContain('utilisateurs')
  })
})
