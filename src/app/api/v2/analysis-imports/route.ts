import { NextRequest, NextResponse } from 'next/server'
import { authenticateApiRequest } from '@/lib/api-auth.server'
import { executeAnalysisImport, parseAnalysisImportRequest } from '@/lib/analysis-import'
import { auditLog, getClientIp, logger } from '@/lib/logger'
import { detailErreurContrat } from '@/lib/import-v2-erreurs'
import { estMultipart, traiterFichierV2 } from '@/lib/import-v2-fichier.server'

export const dynamic = 'force-dynamic'

/**
 * Import d'analyses v2 : contrat canonique (JSON) + idempotence obligatoire par organisation ; ou fichier + profil en
 * multipart/form-data (B-IMP-72, lib/import-v2-fichier.server).
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateApiRequest(req, 'write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  if (estMultipart(req)) return traiterFichierV2(req, auth, 'IMPORT')
  if (!auth.actorUserId) return NextResponse.json({ error: 'api_key_without_organization_member' }, { status: 422 })
  try {
    const input = parseAnalysisImportRequest(await req.json())
    const result = await executeAnalysisImport(input, { organizationId: auth.organizationId, userId: auth.actorUserId, source: 'API_V2' })
    const imported = result as { analyseId: string; replayed: boolean }
    await auditLog('ANALYSE_CREATED', { userId: `apikey:${auth.keyId}`, userRole: 'API', organizationId: auth.organizationId, targetId: imported.analyseId, targetType: 'analysis-import', ip: getClientIp(req), details: { source: 'API_V2', replayed: result.replayed } })
    return NextResponse.json(result, { status: result.replayed ? 200 : 201 })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'IDEMPOTENCY_KEY_REUSED') return NextResponse.json({ error: message }, { status: 409 })
    const details = detailErreurContrat(error)
    if (details) return NextResponse.json({ error: 'Import invalide', details }, { status: 400 })
    // Erreur interne (base, code) : le message peut révéler la requête ou la configuration, il reste dans le journal.
    logger.error('[api v2] import d’analyse en échec', { error, organizationId: auth.organizationId })
    return NextResponse.json({ error: 'import_failed' }, { status: 500 })
  }
}
