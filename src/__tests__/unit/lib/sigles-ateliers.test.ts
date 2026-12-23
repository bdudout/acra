// Audit UX 2026-12-23, n° 7 : pas de sigle interne ni de code de fiche méthode dans les textes des ateliers (5 langues).
// Les codes FM restent dans le PDF (lib/pdf-i18n.ts).
import { describe, expect, it } from 'vitest'
import { getT, type Locale } from '@/lib/i18n'

const SIGLES: Record<Locale, RegExp> = {
  fr: /\b(FM[1-5]|SR|OV|SO|SS|AE|ER|PP|DICT?)\b/,
  en: /\b(FM[1-5]|RS|TO|OS|SS|EA|FE|SH|DICT|CIA)\b/,
  de: /\b(FM[1-5]|RQ|ZO|AZ|OS|SS|EA|PP|DICT|VIVN?)\b/,
  es: /\b(FM[1-5]|FR|OB|EO|EE|ES|AE|ET|DICT|CIA)\b/,
  it: /\b(FM[1-5]|FR|OB|SO|SS|AE|ET|DICT?)\b/,
}
// Un sigle suivi ou précédé d'un mot courant du domaine n'est pas concerné : exemples de contenu (biens, sources…).
const HORS_CHAMP = /Examples|\.exemples|\.cats\.|\.reg\./

function textes(o: unknown, chemin = ''): [string, string][] {
  if (typeof o === 'string') return [[chemin, o]]
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => textes(v, `${chemin}.${k}`))
  return []
}

describe('ateliers — vocabulaire en toutes lettres', () => {
  for (const l of Object.keys(SIGLES) as Locale[]) {
    it(l, () => {
      const restants = textes(getT(l).workshop).filter(([c, s]) => !HORS_CHAMP.test(c) && SIGLES[l].test(s)).map(([c, s]) => `${c} : ${s}`)
      expect(restants).toEqual([])
    })
  }
})
