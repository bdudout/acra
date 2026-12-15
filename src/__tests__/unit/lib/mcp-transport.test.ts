// Transport HTTP MCP (PUR) : Origin, MCP-Protocol-Version, taille du corps, lots JSON-RPC, résumé borné des arguments.
import { describe, expect, it } from 'vitest'
import { verifierTransport, verifierLot, resumerArguments, MCP_MAX_BODY_BYTES, MCP_MAX_LOT } from '@/lib/mcp/transport'

const h = (o: { origin?: string; version?: string; longueur?: string } = {}) => ({ origin: o.origin ?? null, protocolVersion: o.version ?? null, contentLength: o.longueur ?? null })
const APP = 'https://acra.test'

describe('verifierTransport (MCP-18)', () => {
  it('sans Origin ni version : accepté (client machine)', () => {
    expect(verifierTransport(h(), APP)).toEqual({ ok: true })
  })
  it('Origin de l’application : accepté ; autre origine ou « null » : 403', () => {
    expect(verifierTransport(h({ origin: APP }), APP)).toEqual({ ok: true })
    expect(verifierTransport(h({ origin: 'https://evil.test' }), APP)).toEqual({ ok: false, status: 403, error: 'origin_not_allowed' })
    expect(verifierTransport(h({ origin: 'null' }), APP)).toMatchObject({ ok: false, status: 403 })
  })
  it('MCP-Protocol-Version inconnue : 400 ; connue : acceptée', () => {
    expect(verifierTransport(h({ version: '2025-06-18' }), APP)).toEqual({ ok: true })
    expect(verifierTransport(h({ version: '1999-01-01' }), APP)).toEqual({ ok: false, status: 400, error: 'unsupported_protocol_version' })
  })
  it('corps annoncé au-delà de 1 Mo : 413', () => {
    expect(MCP_MAX_BODY_BYTES).toBe(1_000_000)
    expect(verifierTransport(h({ longueur: String(MCP_MAX_BODY_BYTES + 1) }), APP)).toEqual({ ok: false, status: 413, error: 'payload_too_large' })
    expect(verifierTransport(h({ longueur: '512' }), APP)).toEqual({ ok: true })
  })
})

describe('originApplication', () => {
  it('origine de NEXTAUTH_URL ; sans NEXTAUTH_URL : aucune origine acceptée (pas de repli sur Host ni sur l’URL de requête)', async () => {
    const { originApplication } = await import('@/lib/mcp/transport')
    expect(originApplication('https://acra.test/')).toBe('https://acra.test')
    expect(originApplication(undefined)).toBe('')
    expect(originApplication('pas une url')).toBe('')
    expect(verifierTransport(h({ origin: 'http://localhost:3005' }), originApplication(undefined))).toMatchObject({ ok: false, status: 403 })
    expect(verifierTransport(h(), originApplication(undefined))).toEqual({ ok: true })
  })
})

describe('verifierLot (MCP-5)', () => {
  const msg = { jsonrpc: '2.0', id: 1, method: 'ping' }
  it('message unique : un message, pas un lot', () => {
    expect(verifierLot(msg, null)).toEqual({ ok: true, lot: false, messages: [msg] })
  })
  it('lot plafonné à 10 messages', () => {
    expect(MCP_MAX_LOT).toBe(10)
    expect(verifierLot(Array(10).fill(msg), '2025-03-26')).toMatchObject({ ok: true, lot: true })
    expect(verifierLot(Array(11).fill(msg), '2025-03-26')).toEqual({ ok: false, status: 400, error: 'batch_too_large' })
    expect(verifierLot([], null)).toEqual({ ok: false, status: 400, error: 'empty_batch' })
  })
  it('lot refusé quand la version négociée est 2025-06-18 (lots retirés du protocole)', () => {
    expect(verifierLot([msg], '2025-06-18')).toEqual({ ok: false, status: 400, error: 'batch_not_supported' })
  })
})

describe('resumerArguments (MCP-10)', () => {
  it('garde identifiants, codes, nombres et booléens ; jamais le texte libre ; objets et listes réduits à leur taille', () => {
    const r = resumerArguments({
      analyseId: 'cmabc123', methode: 'PROJET_360', limite: 30, actif: true,
      recherche: 'fuite de données santé', risque: { nom: 'Secret', description: 'texte long' }, mesures: [1, 2, 3],
    })
    expect(r).toEqual({
      analyseId: 'cmabc123', methode: 'PROJET_360', limite: 30, actif: true,
      recherche: { longueur: 22 }, risque: { champs: 2 }, mesures: { elements: 3 },
    })
    expect(JSON.stringify(r)).not.toContain('Secret')
  })
  it('liste blanche : seules les clés d’identifiant ou de filtre codé gardent leur valeur ; jamais recherche, q ni e-mail', () => {
    const r = resumerArguments({ analyseId: 'a1', recherche: 'adherent', q: 'motcle', nom: 'Dupont', porteur: 'jean.dupont@ex.fr', targetId: 'jean@ex.fr', code: 'ISO27001' })
    expect(r).toEqual({ analyseId: 'a1', recherche: { longueur: 8 }, q: { longueur: 6 }, nom: { longueur: 6 }, porteur: { longueur: 17 }, targetId: { longueur: 10 }, code: 'ISO27001' })
  })
  it('borné : au plus 20 arguments, identifiant long tronqué en longueur ; entrée non objet → vide', () => {
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`a${i}`, i]))
    const r = resumerArguments(many)
    expect(Object.keys(r)).toHaveLength(21)
    expect(r._tronque).toBe(true)
    expect(resumerArguments({ analyseId: 'x'.repeat(200) })).toEqual({ analyseId: { longueur: 200 } })
    expect(resumerArguments('nope')).toEqual({})
  })
})

describe('lireCorpsBorne (MCP-18, flux sans Content-Length)', () => {
  const flux = (morceaux: number, taille: number, tire: { n: number }) => new ReadableStream<Uint8Array>({
    pull(c) { if (tire.n >= morceaux) return c.close(); tire.n++; c.enqueue(new Uint8Array(taille).fill(0x20)) },
  })
  it('lit un corps sous la limite', async () => {
    const { lireCorpsBorne } = await import('@/lib/mcp/transport')
    const r = await lireCorpsBorne(new Response('{"a":1}').body, 100)
    expect(r).toEqual({ ok: true, texte: '{"a":1}' })
    expect(await lireCorpsBorne(null, 100)).toEqual({ ok: true, texte: '' })
  })
  it('coupe dès que la limite est dépassée, sans lire la suite du flux', async () => {
    const { lireCorpsBorne } = await import('@/lib/mcp/transport')
    const tire = { n: 0 }
    expect(await lireCorpsBorne(flux(100, 64 * 1024, tire), MCP_MAX_BODY_BYTES)).toEqual({ ok: false })
    expect(tire.n).toBeLessThanOrEqual(17)
  })
})
