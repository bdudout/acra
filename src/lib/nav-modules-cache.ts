// ─── Cache des modules GRC pour la navigation ────────────────────────────────
// Chaque page inclut son propre <Navbar/> : le composant se re-monte à CHAQUE
// navigation. Sans cache, l'état `modules` repart à `false` (mode cyber, EBIOS
// inline) puis rebascule en mode GRC (entrées groupées) une fois le fetch
// /api/modules résolu → les entrées de la barre se « réorganisent » visiblement
// à chaque clic. On mémorise le dernier état connu pour re-rendre d'emblée la
// bonne mise en page.
//
// ⚠️ SSR : le cache mémoire est volontairement IGNORÉ côté serveur (et par le
// tout premier rendu client) via `peek` — sinon deux requêtes utilisateurs
// partageraient l'état du processus, et le 1er rendu client divergerait du HTML
// SSR (hydration mismatch). Le cache n'accélère donc que les RE-montages client
// (navigations SPA) et, via localStorage, les rechargements complets (effect).

import type { NavModules } from './navigation'
import { ROLE_COLORS, type UserRole } from './permissions'

export const NAV_MODULES_STORAGE_KEY = 'acra:navModules'

// Recette 2026-12-16 E-K2 : le cache est LIÉ au compte (`proprietaire` = id de l'utilisateur) : un cache écrit pour un
// compte n'est jamais relu pour un autre sur le même navigateur, et il est vidé à la déconnexion et au changement
// d'organisation (clearNavModulesCache). Le changement d'organisation recharge la page : la mémoire repart à vide.

const MODULE_KEYS = ['registre', 'incidents', 'controles', 'audit', 'kri', 'reglementaire', 'profilsOperationnels', 'projets'] as const
/** Modules facultatifs de NavModules : conservés s'ils sont présents (sinon ils disparaissaient au rechargement). */
const MODULE_KEYS_FACULTATIFS = ['homologations', 'recertification', 'registreIa', 'campagnesRcsa', 'appetence', 'rapportsGrc', 'rapportsAccessibles', 'strategie', 'soaLectureSeule', 'nis2'] as const

/** Valide/normalise un objet en NavModules (ou null si non reconnaissable). */
export function parseNavModules(raw: unknown): NavModules | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  // Au moins une clé connue doit être un booléen, sinon ce n'est pas notre payload.
  if (!MODULE_KEYS.some((k) => typeof o[k] === 'boolean')) return null
  const m: NavModules = {
    registre: Boolean(o.registre),
    incidents: Boolean(o.incidents),
    controles: Boolean(o.controles),
    audit: Boolean(o.audit),
    kri: Boolean(o.kri),
    reglementaire: Boolean(o.reglementaire),
    profilsOperationnels: Boolean(o.profilsOperationnels),
    projets: Boolean(o.projets),
  }
  for (const k of MODULE_KEYS_FACULTATIFS) if (typeof o[k] === 'boolean') (m as unknown as Record<string, boolean>)[k] = o[k] as boolean
  if (typeof o.role === 'string' && Object.hasOwn(ROLE_COLORS, o.role)) m.role = o.role as UserRole
  return m
}

let mem: { proprietaire: string | null; modules: NavModules } | null = null

/** Lecture SÛRE pour le rendu (SSR + 1er rendu client) : cache mémoire uniquement (vidé à la déconnexion). */
export function peekNavModules(): NavModules | null {
  return mem?.modules ?? null
}

/**
 * Lecture COMPLÈTE (effect client seulement) : mémoire, sinon localStorage — seulement si le cache appartient à
 * `proprietaire` (id de l'utilisateur connecté). Sans propriétaire connu, rien n'est relu du localStorage.
 */
export function loadNavModules(proprietaire?: string | null): NavModules | null {
  if (mem) return !proprietaire || mem.proprietaire === proprietaire ? mem.modules : null
  if (typeof window === 'undefined' || !proprietaire) return null
  try {
    const brut = JSON.parse(localStorage.getItem(NAV_MODULES_STORAGE_KEY) ?? 'null') as { proprietaire?: unknown; modules?: unknown } | null
    if (!brut || brut.proprietaire !== proprietaire) return null
    const parsed = parseNavModules(brut.modules)
    if (parsed) mem = { proprietaire, modules: parsed }
    return parsed
  } catch {
    return null
  }
}

/** Mémorise le dernier état connu pour le compte `proprietaire` (mémoire + localStorage). */
export function setCachedNavModules(m: NavModules, proprietaire?: string | null): void {
  mem = { proprietaire: proprietaire ?? null, modules: m }
  if (typeof window === 'undefined' || !proprietaire) return
  try {
    localStorage.setItem(NAV_MODULES_STORAGE_KEY, JSON.stringify({ proprietaire, modules: m }))
  } catch {
    /* stockage indisponible (mode privé, quota) → cache mémoire seul */
  }
}

/** Vide le cache (mémoire + localStorage) : déconnexion, changement d'organisation. */
export function clearNavModulesCache(): void {
  mem = null
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(NAV_MODULES_STORAGE_KEY)
  } catch {
    /* stockage indisponible */
  }
}

/** Émis par un écran qui change ce que le menu doit montrer (statut NIS 2) : la barre relit /api/modules et remplace le cache. */
export const NAV_MODULES_CHANGES = 'acra:nav-modules-changes'

/** Test-only : réinitialise le cache mémoire. */
export function __resetNavModulesCacheForTest(): void {
  mem = null
}
