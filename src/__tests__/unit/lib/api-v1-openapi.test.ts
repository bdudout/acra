// Description OpenAPI de l'API publique v1 générée depuis le registre des domaines (spec puits-donnees-golden §7.3)
// et opt-in de l'enveloppe commune (§7.2) sur les routes de liste.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { DOMAINES } from '@/lib/mcp/domaines'
import { genererOpenApi, routesListeV1, veutEnveloppe } from '@/lib/api-v1-openapi'
import { APP_VERSION } from '@/lib/app-version'
import { contratOpenApiV1 } from '../../helpers/openapi-v1-contrat-1.0.0'

const V1 = join(process.cwd(), 'src/app/api/v1')

function routesFichiers(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) return routesFichiers(p)
    return n === 'route.ts' ? [p] : []
  })
}

/** Routes v1 de liste lues sur le disque : un handler GET, hors document OpenAPI, chemin sans paramètre. */
function routesListeSurDisque(): string[] {
  return routesFichiers(V1)
    .filter(f => /export\s+async\s+function\s+GET\b/.test(readFileSync(f, 'utf8')))
    .map(f => '/' + relative(V1, f).split(sep).slice(0, -1).join('/'))
    .filter(c => c !== '/openapi.json' && !c.includes('['))
    .sort()
}

describe('veutEnveloppe', () => {
  it('opt-in strict : enveloppe=1 (ou true) seulement', () => {
    expect(veutEnveloppe(new URLSearchParams('enveloppe=1'))).toBe(true)
    expect(veutEnveloppe(new URLSearchParams('enveloppe=true'))).toBe(true)
    expect(veutEnveloppe(new URLSearchParams(''))).toBe(false)
    expect(veutEnveloppe(new URLSearchParams('enveloppe=0'))).toBe(false)
    expect(veutEnveloppe(new URLSearchParams('enveloppe='))).toBe(false)
    expect(veutEnveloppe(new URLSearchParams('autre=1'))).toBe(false)
  })
})

describe('genererOpenApi', () => {
  const doc = genererOpenApi(DOMAINES, '9.9.9') as {
    openapi: string; info: { version: string; 'x-acra-version': string }; security: unknown[]
    components: { securitySchemes: Record<string, { type: string; scheme: string }>; schemas: Record<string, unknown> }
    paths: Record<string, Record<string, { operationId: string; parameters?: Array<{ name: string; in: string; schema: { type: string } }>; responses: Record<string, { 'x-acra-enveloppe'?: { $ref: string } }> }>>
  }
  it('OpenAPI 3.0.3, version de contrat 1.0.0, version ACRA en x-acra-version, sécurité Bearer comme l’existant', () => {
    expect(doc.openapi).toBe('3.0.3')
    expect(doc.info.version).toBe('1.0.0')
    expect(doc.info['x-acra-version']).toBe('9.9.9')
    expect(doc.security).toEqual([{ apiKey: [] }])
    expect(doc.components.securitySchemes.apiKey).toMatchObject({ type: 'http', scheme: 'bearer' })
    expect((genererOpenApi(DOMAINES) as { info: Record<string, string> }).info['x-acra-version']).toBe(APP_VERSION)
  })
  it('un GET par route de liste du registre, avec le paramètre enveloppe et la forme enveloppée en extension', () => {
    for (const r of routesListeV1(DOMAINES)) {
      const op = doc.paths[r.chemin]?.get
      expect(op, r.chemin).toBeDefined()
      expect(op.operationId).toBe(r.operationId)
      const p = op.parameters?.find(x => x.name === 'enveloppe')
      expect(p, r.chemin).toMatchObject({ in: 'query' })
      expect(op.responses['200']['x-acra-enveloppe']).toEqual({ $ref: '#/components/schemas/Enveloppe' })
      expect(op.responses['401']).toBeDefined()
    }
    expect(doc.components.schemas.Enveloppe).toMatchObject({ properties: { data: { type: 'array', items: {} } } })
  })
  it('les opérations d’écriture existantes restent décrites', () => {
    expect(doc.paths['/incidents'].post.operationId).toBe('createIncidents')
    expect(doc.paths['/controls/{id}/results'].post.operationId).toBe('pushControlResult')
    expect(doc.paths['/import'].post.operationId).toBe('bulkImport')
  })
  it('non-régression : le document publié avant G4e (contrat 1.0.0) est inclus tel quel, seuls des ajouts', () => {
    const ancien = contratOpenApiV1()
    const nouveau = genererOpenApi(DOMAINES, '9.9.9')
    // Chaque clé/valeur de l'ancien document existe à l'identique dans le nouveau (les tableaux à l'identique,
    // sauf `parameters`, absent de l'ancien : ajout du paramètre enveloppe).
    const inclus = (a: unknown, b: unknown, chemin: string): void => {
      if (Array.isArray(a)) { expect(b, chemin).toEqual(a); return }
      if (a && typeof a === 'object') {
        expect(b && typeof b === 'object', chemin).toBe(true)
        for (const [k, v] of Object.entries(a)) inclus(v, (b as Record<string, unknown>)[k], `${chemin}.${k}`)
        return
      }
      expect(b, chemin).toBe(a)
    }
    inclus(ancien, nouveau, '$')
    // Pas de syntaxe 3.1 (type tableau) dans les schémas.
    expect(JSON.stringify(nouveau)).not.toMatch(/"type":\[/)
  })
  it('fonction pure : deux appels donnent le même document', () => {
    expect(genererOpenApi(DOMAINES, '1')).toEqual(genererOpenApi(DOMAINES, '1'))
  })
})

describe('cohérence disque ↔ registre ↔ document', () => {
  it('chaque route v1 de liste a une entrée de registre et un chemin GET dans le document, et inversement', () => {
    const disque = routesListeSurDisque()
    expect(disque.length).toBeGreaterThan(0)
    const registre = routesListeV1(DOMAINES).map(r => r.chemin).sort()
    expect(registre).toEqual(disque)
    const doc = genererOpenApi(DOMAINES, 'x') as { paths: Record<string, Record<string, unknown>> }
    const documentees = Object.entries(doc.paths).filter(([, ops]) => 'get' in ops).map(([c]) => c).sort()
    expect(documentees).toEqual(disque)
  })
})
