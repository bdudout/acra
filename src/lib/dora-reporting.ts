// ─── Reporting réglementaire — Déclaration d'incident TIC majeur (DORA art. 19) ──
// Au-dessus de la CLASSIFICATION (lib/dora.ts), ce moteur gère le WORKFLOW de
// déclaration à l'autorité compétente : trois phases (notification initiale,
// rapport intermédiaire, rapport final) avec leurs ÉCHÉANCES et leur statut.
//
// Délais (paramétrables) alignés sur DORA + ses RTS/ITS de reporting :
//   - initiale     : ≤ 4 h après classification « majeur » ET ≤ 24 h après détection
//                    → l'échéance retenue est la PLUS TÔT (les deux contraintes valent) ;
//                    classement postérieur à ces 24 h → 4 h après le classement (RTS (UE) 2025/301, art. 5 § 2) ;
//   - intermédiaire: ≤ 72 h après la notification initiale ;
//   - finale       : ≤ 1 mois après le rapport intermédiaire (ou après sa dernière mise à jour) — RTS 2025/301 art. 5.
//
// Ne s'applique QU'AUX incidents MAJEURS. Outil d'aide à la décision — ne vaut pas
// obligation réglementaire officielle. Logique PURE et testée.

import { classifierIncident, criteresAvantRts, DORA_SEUILS_DEFAUT, type DoraClasse, type DoraCriteres, type DoraSeuils } from './dora'

export const DORA_PHASES = ['INITIALE', 'INTERMEDIAIRE', 'FINALE'] as const
/** Phase de déclaration DORA d'un incident : initiale, intermédiaire, finale. */
export type DoraPhase = (typeof DORA_PHASES)[number]

/** Statut d'une phase de déclaration : inapplicable, soumise, en retard ou à faire. */
export type DoraPhaseStatut = 'INAPPLICABLE' | 'SOUMIS' | 'EN_RETARD' | 'A_FAIRE'

/** Délais réglementaires DORA (heures) de chaque phase de déclaration après classification « majeur ». */
export interface DoraDelaisConfig {
  /** Délai max après la classification « majeur » pour la notification initiale (heures). */
  initialeApresClassifH: number
  /** Plafond absolu après la détection pour la notification initiale (heures). */
  initialeApresDetectionH: number
  /** Délai du rapport intermédiaire après la notification initiale (heures). */
  intermediaireApresInitialeH: number
  /** Délai du rapport final après le rapport intermédiaire (mois civils) — RTS (UE) 2025/301, art. 5. */
  finaleApresIntermediaireMois: number
}

export const DORA_DELAIS_DEFAUT: DoraDelaisConfig = {
  initialeApresClassifH: 4,
  initialeApresDetectionH: 24,
  intermediaireApresInitialeH: 72,
  finaleApresIntermediaireMois: 1,
}

/** Entrée d'évaluation du reporting DORA : classe de l'incident + jalons temporels des phases. */
export interface DoraReportingInput {
  classe?: DoraClasse | null
  dateDetection?: Date | string | null
  /** Moment où l'incident a été classé « majeur ». */
  dateClassification?: Date | string | null
  initialeSoumiseLe?: Date | string | null
  intermediaireSoumiseLe?: Date | string | null
  finaleSoumiseLe?: Date | string | null
}

/** Échéance calculée d'une phase de déclaration : date limite + statut. */
export interface DoraEcheance {
  phase: DoraPhase
  /** Échéance calculée, ou null si les dates ne permettent pas de la déterminer. */
  echeance: Date | null
  statut: DoraPhaseStatut
  soumiseLe: Date | null
}

const H = 3_600_000

