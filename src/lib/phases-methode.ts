// ─── Phases d'une méthode à saisie directe, avec leurs libellés traduits ───
// Pour la synthèse d'une analyse. EBIOS RM a ses cinq ateliers : liste vide.

import type { Translations } from '@/lib/i18n'
import { methodSteps, usesDirectRiskEntry } from '@/lib/methodes'

export interface PhaseMethode { cle: string; libelle: string; href: string }

export function phasesMethode(t: Pick<Translations, 'iso27005' | 'nist80030' | 'projet360' | 'risquesDirects'>, analyseId: string, methode: string): PhaseMethode[] {
  if (!usesDirectRiskEntry(methode)) return []
  const libelles: Record<string, string> =
    methode === 'ISO_27005' ? t.iso27005.phases : methode === 'NIST_800_30' ? t.nist80030.phases : methode === 'PROJET_360' ? t.projet360.phases
    : { appreciation: t.risquesDirects.pageTitle } // ISO 31000 : un seul écran, sans nom de phase
  return methodSteps(methode).map(s => ({ cle: s.key, libelle: libelles[s.key] ?? s.key, href: `/analyses/${analyseId}/atelier/1?phase=${s.key}` }))
}
