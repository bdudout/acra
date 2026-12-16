// ─── Nouveau risque d'atelier 5 (recette 2026-12-16, KO-6) ─────────────────────────────────────────────
// Avant toute mesure, le risque résiduel est égal au risque brut : l'ancien défaut G2/V1 (« Faible ») rendait la
// matrice résiduelle optimiste, voire supérieure au brut pour un risque G1/V1. Pur, sans dépendance d'interface.

export interface ScenarioOpSource { id: string; nom: string; gravite?: number | null; vraisemblance?: number | null }

/** Risque initial (brut repris du scénario opérationnel, sinon G3/V2) avec un résiduel égal au brut. */
export function nouveauRisqueA5({ id, nom, so, erRef = '' }: { id: string; nom: string; so?: ScenarioOpSource | null; erRef?: string }) {
  const gravite = so?.gravite || 3
  const vraisemblance = so?.vraisemblance || 2
  return {
    id,
    nom,
    description: '',
    scenarioOpId: so?.id || '',
    scenarioOpNom: so?.nom || '',
    evenementRedouteRef: erRef,
    gravite,
    vraisemblance,
    niveauRisque: gravite * vraisemblance,
    strategie: 'REDUIRE',
    vulnerabilitesResiduelles: [] as unknown[],
    facteursAggravants: [] as unknown[],
    graviteResiduelle: gravite,
    vraisemblanceResiduelle: vraisemblance,
    niveauResiduel: gravite * vraisemblance,
    justificationResiduelle: '',
  }
}
