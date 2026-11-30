// ─── Socle GRC — M1 : publication ACRA → registre canonique ──────────────────
// Convertit les risques d'une analyse EBIOS RM approuvée en entrées de RiskItem
// (provenance ACRA, traçabilité vers le risque source). Logique PURE : la couche
// API gère le périmètre, l'upsert et l'idempotence (clé provenance+source).

import { familleDepuisDomaine360, type FamilleRisqueTic } from './famille-risque-tic'
import { decisionAcceptationRegistre, etatFinalRegistre, type EtatRegistre } from './double-validation'
import type { AppetitConfig } from './appetit'

export interface AcraRisqueSource {
  id: string
  nom: string
  description: string | null
  gravite: number
  vraisemblance: number
  graviteResiduelle: number | null
  vraisemblanceResiduelle: number | null
  /** Domaine Projet 360 (CYBER, IT, OUTSOURCING…) ; null/absent pour les autres méthodes. */
  domaine?: string | null
}

/** Analyse ACRA (cyber) source, en entrée de la publication vers le registre GRC canonique. */
export interface AcraAnalyseSource {
  id: string
  nom: string
  organisation: string | null
}

/** RiskItem canonique produit par la publication d'un risque d'analyse dans le registre GRC. */
export interface PublishedRiskItem {
  intitule: string
  description: string | null
  entite: string | null
  graviteInherente: number | null
  vraisemblanceInherente: number | null
  graviteResiduelle: number | null
  vraisemblanceResiduelle: number | null
  statut: string
  /** Famille de risque TIC déduite du domaine Projet 360 (null sinon). */
  familleRisqueTic: FamilleRisqueTic | null
  provenance: 'ACRA'
  sourceType: 'analyse'
  sourceId: string // id du risque ACRA (clé d'idempotence, unique par risque)
}

// Clampe une cote dans [1, 5] (le registre cote sur 5, ACRA sur 4) ; null passe.
function cote(n: number | null | undefined): number | null {
  if (n == null || Number.isNaN(n)) return null
  return Math.max(1, Math.min(5, Math.round(n)))
}

// Un risque ACRA dont le résiduel est renseigné est considéré « traité »,
// sinon « évalué » (il a une cotation inhérente). Cf. RISK_STATUTS.
export function mapRisqueToRiskItem(risque: AcraRisqueSource, analyse: AcraAnalyseSource): PublishedRiskItem {
  const gr = cote(risque.graviteResiduelle)
  const vr = cote(risque.vraisemblanceResiduelle)
  const traite = gr != null && vr != null
  return {
    intitule: risque.nom,
    description: risque.description ?? null,
    entite: analyse.organisation ?? null,
    graviteInherente: cote(risque.gravite),
    vraisemblanceInherente: cote(risque.vraisemblance),
    graviteResiduelle: gr,
    vraisemblanceResiduelle: vr,
    statut: traite ? 'TRAITE' : 'EVALUE',
    familleRisqueTic: familleDepuisDomaine360(risque.domaine),
    provenance: 'ACRA',
    sourceType: 'analyse',
    sourceId: risque.id,
  }
}

/**
 * Données rafraîchies quand un risque déjà publié est republié : libellés et cotations seulement.
 * Le statut et la famille de risque TIC décidés dans le registre ne sont jamais touchés (la famille
 * déduite du domaine n'est posée qu'à la création ; un null volontaire reste null).
 */
export function donneesRepublication(item: PublishedRiskItem) {
  return {
    intitule: item.intitule, description: item.description, entite: item.entite,
    graviteInherente: item.graviteInherente, vraisemblanceInherente: item.vraisemblanceInherente,
    graviteResiduelle: item.graviteResiduelle, vraisemblanceResiduelle: item.vraisemblanceResiduelle,
  }
}

/**
 * Republication d'un risque déjà présent dans le registre (`base` = son état actuel), option de double validation
 * comprise : un risque ACCEPTE dont la cotation résiduelle passe hors appétit repasse EVALUE et une demande
 * d'acceptation est ouverte (`demander`) ; s'il perd sa cotation résiduelle, il repasse EVALUE (acceptation sans
 * fondement). Sinon le statut décidé dans le registre est préservé (donneesRepublication).
 */
export function republicationRegistre(item: PublishedRiskItem, base: EtatRegistre, doubleValidationActive: boolean, appetit: AppetitConfig):
  { data: ReturnType<typeof donneesRepublication> & { statut?: string }; demander: boolean } {
  const data = donneesRepublication(item)
  const final = etatFinalRegistre(base, { graviteResiduelle: data.graviteResiduelle, vraisemblanceResiduelle: data.vraisemblanceResiduelle })
  const d = decisionAcceptationRegistre(base, final, doubleValidationActive, appetit)
  if (d.action === 'demander') return { data: { ...data, statut: d.statut }, demander: true }
  if (d.action === 'refuser') return { data: { ...data, statut: 'EVALUE' }, demander: false }
  return { data, demander: false }
}

/** Convertit les risques d'une analyse ACRA (cyber) en RiskItem canoniques publiés dans le registre GRC. */
export function mapAnalyseRisques(risques: AcraRisqueSource[], analyse: AcraAnalyseSource): PublishedRiskItem[] {
  return risques.map(r => mapRisqueToRiskItem(r, analyse))
}

/** Indexe les publications existantes ; une provenance ambiguë doit être traitée manuellement, jamais écrasée au hasard. */
export function indexPublishedRisks(rows: Array<{ id: string; sourceId: string | null }>): {
  idParSource: Map<string, string>
  duplicateSourceIds: string[]
} {
  const idParSource = new Map<string, string>()
  const duplicates = new Set<string>()
  for (const row of rows) {
    if (!row.sourceId) continue
    if (idParSource.has(row.sourceId)) duplicates.add(row.sourceId)
    else idParSource.set(row.sourceId, row.id)
  }
  return { idParSource, duplicateSourceIds: [...duplicates] }
}

export function publicationFailureMessage(
  status: number,
  error: unknown,
  messages: { general: string; duplicate: string },
): string {
  return status === 409 && error === 'publication_source_dupliquee' ? messages.duplicate : messages.general
}