function parseDate(v: Date | string | null | undefined): Date | null {
  if (v == null) return null
  const d = v instanceof Date ? v : new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Ajoute des mois civils ; quantième absent du mois d'arrivée → dernier jour de ce mois (31 janvier + 1 mois = 28/29 février). */
function ajouterMois(base: Date, mois: number): Date {
  const d = new Date(base.getTime())
  const jour = d.getUTCDate()
  d.setUTCMonth(d.getUTCMonth() + mois)
  if (d.getUTCDate() !== jour) d.setUTCDate(0)
  return d
}

/**
 * Planifie les trois phases de déclaration d'un incident TIC pour DORA art. 19.
 * Renvoie toujours les trois phases (dans l'ordre), avec échéance et statut.
 */
export function planifierDeclarationDora(
  input: DoraReportingInput,
  maintenant: Date = new Date(),
  cfg: DoraDelaisConfig = DORA_DELAIS_DEFAUT,
): DoraEcheance[] {
  const estMajeur = input.classe === 'MAJEUR'
  const detection = parseDate(input.dateDetection)
  const classification = parseDate(input.dateClassification)
  const initSoumise = parseDate(input.initialeSoumiseLe)
  const interSoumise = parseDate(input.intermediaireSoumiseLe)
  const finaleSoumise = parseDate(input.finaleSoumiseLe)

  // Échéance initiale = la PLUS TÔT des contraintes disponibles (les deux valent), sauf classement
  // au-delà des 24 h suivant la détection : seul le délai de 4 h court (RTS (UE) 2025/301, art. 5 § 2).
  const bornes: number[] = []
  if (classification) bornes.push(classification.getTime() + cfg.initialeApresClassifH * H)
  const plafondDetection = detection ? detection.getTime() + cfg.initialeApresDetectionH * H : null
  const classementTardif = classification != null && plafondDetection != null && classification.getTime() > plafondDetection
  if (plafondDetection != null && !classementTardif) bornes.push(plafondDetection)
  const initEcheance = estMajeur && bornes.length ? new Date(Math.min(...bornes)) : null

  // Base des phases suivantes : la soumission initiale si faite, sinon son échéance.
  const base = initSoumise ?? initEcheance
  const interEcheance = estMajeur && base ? new Date(base.getTime() + cfg.intermediaireApresInitialeH * H) : null
  // Rapport final : un mois après la soumission du rapport intermédiaire (la dernière mise à jour fait foi), à défaut après son échéance.
  const baseFinale = interSoumise ?? interEcheance
  const finaleEcheance = estMajeur && baseFinale ? ajouterMois(baseFinale, cfg.finaleApresIntermediaireMois) : null

  const build = (phase: DoraPhase, echeance: Date | null, soumiseLe: Date | null): DoraEcheance => {
    let statut: DoraPhaseStatut
    if (!estMajeur) statut = 'INAPPLICABLE'
    else if (soumiseLe) statut = 'SOUMIS'
    else if (echeance && maintenant.getTime() > echeance.getTime()) statut = 'EN_RETARD'
    else statut = 'A_FAIRE'
    return { phase, echeance: estMajeur ? echeance : null, statut, soumiseLe }
  }

  return [
    build('INITIALE', initEcheance, initSoumise),
    build('INTERMEDIAIRE', interEcheance, interSoumise),
    build('FINALE', finaleEcheance, finaleSoumise),
  ]
}

/** Synthèse du reporting DORA d'un incident : applicabilité, phases dues avec échéances et retards. */
export interface DoraReportingSynthese {
  /** Vrai si la déclaration s'applique (incident majeur). */
  applicable: boolean
  /** Prochaine échéance NON soumise encore à venir, ou null. */
  prochaineEcheance: Date | null
  enRetard: number
  soumises: number
}

/** Synthèse de pilotage à partir des phases planifiées. */
export function synthetiserDeclarationDora(
  echeances: DoraEcheance[],
  maintenant: Date = new Date(),
): DoraReportingSynthese {
  const applicable = echeances.some(e => e.statut !== 'INAPPLICABLE')
  const enRetard = echeances.filter(e => e.statut === 'EN_RETARD').length
  const soumises = echeances.filter(e => e.statut === 'SOUMIS').length

  const aVenir = echeances
    .filter(e => e.statut !== 'INAPPLICABLE' && e.statut !== 'SOUMIS' && e.echeance && e.echeance.getTime() >= maintenant.getTime())
    .map(e => e.echeance as Date)
    .sort((a, b) => a.getTime() - b.getTime())

  return { applicable, prochaineEcheance: aVenir[0] ?? null, enRetard, soumises }
}

// ─── Pont depuis un incident enregistré ──────────────────────────────────────
// Relie la CLASSIFICATION (lib/dora.ts) au WORKFLOW : à partir des critères DORA
// et des horodatages stockés sur l'incident, calcule la classe puis planifie les
// phases. Point unique consommé par l'API/l'UI du module incidents.

export interface IncidentReportingRecord {
  doraCriteres?: DoraCriteres | null
  dateDetection?: Date | string | null
  /** Horodatage de classification « majeur » (démarre l'horloge des 4 h). */
  doraClasseMajeurLe?: Date | string | null
  doraInitialeSoumiseLe?: Date | string | null
  doraIntermediaireSoumiseLe?: Date | string | null
  doraFinaleSoumiseLe?: Date | string | null
}

/** État de reporting d'un incident (classe + phases soumises), consommé par l'export ITS. */
export interface IncidentReporting {
  classe: DoraClasse
  echeances: DoraEcheance[]
  synthese: DoraReportingSynthese
  /**
   * Incident horodaté « majeur » ou déjà notifié sur d'anciens critères, que la règle du RTS (UE) 2024/1772 ne classe
   * plus majeur : à réévaluer par une personne (les horodatages restent en base). Une nouvelle évaluation lève le signal.
   */
  aReevaluer: boolean
}

/** Évalue les obligations de déclaration DORA d'un incident : phases dues, échéances et retards selon seuils et délais réglementaires. */
export function evaluerReportingIncident(
  rec: IncidentReportingRecord,
  maintenant: Date = new Date(),
  seuils: DoraSeuils = DORA_SEUILS_DEFAUT,
  cfg: DoraDelaisConfig = DORA_DELAIS_DEFAUT,
): IncidentReporting {
  const classe = classifierIncident(rec.doraCriteres ?? {}, seuils).classe
  const echeances = planifierDeclarationDora({
    classe,
    dateDetection: rec.dateDetection,
    dateClassification: rec.doraClasseMajeurLe,
    initialeSoumiseLe: rec.doraInitialeSoumiseLe,
    intermediaireSoumiseLe: rec.doraIntermediaireSoumiseLe,
    finaleSoumiseLe: rec.doraFinaleSoumiseLe,
  }, maintenant, cfg)
  const dejaMajeurOuNotifie = [rec.doraClasseMajeurLe, rec.doraInitialeSoumiseLe, rec.doraIntermediaireSoumiseLe, rec.doraFinaleSoumiseLe].some(d => d != null)
  const aReevaluer = classe !== 'MAJEUR' && dejaMajeurOuNotifie && criteresAvantRts(rec.doraCriteres)
  return { classe, echeances, synthese: synthetiserDeclarationDora(echeances, maintenant), aReevaluer }
}
