// ─── Options de la donnée golden par organisation (D14a–D14f) ───────────────────────────────────────────────────────
// Spec : docs/specs/puits-donnees-golden-reporting.md §2 (D14), §4.1, §6.2 (« Mes actions », G5a ; récapitulatif, G5b) et §6.3. Modèle de configuration à 3 niveaux :
//  1. défaut probable (OPTIONS_GOLDEN_DEFAUT, repris dans DEFAULT_ORG_CONFIG) ;
//  2. organisation : l'ADMIN règle les options dans /configuration, stockées SANS migration dans
//     `OrganizationConfig.rapportsConfig.optionsGolden` (héritées : la 1ʳᵉ ligne de la chaîne qui en porte gagne) ;
//  3. pas de politique d'instance : ces options ne coupent ni n'activent de module (rien à forcer).
// La valeur effective se résout en un seul point (resolveOrgConfig → getOrgConfig.optionsGolden). Module PUR, sans libellé.
import { CHAMPS_NEUTRES } from './qualite-donnee'
import { SECTIONS_COMITE, type SectionComite } from './comite-pack'
import { CORRESPONDANCES_MES_ACTIONS, type CorrespondanceMesActions } from './mes-actions'

export { SECTIONS_COMITE, type SectionComite }

// ─── D14a : champs neutres de l'incident ───
export const GROUPES_CHAMPS_INCIDENT = ['QUALIFICATION', 'STATUT', 'CLOTURE', 'CATEGORIE', 'GRAVITE', 'CLASSEMENT_MAJEUR'] as const
export type GroupeChampIncident = typeof GROUPES_CHAMPS_INCIDENT[number]

/** Colonnes de l'incident couvertes par chaque groupe réglable. */
export const CHAMPS_GROUPE_INCIDENT: Record<GroupeChampIncident, readonly string[]> = {
  QUALIFICATION: ['qualifiePar', 'qualifieLe'],
  // Décision du 2026-11-14 : la catégorie change ce qui est déclaré → groupe à part, non neutre par défaut.
  CATEGORIE: ['taxonomieCode'],
  STATUT: ['statut'],
  CLOTURE: ['clotureLe', 'clotureCommentaire'],
  GRAVITE: ['impactEstime'],
  CLASSEMENT_MAJEUR: ['doraCriteres', 'doraClasseMajeurLe'],
}

// ─── D14b : édition réglementaire face à une donnée non validée ───
export const MODES_QUALITE_REGLEMENTAIRE = ['BLOQUANT', 'AVERTISSEMENT'] as const
export type ModeQualiteReglementaire = typeof MODES_QUALITE_REGLEMENTAIRE[number]

export interface OptionsGolden {
  /** D14a : groupes de champs dont la modification ne fait pas redescendre un incident validé en BROUILLON. */
  champsNeutresIncident: GroupeChampIncident[]
  /** D14b : BLOQUANT (défaut) ou AVERTISSEMENT (l'édition se fait, la part non validée est affichée). */
  qualiteReglementaire: ModeQualiteReglementaire
  /** D14c : sections du dossier de comité (défaut : toutes). */
  sectionsComite: SectionComite[]
  /** D14f : l'approbation d'une analyse attend la validation globale RM / RSSI (défaut : non). */
  approbationApresValidationGlobale: boolean
  /** G5a : rapprochement du porteur (texte libre) avec l'utilisateur dans « Mes actions » (défaut : nom ou e-mail). */
  mesActions: { correspondance: CorrespondanceMesActions }
  /** G5b : récapitulatif périodique « Mes actions » par e-mail (actif, horizon d'échéance en jours, plafond d'éléments listés). */
  recapActions: RecapActionsOptions
}

// ─── G5b : récapitulatif « Mes actions » ───
export interface RecapActionsOptions { actif: boolean; horizonJours: number; plafond: number }
export const RECAP_ACTIONS_DEFAUT: RecapActionsOptions = { actif: true, horizonJours: 14, plafond: 20 }
export const BORNES_RECAP = { horizonJours: [1, 90], plafond: [5, 100] } as const

function borne(v: unknown, [min, max]: readonly [number, number], defaut: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : defaut
}

