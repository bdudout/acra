// ─── Libellés du journal d'audit ──────────────────────────────────────────────
// Affichage seulement : le code stocké reste visible à côté du libellé, et sert seul au filtre et à l'export.
import type { Translations } from '@/lib/i18n'

const lire = (table: object, cle: string): string | null =>
  Object.hasOwn(table, cle) ? (table as Record<string, string>)[cle] : null

/** `details.scope` d'un événement (objet, ou JSON tel qu'enregistré). */
const portee = (details: unknown): unknown => {
  try { return ((typeof details === 'string' ? JSON.parse(details) : details) as { scope?: unknown } | null)?.scope } catch { return undefined }
}
/**
 * Libellé d'un code d'action, ou `null` s'il n'est pas traduit (afficher alors le code seul). Les incidents sont
 * enregistrés sous ORGANIZATION_CONFIG_UPDATED : `details` permet de les nommer sans toucher au journal.
 */
export const libelleActionAudit = (t: Pick<Translations, 'auditActions' | 'auditCibles'>, code: string, details?: unknown) =>
  code === 'ORGANIZATION_CONFIG_UPDATED' && portee(details) === 'incident' ? t.auditCibles.incident : lire(t.auditActions, code)
/** Rôle traduit, sinon la valeur enregistrée. */
export const libelleRoleAudit = (t: Pick<Translations, 'roles'>, role: string) => lire(t.roles, role) ?? role
/** Type de cible traduit (la casse varie selon les événements), sinon la valeur enregistrée. */
export const libelleCibleAudit = (t: Pick<Translations, 'auditCibles'>, cible: string) => lire(t.auditCibles, cible.toLowerCase()) ?? cible
