// ─── Téléchargement de la déclaration d'applicabilité (SoA) : règle unique (arbitrage 1.0.6, LOT 2) ───
// Lue par GET /api/organizations/[orgId]/conformite/soa (CSV, PDF, PPTX) et par l'écran /conformite (liens masqués,
// motif au survol). Aucun droit existant n'est retiré, sauf aux rôles en lecture seule (Lecteur, Métier) : ils ne
// téléchargent la SoA que si l'ADMIN de l'organisation l'autorise (`soaLectureSeuleActive`, éteint par défaut).
import type { UserRole } from './permissions'

/** Rôles en lecture seule : SoA seulement si l'organisation l'autorise. */
export const ROLES_LECTURE_SEULE_SOA: readonly UserRole[] = ['LECTEUR', 'METIER']

/** Code d'erreur stable (403, traduit par `t.apiErrors`) d'un téléchargement refusé. */
export const SOA_LECTURE_SEULE = 'SOA_LECTURE_SEULE' as const

/** Motif du refus (null = téléchargement permis). `role` = rôle EFFECTIF dans l'organisation de la SoA. */
export function motifRefusSoa(role: UserRole | null | undefined, cfg: { soaLectureSeuleActive: boolean }): typeof SOA_LECTURE_SEULE | null {
  if (!role) return SOA_LECTURE_SEULE
  if (ROLES_LECTURE_SEULE_SOA.includes(role) && !cfg.soaLectureSeuleActive) return SOA_LECTURE_SEULE
  return null
}

/** L'utilisateur peut-il télécharger la SoA de l'organisation ? */
export function peutTelechargerSoa(role: UserRole | null | undefined, cfg: { soaLectureSeuleActive: boolean }): boolean {
  return motifRefusSoa(role, cfg) === null
}
