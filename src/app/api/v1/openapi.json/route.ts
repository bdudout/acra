import { NextResponse } from 'next/server'
import { DOMAINES } from '@/lib/mcp/domaines'
import { genererOpenApi } from '@/lib/api-v1-openapi'

export const dynamic = 'force-dynamic'

// GET /api/v1/openapi.json — spécification OpenAPI (3.0.3) de l'API publique v1, générée depuis le registre des
// domaines (lib/mcp/domaines.ts). Publique (documentation) ; les endpoints eux-mêmes exigent une clé d'API Bearer.
export async function GET() {
  return NextResponse.json(genererOpenApi(DOMAINES))
}
