// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'
import ExcelJS from 'exceljs'
import { loadTabularWorkbook } from '@/lib/tabular-workbook'
import { checkXlsxArchive, verifyXlsxArchive, XLSX_MAX_UNCOMPRESSED_BYTES } from '@/lib/xlsx-guard'

async function workbook(rows: number) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Risques')
  ws.addRow(['Risque', 'Gravité', 'Vraisemblance'])
  for (let i = 0; i < rows; i++) ws.addRow([`Risque ${i}`, 3, 2])
  return Buffer.from(await wb.xlsx.writeBuffer())
}

describe('checkXlsxArchive', () => {
  it('accepte un classeur normal', async () => {
    expect(checkXlsxArchive(await workbook(10))).toEqual({ ok: true, entries: expect.any(Number), uncompressed: expect.any(Number) })
  })

  it('refuse un classeur dont la taille DÉCOMPRESSÉE dépasse la limite (avant tout chargement)', async () => {
    const buf = await workbook(2000)
    const res = checkXlsxArchive(buf, { maxUncompressed: 50_000 })
    expect(res).toMatchObject({ ok: false, reason: 'TOO_LARGE_UNCOMPRESSED' })
    expect(XLSX_MAX_UNCOMPRESSED_BYTES).toBeGreaterThanOrEqual(10 * 1024 * 1024)
  })

  it('refuse trop d’entrées dans l’archive', async () => {
    expect(checkXlsxArchive(await workbook(1), { maxEntries: 2 })).toMatchObject({ ok: false, reason: 'TOO_MANY_ENTRIES' })
  })

  it('refuse un contenu qui n’est pas une archive zip', () => {
    expect(checkXlsxArchive(Buffer.from('ceci n’est pas un xlsx'))).toMatchObject({ ok: false, reason: 'NOT_ZIP' })
  })

  it('refuse le zip64 (tailles masquées) plutôt que de le décompresser', async () => {
    const buf = Buffer.from(await workbook(1))
    // Marque la 1ʳᵉ entrée de l'annuaire central avec la taille sentinelle zip64.
    const cd = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
    buf.writeUInt32LE(0xffffffff, cd + 24)
    expect(checkXlsxArchive(buf)).toMatchObject({ ok: false, reason: 'ZIP64_UNSUPPORTED' })
  })
})

const CDH = Buffer.from([0x50, 0x4b, 0x01, 0x02])
const EOCD = Buffer.from([0x50, 0x4b, 0x05, 0x06])
/** Bombe : une entrée de `mo` Mo de zéros, dont l'annuaire central (et l'en-tête local) annonce 100 octets. */
async function bombe(mo: number) {
  const zip = new JSZip()
  zip.file('sheet1.xml', Buffer.alloc(mo * 1024 * 1024))
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  buf.writeUInt32LE(100, buf.indexOf(CDH) + 24)
  buf.writeUInt32LE(100, 22)
  return buf
}

describe('verifyXlsxArchive : taille RÉELLE, pas la taille annoncée', () => {
  it('accepte un classeur normal', async () => {
    expect(await verifyXlsxArchive(await workbook(500))).toMatchObject({ ok: true })
  })

  it('refuse une taille annoncée falsifiée que l’annuaire seul laisse passer', async () => {
    const buf = await bombe(60)
    expect(checkXlsxArchive(buf)).toMatchObject({ ok: true })
    expect(await verifyXlsxArchive(buf)).toEqual({ ok: false, reason: 'SIZE_MISMATCH' })
  })

  it('refuse un nombre d’entrées sous-déclaré (JSZip les lirait toutes)', async () => {
    const buf = await workbook(1)
    const eocd = buf.lastIndexOf(EOCD)
    buf.writeUInt16LE(1, eocd + 8); buf.writeUInt16LE(1, eocd + 10)
    expect(await verifyXlsxArchive(buf)).toMatchObject({ ok: false, reason: 'NOT_ZIP' })
  })

  it('refuse un flux compressé corrompu', async () => {
    const buf = await workbook(1)
    const nom = buf.readUInt16LE(26), extra = buf.readUInt16LE(28)
    buf.fill(0xff, 30 + nom + extra, 30 + nom + extra + 20)
    expect(await verifyXlsxArchive(buf)).toMatchObject({ ok: false })
  })

  it('loadTabularWorkbook refuse la bombe SANS appeler ExcelJS', async () => {
    const xlsx = Object.getPrototypeOf(new ExcelJS.Workbook().xlsx) as { load: (b: unknown) => Promise<unknown> }
    const load = vi.spyOn(xlsx, 'load')
    expect(await loadTabularWorkbook(await bombe(60), 'bombe.xlsx')).toMatchObject({ ok: false, status: 413, error: 'excel_file_too_large' })
    expect(load).not.toHaveBeenCalled()
    expect(await loadTabularWorkbook(await workbook(3), 'ok.xlsx')).toMatchObject({ ok: true })
    expect(load).toHaveBeenCalledTimes(1)
    load.mockRestore()
  })

  it('aucun autre chemin de chargement d’archive dans le code (point unique : tabular-workbook)', () => {
    const lister = (dir: string): string[] => readdirSync(dir).flatMap(n => {
      const p = path.join(dir, n)
      return statSync(p).isDirectory() ? (n === '__tests__' ? [] : lister(p)) : /\.tsx?$/.test(n) ? [p] : []
    })
    const trouves = lister(path.resolve('src')).filter(p => /\.xlsx\s*\.\s*(load|read|readFile)\(|JSZip\.loadAsync|from 'jszip'|WorkbookReader/.test(readFileSync(p, 'utf8')))
    expect(trouves.map(p => path.relative(path.resolve('src'), p))).toEqual(['lib/tabular-workbook.ts'])
  })
})
