// ─── Surtitre de couverture des documents exportés (Word, PowerPoint) ───
// La méthode affichée est celle de l'analyse, avec le même libellé que dans l'application.

import { getT, LOCALES, type Locale } from '@/lib/i18n'
import { cleLibelleMethode } from '@/lib/dashboard-statut'
import { DEFAULT_METHOD, METHOD_META, isRiskMethod } from '@/lib/methodes'

const NATURE: Record<Locale, { cyber: string; general: string }> = {
  fr: { cyber: 'Analyse de risques cyber', general: 'Analyse de risques' },
  en: { cyber: 'Cyber risk analysis', general: 'Risk analysis' },
  de: { cyber: 'Cyber-Risikoanalyse', general: 'Risikoanalyse' },
  es: { cyber: 'Análisis de riesgos cibernéticos', general: 'Análisis de riesgos' },
  it: { cyber: 'Analisi dei rischi cyber', general: 'Analisi dei rischi' },
}

/** « Analyse de risques cyber — ISO/IEC 27005:2022 ». Méthode absente ou inconnue → EBIOS RM ; langue inconnue → anglais (comme les documents). */
export function kickerMethode(methode: unknown, locale: string): string {
  const loc: Locale = (LOCALES as string[]).includes(locale) ? (locale as Locale) : 'en'
  const m = isRiskMethod(methode) ? methode : DEFAULT_METHOD
  const libelle = (getT(loc).methodes as Record<string, string>)[cleLibelleMethode(m)]
  // « Analyse projet 360 » nomme déjà la nature du document : on y ajoute la norme suivie.
  if (m === 'PROJET_360') return `${libelle} — ${METHOD_META[m].standard}`
  return `${NATURE[loc][METHOD_META[m].cyber ? 'cyber' : 'general']} — ${libelle}`
}
