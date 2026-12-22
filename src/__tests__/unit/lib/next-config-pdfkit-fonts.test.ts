// #302 — pdfkit 0.20 charge ses polices via des imports dynamiques `#standard-fonts/*` que le traçage
// de la sortie standalone de Next ne suit pas : sans cette inclusion, l'export PDF échoue en image Docker.
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

describe('next.config — traçage des polices pdfkit (#302)', () => {
  it('inclut les polices standard de pdfkit dans la sortie standalone', () => {
    const cfg = require('../../../../next.config.js')
    const inc = cfg.outputFileTracingIncludes as Record<string, string[]> | undefined
    expect(inc).toBeDefined()
    const motifs = Object.values(inc ?? {}).flat()
    expect(motifs.some((m) => m.includes('node_modules/pdfkit/js/standard-fonts'))).toBe(true)
  })

  it("garde exceljs/unzipper hors du bundle webpack (unzipper 0.12 importe @aws-sdk/client-s3, optionnel)", () => {
    const cfg = require('../../../../next.config.js')
    expect(cfg.serverExternalPackages).toEqual(expect.arrayContaining(['exceljs', 'unzipper']))
  })
})
