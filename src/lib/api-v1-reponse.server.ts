// ─── Réponse des routes de liste de l'API publique v1 (lot G4e) ─────────────────────────────────────
// Sans `?enveloppe=1` : forme historique { data, count } (contrat public, inchangé). Avec : enveloppe commune
// (lib/mcp/enveloppe.ts, la même que les outils MCP list_*), qualité comptée dans l'organisation de la clé uniquement.
import { NextRequest, NextResponse } from 'next/server'
import { envelopper } from '@/lib/mcp/enveloppe'
import { lignesQualiteOrg } from '@/lib/mcp/enveloppe.server'
import { DOMAINES } from '@/lib/mcp/domaines'
import { domaineDeRouteV1, veutEnveloppe } from '@/lib/api-v1-openapi'

/** `chemin` : chemin de la route v1 (ex. `/risks`) ; le modèle de qualité est lu dans le registre des domaines. */
export async function repondreListeV1<T>(req: NextRequest, chemin: string, data: T[], organizationId: string): Promise<NextResponse> {
  if (!veutEnveloppe(req.nextUrl.searchParams)) return NextResponse.json({ data, count: data.length })
  const qualite = domaineDeRouteV1(DOMAINES, chemin)?.qualite ?? null
  // Les routes v1 renvoient la liste complète (pas de pagination) : page 1, total = longueur, et `taille` = nombre
  // réel d'éléments (0 pour une liste vide) — la borne 1–200 de l'enveloppe MCP ne s'applique pas ici.
  const lignesQualite = qualite ? await lignesQualiteOrg(qualite, organizationId) : null
  const env = envelopper({ data, page: 1, taille: data.length, total: data.length, asOf: new Date(), lignesQualite, organisation: organizationId, edition: null })
  return NextResponse.json({ ...env, taille: data.length })
}
