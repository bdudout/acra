// ─── API v2 : détail codé d'une erreur de contrat d'import (PUR) ─────────────
// Jamais le message brut d'une exception : il peut révéler une requête SQL ou la configuration.

import { ZodError } from 'zod'

/** Détail d'une erreur due à l'appelant (`invalid_json`, `champ:code`, `duplicate_external_id:…`) ; null = erreur interne. */
export function detailErreurContrat(error: unknown): string | null {
  if (error instanceof SyntaxError) return 'invalid_json'
  if (error instanceof ZodError) return error.issues.slice(0, 20).map(i => `${i.path.join('.')}:${i.code}`).join(', ')
  if (error instanceof Error && error.message.startsWith('duplicate_external_id:')) return error.message
  return null
}