/** Réglage valide d'une entrée brute (champ invalide → défaut, nombres bornés), null si ce n'est pas un objet. */
export function lireRecapActions(v: unknown): RecapActionsOptions | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const d = RECAP_ACTIONS_DEFAUT
  return {
    actif: typeof o.actif === 'boolean' ? o.actif : d.actif,
    horizonJours: borne(o.horizonJours, BORNES_RECAP.horizonJours, d.horizonJours),
    plafond: borne(o.plafond, BORNES_RECAP.plafond, d.plafond),
  }
}

export const OPTIONS_GOLDEN_DEFAUT: OptionsGolden = {
  champsNeutresIncident: ['QUALIFICATION', 'STATUT', 'CLOTURE'],
  qualiteReglementaire: 'BLOQUANT',
  sectionsComite: [...SECTIONS_COMITE],
  approbationApresValidationGlobale: false,
  mesActions: { correspondance: 'NOM_OU_EMAIL' },
  recapActions: { ...RECAP_ACTIONS_DEFAUT },
}

/** Réglage « Mes actions » valide d'une entrée brute, sinon null. */
function lireMesActions(v: unknown): OptionsGolden['mesActions'] | null {
  const c = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>).correspondance : undefined
  return (CORRESPONDANCES_MES_ACTIONS as readonly unknown[]).includes(c) ? { correspondance: c as CorrespondanceMesActions } : null
}

/** Éléments connus de `liste`, sans doublon, dans l'ordre canonique ; null si l'entrée n'est pas un tableau. */
function filtrer<T extends string>(entree: unknown, liste: readonly T[]): T[] | null {
  if (!Array.isArray(entree)) return null
  return liste.filter(x => entree.includes(x))
}

/** Options nettoyées ; chaque option absente ou invalide prend la valeur par défaut. */
export function resoudreOptionsGolden(brut: unknown): OptionsGolden {
  const o = brut && typeof brut === 'object' && !Array.isArray(brut) ? (brut as Record<string, unknown>) : {}
  const d = OPTIONS_GOLDEN_DEFAUT
  return {
    champsNeutresIncident: filtrer(o.champsNeutresIncident, GROUPES_CHAMPS_INCIDENT) ?? [...d.champsNeutresIncident],
    qualiteReglementaire: (MODES_QUALITE_REGLEMENTAIRE as readonly unknown[]).includes(o.qualiteReglementaire) ? (o.qualiteReglementaire as ModeQualiteReglementaire) : d.qualiteReglementaire,
    sectionsComite: filtrer(o.sectionsComite, SECTIONS_COMITE) ?? [...d.sectionsComite],
    approbationApresValidationGlobale: typeof o.approbationApresValidationGlobale === 'boolean' ? o.approbationApresValidationGlobale : d.approbationApresValidationGlobale,
    mesActions: lireMesActions(o.mesActions) ?? { ...d.mesActions },
    recapActions: lireRecapActions(o.recapActions) ?? { ...d.recapActions },
  }
}

/** Options brutes portées par un `rapportsConfig` (undefined si la ligne n'en porte pas : on hérite). */
export function ligneOptionsGolden(rapportsConfig: unknown): unknown {
  if (!rapportsConfig || typeof rapportsConfig !== 'object' || Array.isArray(rapportsConfig)) return undefined
  const v = (rapportsConfig as Record<string, unknown>).optionsGolden
  return v && typeof v === 'object' && !Array.isArray(v) ? v : undefined
}

/** `rapportsConfig` sans les options golden (gabarits, planifications, fréquences seulement). */
export function sansOptionsGolden(rapportsConfig: unknown): Record<string, unknown> {
  if (!rapportsConfig || typeof rapportsConfig !== 'object' || Array.isArray(rapportsConfig)) return {}
  const { optionsGolden: _o, ...reste } = rapportsConfig as Record<string, unknown>
  return reste
}

/** JSON `rapportsConfig` PROPRE de l'organisation avec ses options golden (les autres clés sont conservées). */
export function ecrireOptionsGolden(rapportsConfigPropre: unknown, opts: Partial<OptionsGolden>): Record<string, unknown> {
  return { ...sansOptionsGolden(rapportsConfigPropre), optionsGolden: opts }
}

