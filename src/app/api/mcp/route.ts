// ─── Endpoint serveur MCP (`/api/mcp`) ───────────────────────────────────────
// Transport HTTP requête→réponse JSON (variante non-streamée, conforme MCP). Ordre
// des gardes (cf. docs/mcp-cadrage.md §4) : (1) interrupteur d'instance `mcpEnabled`
// + clé d'API valide + scope `mcp` (via `authenticateMcpRequest`) ; (2) rate limit
// `mcp:<keyId>` ; (3) dispatch JSON-RPC vers les outils, STRICTEMENT org-scopés à la
// clé et à son acteur ; (4) audit `MCP_TOOL_INVOKED` (+ transfert SIEM via auditLog). Aucune
// mutation directe : les écritures passent par des propositions validées par un humain. En amont : contrôles de
// transport (Origin, MCP-Protocol-Version, taille du corps, lots) — cf. lib/mcp/transport.ts.

import { APP_VERSION } from '@/lib/app-version'
import { MCP_INSTRUCTIONS } from '@/lib/mcp/instructions'
import { NextRequest, NextResponse } from 'next/server'
import { authenticateMcpRequest } from '@/lib/mcp/auth.server'
import { buildMcpTools, type McpContext } from '@/lib/mcp/tools.server'
import { dispatchMcpMessage, JSONRPC_ERRORS } from '@/lib/mcp/protocol'
import { rateLimit, rateLimitHeaders, LIMIT_MCP } from '@/lib/rate-limit'
import { auditLog, getClientIp } from '@/lib/logger'
import { verifierTransport, originApplication, verifierLot, resumerArguments, lireCorpsBorne, MCP_MAX_BODY_BYTES } from '@/lib/mcp/transport'

export const dynamic = 'force-dynamic'

/** Identité et consignes communes à tous les clients MCP (Claude, Codex, Mistral Vibe…). */
const DISPATCH = { serverInfo: { name: 'acra', title: 'ACRA — Augmented Cyber Risk Analysis', version: APP_VERSION }, instructions: MCP_INSTRUCTIONS }

/** Réponse JSON-RPC d'erreur de transport (corps illisible). */
function parseError() {
  return NextResponse.json(
    { jsonrpc: '2.0', id: null, error: { code: JSONRPC_ERRORS.PARSE, message: 'Parse error' } },
    { status: 400 },
  )
}

// GET : pas de flux initié par le serveur en phase 1 (transport requête→réponse).
export async function GET() {
  return NextResponse.json({ error: 'method_not_allowed' }, { status: 405, headers: { Allow: 'POST' } })
}

// POST /api/mcp — un message (ou lot) JSON-RPC MCP.
export async function POST(req: NextRequest) {
  // Transport (MCP-18) : Origin de l'application si présent, version de protocole supportée, taille annoncée bornée.
  const protocolVersion = req.headers.get('mcp-protocol-version')
  const transport = verifierTransport(
    { origin: req.headers.get('origin'), protocolVersion, contentLength: req.headers.get('content-length') },
    originApplication(process.env.NEXTAUTH_URL),
  )
  if (!transport.ok) return NextResponse.json({ error: transport.error }, { status: transport.status })

  const auth = await authenticateMcpRequest(req)
  // 401 : schéma attendu annoncé au client (RFC 6750), comme le prévoit l'autorisation MCP.
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, ...(auth.status === 401 ? { headers: { 'WWW-Authenticate': 'Bearer realm="acra-mcp"' } } : {}) })

  // Rate limiting par clé d'API (indépendant de l'IP — accès machine) : un jeton par message JSON-RPC (MCP-5).
  const debit = async () => {
    const rl = await rateLimit(`mcp:${auth.keyId}`, LIMIT_MCP.limit, LIMIT_MCP.windowMs)
    return rl.allowed ? null : NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: rateLimitHeaders(rl.remaining, rl.resetAt) })
  }
  const limite = await debit()
  if (limite) return limite

  // Corps lu en flux et coupé au-delà de 1 Mo, sans tout charger (Content-Length peut manquer ou mentir).
  let body: unknown
  try {
    const lu = await lireCorpsBorne(req.body, MCP_MAX_BODY_BYTES)
    if (!lu.ok) return NextResponse.json({ error: 'payload_too_large' }, { status: 413 })
    body = JSON.parse(lu.texte)
  } catch {
    return parseError()
  }

  // Lot plafonné (et refusé en 2025-06-18, qui a retiré les lots) — MCP-5.
  const lot = verifierLot(body, protocolVersion)
  if (!lot.ok) return NextResponse.json({ error: lot.error }, { status: lot.status })

  // Messages suivants d'un lot : un jeton de débit chacun (le premier a été pris avant la lecture du corps).
  for (let i = 1; i < lot.messages.length; i++) {
    const refus = await debit()
    if (refus) return refus
  }

  const tools = buildMcpTools()
  const ctx: McpContext = { organizationId: auth.organizationId, keyId: auth.keyId, acteur: auth.acteur }
  const ip = getClientIp(req)

  // Journalise chaque invocation d'outil et chaque tools/list (best-effort ; alimente aussi le SIEM) — MCP-10 :
  // arguments résumés et bornés (identifiants, filtres ; jamais de texte libre) et volume de la réponse.
  // tools/list : même action (MCP_TOOL_INVOKED) marquée `methode: 'tools/list'`, exclue des outils appelés (lib/mcp/activity.ts).
  const audit = (tool: string, okCall: boolean, msg: unknown, response: unknown, liste = false) => {
    const params = (msg as { params?: { arguments?: unknown } } | null)?.params
    return auditLog('MCP_TOOL_INVOKED', {
      organizationId: auth.organizationId, userId: auth.acteur.userId, ip, targetType: 'mcp-tool', targetId: tool,
      details: {
        keyId: auth.keyId, tool, ok: okCall,
        ...(liste ? { methode: 'tools/list' } : { args: resumerArguments(params?.arguments) }),
        octetsReponse: response ? Buffer.byteLength(JSON.stringify(response), 'utf8') : 0,
      },
    }).catch(() => {})
  }

  const responses: unknown[] = []
  for (const msg of lot.messages) {
    const { response, invoked } = await dispatchMcpMessage(msg, tools, ctx, DISPATCH)
    if (invoked) await audit(invoked.tool, invoked.ok, msg, response)
    else if ((msg as { method?: unknown } | null)?.method === 'tools/list' && response) await audit('tools/list', !('error' in response), msg, response, true)
    if (response) responses.push(response)
  }
  // Notification(s) seule(s) (aucune réponse) → 202 Accepted, corps vide.
  if (responses.length === 0) return new NextResponse(null, { status: 202 })
  return NextResponse.json(lot.lot ? responses : responses[0])
}
