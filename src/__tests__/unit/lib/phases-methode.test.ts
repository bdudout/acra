// Synthèse d'une analyse à saisie directe : les phases affichées sont celles de sa méthode, traduites.
import { describe, expect, it } from 'vitest'
import { phasesMethode } from '@/lib/phases-methode'
import { fr, en, de, es, it as itLang } from '@/lib/i18n'
import { METHOD_STEPS } from '@/lib/methodes'

describe('phasesMethode', () => {
  it('ISO/IEC 27005 et projet 360 : phases dans l’ordre, lien direct vers chacune', () => {
    expect(phasesMethode(fr, 'a1', 'ISO_27005').map(p => p.libelle)).toEqual(Object.values(fr.iso27005.phases))
    expect(phasesMethode(fr, 'a1', 'PROJET_360')[1]).toEqual({ cle: 'qualification', libelle: 'Qualification 360', href: '/analyses/a1/atelier/1?phase=qualification' })
  })
  it('toutes les méthodes directes ont un libellé dans les cinq langues', () => {
    for (const t of [fr, en, de, es, itLang]) for (const m of ['ISO_27005', 'NIST_800_30', 'ISO_31000', 'PROJET_360'] as const) {
      const p = phasesMethode(t as typeof fr, 'a1', m)
      expect(p).toHaveLength(METHOD_STEPS[m].length)
      expect(p.every(x => x.libelle && x.libelle !== x.cle), m).toBe(true)
    }
  })
  it('EBIOS RM garde ses ateliers', () => { expect(phasesMethode(fr, 'a1', 'EBIOS_RM')).toEqual([]) })
})
