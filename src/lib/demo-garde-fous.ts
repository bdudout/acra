// ─── Garde-fous sortants du site de démonstration (logique pure) ─────────────
// Lot P1 de docs/specs/site-test-organisation-peuplee.md (§ 6-7). Sur une instance de
// démo, un testeur est ADMIN de sa propre organisation : il ne doit pas pouvoir
// déclencher de sortie réelle vers Internet (webhooks, connecteur d'entités REST/LDAP,
// clés d'API) ni multiplier les e-mails d'invitation ou les sous-organisations.
// Garde-fous d'instance (pas des modules) : actifs dès que l'instance est une démo
// prouvée (`isDemoInstance`), sans réglage. Hors démo, toutes les fonctions renvoient
// « pas de refus » : aucun changement de comportement.
// Couche serveur : demo-garde-fous.server.ts.

/** Fonctions à sortie réelle fermées en démo. */
export const DEMO_FONCTIONS_BLOQUEES = ['WEBHOOKS', 'CONNECTEUR_ENTITES', 'CLES_API'] as const
export type DemoFonction = (typeof DEMO_FONCTIONS_BLOQUEES)[number]

/**
 * Invitations par e-mail au plus, par organisation de démo (arbre de la racine compris). Arbitrage 1.0.6 : un
 * rattachement DIRECT d'un compte existant (e-mail d'information) compte dans le même plafond.
 */
export const DEMO_MAX_INVITATIONS_PAR_ORG = 3
/** Marqueur `details.via` du journal ORG_MEMBER_ADDED d'un rattachement DIRECT (compté dans le plafond d'invitations). */
export const VIA_RATTACHEMENT_DIRECT = 'direct' as const

/** Sous-organisations au plus, par organisation de démo (racine exclue). */
export const DEMO_MAX_SOUS_ORGS = 5

/** Codes d'erreur stables (traduits côté interface par `apiErrorMessage`, cf. api-error.ts). */
export type DemoRefusCode = 'DEMO_FONCTION_DESACTIVEE' | 'DEMO_LIMITE_INVITATIONS' | 'DEMO_LIMITE_SOUS_ORGS'
export interface DemoRefus { code: DemoRefusCode; status: 403 }

/** Vrai si `fonction` est fermée : uniquement sur une instance de démo. */
export function demoBloque(fonction: DemoFonction, demo: boolean): boolean {
  return demo && DEMO_FONCTIONS_BLOQUEES.includes(fonction)
}

/** Refus d'une fonction à sortie réelle en démo, sinon null. */
export function refusFonctionDemo(fonction: DemoFonction, demo: boolean): DemoRefus | null {
  return demoBloque(fonction, demo) ? { code: 'DEMO_FONCTION_DESACTIVEE', status: 403 } : null
}

/** Refus d'une nouvelle invitation en démo quand `invitationsEmises` atteint le plafond, sinon null. */
export function refusInvitationDemo(demo: boolean, invitationsEmises: number): DemoRefus | null {
  if (!demo) return null
  return invitationsEmises >= DEMO_MAX_INVITATIONS_PAR_ORG ? { code: 'DEMO_LIMITE_INVITATIONS', status: 403 } : null
}

/** Refus de créer `aCreer` sous-organisations en démo si le total dépasserait le plafond, sinon null. */
export function refusSousOrgsDemo(demo: boolean, sousOrgsExistantes: number, aCreer = 1): DemoRefus | null {
  if (!demo) return null
  return sousOrgsExistantes + aCreer > DEMO_MAX_SOUS_ORGS ? { code: 'DEMO_LIMITE_SOUS_ORGS', status: 403 } : null
}

/** Identifiant de la racine d'un chemin matérialisé (`/racine/…/`), ou null. */
export function racineOrg(path: string): string | null {
  const premier = path.split('/').find(s => s.length > 0)
  return premier ?? null
}
