// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15) :
// A6 : le titre des pages /registre et /risques reprend le libellé du menu, dans les 5 langues ;
// C8 : le titre du registre TIC est le terme du règlement (UE) 2022/2554, art. 28 § 3, déjà employé par les rapports
//      (`rapports.sectionsArr.tic_registre`) — aucune traduction maison.
import { describe, expect, it } from 'vitest'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itl } from '@/lib/i18n/it'

const langues = { fr, en, de, es, it: itl }

describe('Libellés menu / page alignés (A6, C8)', () => {
  for (const [code, t] of Object.entries(langues)) {
    it(`${code} : registre, risques des analyses, registre d’informations`, () => {
      expect(t.registre.title).toBe(t.nav.registre)
      expect(t.risques.title).toBe(t.nav.risks)
      expect(t.registreTic.title).toBe(t.rapports.sectionsArr.tic_registre)
    })
  }
})
