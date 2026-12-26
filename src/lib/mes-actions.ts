// ─── « Mes actions » (lot G5a) — PUR ─────────────────────────────────────────────────────────────────────────────────
// Spec : docs/specs/puits-donnees-golden-reporting.md §6.2. Le porteur d'une action est un TEXTE LIBRE : il est rapproché
// de l'utilisateur de la session par égalité stricte (après normalisation casse / accents / espaces) au nom complet, à
// l'adresse e-mail ou à sa partie locale si elle contient . _ ou - ; jamais par correspondance partielle (« Jean » ≠ « Jean Dupont »). Un porteur
// peut citer plusieurs personnes séparées par , ; / | ou un retour à la ligne.
// Mode réglable par l'ADMIN (option golden `mesActions.correspondance`, lib/options-golden) : NOM_OU_EMAIL (défaut) ou
// EMAIL_SEUL (adresse complète uniquement, pour les organisations où des homonymes existent).

import { effectiveStatut } from './risk-action'

export const CORRESPONDANCES_MES_ACTIONS = ['NOM_OU_EMAIL', 'EMAIL_SEUL'] as const
export type CorrespondanceMesActions = typeof CORRESPONDANCES_MES_ACTIONS[number]

/** Page où une demande de validation se tranche. */
export const LIEN_VALIDATIONS = '/validations'

export interface IdentiteUtilisateur { name: string | null; email: string | null }

/** Minuscules, sans accents, espaces réduits. */
function normaliser(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Vrai si le porteur (texte libre) désigne l'utilisateur. */
export function estMonAction(porteur: string | null | undefined, user: IdentiteUtilisateur, mode: CorrespondanceMesActions = 'NOM_OU_EMAIL'): boolean {
  const email = normaliser(user.email)
  const cles = new Set<string>()
  if (email) cles.add(email)
  if (mode === 'NOM_OU_EMAIL') {
    const nom = normaliser(user.name)
    if (nom) cles.add(nom)
    const local = email.includes('@') ? email.slice(0, email.indexOf('@')) : ''
    // Partie locale seulement si elle est nominative (séparateur . _ -) : « rssi@org.fr » ne vaut pas le porteur « RSSI ».
    if (/[._-]/.test(local)) cles.add(local)
  }
  if (!cles.size) return false
  return (porteur ?? '').split(/[,;/|\n]/).some(p => { const n = normaliser(p); return !!n && cles.has(n) })
}

/**
 * Compte désigné par ce texte, s'il n'y en a qu'UN : adresse e-mail complète, sinon nom complet. Un texte en forme
 * d'adresse n'est jamais rapproché d'un nom (le nom se modifie dans le profil). Plusieurs personnes ou homonymes : null.
 */
export function membreDesigne<T extends IdentiteUtilisateur>(porteur: string | null | undefined, membres: readonly T[]): T | null {
  const texte = normaliser(porteur)
  if (!texte) return null
  const trouves = membres.filter(m => normaliser(texte.includes('@') ? m.email : m.name) === texte)
  return trouves.length === 1 ? trouves[0] : null
}

/**
 * Fragments à rechercher (« contient », casse ignorée) pour PRÉFILTRER en base les actions susceptibles de désigner
 * l'utilisateur ; le rapprochement exact reste estMonAction. Mêmes clés que estMonAction, en texte saisi.
 */
export function prefiltresPorteur(user: IdentiteUtilisateur, mode: CorrespondanceMesActions = 'NOM_OU_EMAIL'): string[] {
  const email = (user.email ?? '').trim()
  const out = new Set<string>()
  if (email) out.add(email)
  if (mode === 'NOM_OU_EMAIL') {
    const nom = (user.name ?? '').replace(/\s+/g, ' ').trim()
    if (nom) out.add(nom)
    const local = email.includes('@') ? email.slice(0, email.indexOf('@')) : ''
    if (/[._-]/.test(local)) out.add(local)
  }
  return [...out]
}

/** Actions dont le porteur désigne l'utilisateur. */
export function filtrerMesActions<T extends { porteur: string | null }>(items: T[], user: IdentiteUtilisateur, mode: CorrespondanceMesActions = 'NOM_OU_EMAIL'): T[] {
  return items.filter(i => estMonAction(i.porteur, user, mode))
}

/**
 * Demande de validation qui revient à l'utilisateur : EN_ATTENTE, dont il n'est pas le demandeur, et dont il est le
 * valideur désigné ou qui n'en a pas, et qu'il a dans tous les cas le droit de trancher (`peutTrancher`, même règle que la page
 * Validations — le propriétaire d'une analyse y est déjà exclu).
 */
export function doitTraiterDemande(d: { statut: string; demandeurId: string; valideurId: string | null }, userId: string, peutTrancher: boolean): boolean {
  if (d.statut !== 'EN_ATTENTE' || d.demandeurId === userId) return false
  if (!peutTrancher) return false
  return !d.valideurId || d.valideurId === userId
}

/** Demande de validation à traiter, telle que livrée par GET /api/actions?mine=1. */
export interface ValidationAFaire { id: string; type: string; libelle: string; createdAt: string | Date; lien: string }

/** Jours de retard d'une action (0 si faite, sans échéance ou à échéance future ; au moins 1 sinon). */
export function joursDeRetard(it: { echeance: Date | null; statut: string }, now: Date): number {
  if (effectiveStatut(it, now) !== 'EN_RETARD' || !it.echeance) return 0
  return Math.max(1, Math.floor((now.getTime() - it.echeance.getTime()) / 86_400_000))
}