/** Liste complète des champs neutres d'un incident : neutres de base (D6) + colonnes des groupes cochés. */
export function champsNeutresIncident(opts: Pick<OptionsGolden, 'champsNeutresIncident'> | null | undefined): string[] {
  const groupes = opts?.champsNeutresIncident ?? OPTIONS_GOLDEN_DEFAUT.champsNeutresIncident
  return [...CHAMPS_NEUTRES, ...groupes.flatMap(g => CHAMPS_GROUPE_INCIDENT[g] ?? [])]
}

/** Options PRÉSENTES et valides d'un objet brut (les autres sont absentes : elles s'héritent). */
export function optionsPartielles(brut: unknown): Partial<OptionsGolden> {
  const o = brut && typeof brut === 'object' && !Array.isArray(brut) ? (brut as Record<string, unknown>) : {}
  const out: Partial<OptionsGolden> = {}
  const neutres = filtrer(o.champsNeutresIncident, GROUPES_CHAMPS_INCIDENT)
  if (neutres) out.champsNeutresIncident = neutres
  if ((MODES_QUALITE_REGLEMENTAIRE as readonly unknown[]).includes(o.qualiteReglementaire)) out.qualiteReglementaire = o.qualiteReglementaire as ModeQualiteReglementaire
  const sections = filtrer(o.sectionsComite, SECTIONS_COMITE)
  if (sections) out.sectionsComite = sections
  if (typeof o.approbationApresValidationGlobale === 'boolean') out.approbationApresValidationGlobale = o.approbationApresValidationGlobale
  const mesActions = lireMesActions(o.mesActions)
  if (mesActions) out.mesActions = mesActions
  const recapActions = lireRecapActions(o.recapActions)
  if (recapActions) out.recapActions = recapActions
  return out
}

/** Héritage option par option : chaîne SELF-first d'options brutes (undefined = ligne sans options) → valeur effective. */
export function resoudreOptionsGoldenChaine(chaineSelfFirst: readonly unknown[], defaut: OptionsGolden = OPTIONS_GOLDEN_DEFAUT): OptionsGolden {
  return Object.assign({}, defaut, ...[...chaineSelfFirst].reverse().map(optionsPartielles)) as OptionsGolden
}

/**
 * Corps du PUT de la configuration : options PROPRES à écrire = options déjà propres à l'organisation + options envoyées
 * (valides), jamais les valeurs héritées. null si le corps ne porte aucune option valide.
 */
export function optionsGoldenDepuisCorps(body: unknown, propresExistantes: unknown): Partial<OptionsGolden> | null {
  if (!body || typeof body !== 'object') return null
  const envoyees = optionsPartielles((body as Record<string, unknown>).optionsGolden)
  if (!Object.keys(envoyees).length) return null
  return { ...optionsPartielles(propresExistantes), ...envoyees }
}

const CLES: readonly (keyof OptionsGolden)[] = ['champsNeutresIncident', 'qualiteReglementaire', 'sectionsComite', 'approbationApresValidationGlobale', 'mesActions', 'recapActions']

/** Avant / après des options réellement modifiées (journal d'audit) ; null si rien ne change. */
export function avantApresOptionsGolden(avant: OptionsGolden, apres: OptionsGolden): Record<string, { avant: unknown; apres: unknown }> | null {
  const out: Record<string, { avant: unknown; apres: unknown }> = {}
  for (const k of CLES) {
    if (JSON.stringify(avant[k]) !== JSON.stringify(apres[k])) out[k] = { avant: avant[k], apres: apres[k] }
  }
  return Object.keys(out).length ? out : null
}

/**
 * D14f : approbation d'une analyse bloquée tant que la validation globale RM / RSSI n'est pas faite. `statutDerniereDemande`
 * = statut de la dernière demande de validation globale de l'analyse (null : aucune demande, rien à attendre).
 */
export function approbationBloqueeParValidationGlobale(opts: Pick<OptionsGolden, 'approbationApresValidationGlobale'> | null | undefined, statutDerniereDemande: string | null): boolean {
  if (!opts?.approbationApresValidationGlobale) return false
  return statutDerniereDemande !== null && statutDerniereDemande !== 'APPROUVEE'
}

/** D14e : marqueur stable d'un arrêté bloqué (cible de l'unique entrée de journal pour ce rapport et cette période). */
export function cleBlocageArrete(code: string, periode: { debut: string; fin: string }): string {
  return `${code}:${periode.debut}:${periode.fin}`
}
