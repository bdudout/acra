// ─── Libellés des niveaux de risque livrés, dans les 5 langues ───────────────
// Source unique des traductions de l'échelle de risque par défaut (Mineur, Modéré, Majeur, Critique), reprise par les
// dictionnaires (`t.niveauxRisque`), les exports et les imports. Clé = libellé français enregistré dans la configuration.
// « Faible » et « Élevé » : anciens libellés livrés, encore traduits pour les échelles personnalisées qui les ont gardés.
// Un libellé absent de la table (personnalisé) s'affiche tel quel.

export const NIVEAUX_RISQUE: Record<'fr' | 'en' | 'de' | 'es' | 'it', Record<string, string>> = {
  fr: { Mineur: 'Mineur', 'Modéré': 'Modéré', Majeur: 'Majeur', Critique: 'Critique', Faible: 'Faible', 'Élevé': 'Élevé' },
  en: { Mineur: 'Minor', 'Modéré': 'Moderate', Majeur: 'Major', Critique: 'Critical', Faible: 'Low', 'Élevé': 'High' },
  de: { Mineur: 'Gering', 'Modéré': 'Mäßig', Majeur: 'Schwerwiegend', Critique: 'Kritisch', Faible: 'Niedrig', 'Élevé': 'Hoch' },
  es: { Mineur: 'Menor', 'Modéré': 'Moderado', Majeur: 'Mayor', Critique: 'Crítico', Faible: 'Bajo', 'Élevé': 'Alto' },
  it: { Mineur: 'Minore', 'Modéré': 'Moderato', Majeur: 'Maggiore', Critique: 'Critico', Faible: 'Basso', 'Élevé': 'Alto' },
}

/** Table de la langue (français par défaut). */
export const niveauxRisqueDe = (locale?: string | null): Record<string, string> =>
  NIVEAUX_RISQUE[(locale ?? 'fr') as keyof typeof NIVEAUX_RISQUE] ?? NIVEAUX_RISQUE.fr

/** Libellé d'un palier dans la langue. */
export const libellePalier = (label: string, locale?: string | null): string => niveauxRisqueDe(locale)[label] ?? label
