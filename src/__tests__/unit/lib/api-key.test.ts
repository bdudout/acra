import { describe, it, expect } from 'vitest'
import {
  generateApiKey, hashApiKey, parseAuthorizationHeader, verifyApiKey, maskApiKey,
  cleanScopes, hasScope, apiKeyUtilisable, API_KEY_PREFIX,
} from '@/lib/api-key'

describe('generateApiKey / hashApiKey', () => {
  it('génère un jeton acra_<prefix>_<secret>', () => {
    const k = generateApiKey()
    expect(k.plaintext.startsWith(`${API_KEY_PREFIX}_${k.prefix}_`)).toBe(true)
  })
  it('hashApiKey : format salt$hash, salé (deux appels diffèrent), vérifiable', async () => {
    const k = generateApiKey()
    const h1 = await hashApiKey(k.plaintext)
    const h2 = await hashApiKey(k.plaintext)
    expect(h1).toMatch(/^[0-9a-f]{32}\$[0-9a-f]{64}$/)
    expect(h1).not.toBe(h2) // sel aléatoire
    expect(await verifyApiKey(k.plaintext, h1)).toBe(true)
  })
  it('deux appels donnent des jetons différents', () => {
    expect(generateApiKey().plaintext).not.toBe(generateApiKey().plaintext)
  })
})

describe('parseAuthorizationHeader', () => {
  it('extrait préfixe + jeton d\'un Bearer valide', () => {
    const r = parseAuthorizationHeader('Bearer acra_ab12cd_secretpart')
    expect(r).toEqual({ prefix: 'ab12cd', plaintext: 'acra_ab12cd_secretpart' })
  })
  it('insensible à la casse de « Bearer »', () => {
    expect(parseAuthorizationHeader('bearer acra_x_y')?.prefix).toBe('x')
  })
  it('rejette les en-têtes invalides', () => {
    expect(parseAuthorizationHeader(null)).toBeNull()
    expect(parseAuthorizationHeader('acra_x_y')).toBeNull()          // pas de Bearer
    expect(parseAuthorizationHeader('Bearer autre_x_y')).toBeNull()  // mauvais préfixe
    expect(parseAuthorizationHeader('Bearer acra_')).toBeNull()      // malformé
  })
})

describe('verifyApiKey (temps constant)', () => {
  it('vrai pour le bon jeton, faux sinon', async () => {
    const k = generateApiKey()
    const h = await hashApiKey(k.plaintext)
    expect(await verifyApiKey(k.plaintext, h)).toBe(true)
    expect(await verifyApiKey(k.plaintext + 'x', h)).toBe(false)
    expect(await verifyApiKey(k.plaintext, '')).toBe(false)
    expect(await verifyApiKey(k.plaintext, 'garbage-no-dollar')).toBe(false)
  })
})

describe('scopes & utilisabilité', () => {
  it('cleanScopes : valeurs connues, défaut read', () => {
    expect(cleanScopes(['read', 'write', 'bogus'])).toEqual(['read', 'write'])
    expect(cleanScopes([])).toEqual(['read'])
    expect(cleanScopes('nope')).toEqual(['read'])
  })
  it('hasScope', () => {
    expect(hasScope(['read'], 'read')).toBe(true)
    expect(hasScope(['read'], 'write')).toBe(false)
  })
  it('maskApiKey ne révèle pas le secret', () => {
    expect(maskApiKey('ab12cd')).toBe('acra_ab12cd_••••••••')
  })
  it('apiKeyUtilisable : révoquée ou expirée → inutilisable', () => {
    const now = new Date('2026-06-01T00:00:00Z')
    expect(apiKeyUtilisable({}, now)).toBe(true)
    expect(apiKeyUtilisable({ revokedAt: '2026-05-01' }, now)).toBe(false)
    expect(apiKeyUtilisable({ expiresAt: '2026-05-01' }, now)).toBe(false)
    expect(apiKeyUtilisable({ expiresAt: '2026-12-31' }, now)).toBe(true)
  })
})

describe('scope mcp : moindre privilège et expiration par défaut (MCP-2, MCP-11)', () => {
  it('mcp combiné à write ou provision : refusé ; seul ou avec read : accepté', async () => {
    const { validerScopes } = await import('@/lib/api-key')
    expect(validerScopes(['read', 'mcp'])).toEqual({ ok: true, scopes: ['read', 'mcp'] })
    expect(validerScopes(['read', 'write', 'provision'])).toEqual({ ok: true, scopes: ['read', 'write', 'provision'] })
    expect(validerScopes(['mcp', 'write'])).toEqual({ ok: false, error: 'scopes_incompatibles' })
    expect(validerScopes(['read', 'mcp', 'provision'])).toEqual({ ok: false, error: 'scopes_incompatibles' })
  })
  it('clé mcp sans échéance : 90 jours ; échéance fournie conservée ; autres scopes inchangés', async () => {
    const { expirationParDefaut, MCP_KEY_TTL_JOURS } = await import('@/lib/api-key')
    const now = new Date('2026-11-28T00:00:00Z')
    expect(MCP_KEY_TTL_JOURS).toBe(90)
    expect(expirationParDefaut(['read', 'mcp'], null, now)?.toISOString()).toBe('2027-02-26T00:00:00.000Z')
    const fournie = new Date('2026-12-31T00:00:00Z')
    expect(expirationParDefaut(['mcp'], fournie, now)).toBe(fournie)
    expect(expirationParDefaut(['read'], null, now)).toBeNull()
  })
})

describe('clé mcp : échéance plafonnée à 365 jours', () => {
  it('au-delà de 365 jours (ou date passée lointaine) : ramenée à 365 jours ; autres scopes non plafonnés', async () => {
    const { expirationParDefaut, MCP_KEY_TTL_MAX_JOURS } = await import('@/lib/api-key')
    const now = new Date('2026-11-28T00:00:00Z')
    expect(MCP_KEY_TTL_MAX_JOURS).toBe(365)
    expect(expirationParDefaut(['mcp'], new Date('2030-01-01T00:00:00Z'), now)?.toISOString()).toBe('2027-11-28T00:00:00.000Z')
    const loin = new Date('2030-01-01T00:00:00Z')
    expect(expirationParDefaut(['read', 'write'], loin, now)).toBe(loin)
  })
})
