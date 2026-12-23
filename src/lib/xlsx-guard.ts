// ─── Garde d'archive XLSX avant décompression ────────────────────────────────
// ExcelJS (JSZip) décompresse TOUT le classeur en mémoire avant que la route ne
// plafonne feuilles/lignes : un xlsx de 9 Mo (sous la limite d'envoi) bloquait
// l'event loop ~15 s (constat d'audit 2026-09-28). Deux temps :
//  1. `checkXlsxArchive` lit l'annuaire central sans rien décompresser et refuse une taille
//     annoncée excessive, trop d'entrées ou le zip64 (tailles masquées) ;
//  2. `verifyXlsxArchive` ne CROIT PAS cette annonce : chaque entrée est décompressée en flux
//     (octets comptés puis jetés, hors du fil principal) et abandonnée dès qu'elle dépasse son
//     annonce. Le total réel est donc borné par le plafond cumulé (audit 2026-12-23, bombe zip).
// L'annuaire est lu comme JSZip le lit ; tout écart d'interprétation possible (octets ajoutés,
// nombre d'entrées faux, zip64) est refusé, sinon la garde vérifierait autre chose que ce qui est chargé.

import { createInflateRaw } from 'node:zlib'

/** Taille décompressée maximale acceptée (somme des entrées). */
export const XLSX_MAX_UNCOMPRESSED_BYTES = 40 * 1024 * 1024
/** Nombre maximal d'entrées dans l'archive (feuilles, styles, médias…). */
export const XLSX_MAX_ENTRIES = 2000

export type XlsxArchiveCheck =
  | { ok: true; entries: number; uncompressed: number }
  | { ok: false; reason: 'NOT_ZIP' | 'TOO_MANY_ENTRIES' | 'TOO_LARGE_UNCOMPRESSED' | 'ZIP64_UNSUPPORTED' | 'SIZE_MISMATCH' }

const EOCD_SIG = 0x06054b50
const CDH_SIG = 0x02014b50
const LFH_SIG = 0x04034b50
const MAX16 = 0xffff
const MAX32 = 0xffffffff

interface Entree { method: number; flags: number; compressed: number; size: number; offset: number }
type Limites = { maxUncompressed?: number; maxEntries?: number }
type Refus = Extract<XlsxArchiveCheck, { ok: false }>
const refus = (reason: Refus['reason']): Refus => ({ ok: false, reason })

function lireAnnuaire(buf: Uint8Array, limits: Limites): Refus | { ok: true; entrees: Entree[]; uncompressed: number } {
  const maxUncompressed = limits.maxUncompressed ?? XLSX_MAX_UNCOMPRESSED_BYTES
  const maxEntries = limits.maxEntries ?? XLSX_MAX_ENTRIES
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  // Fin d'annuaire central : dans les 22 + 65 535 derniers octets (commentaire max).
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - MAX16); i--) {
    if (view.getUint32(i, true) === EOCD_SIG) { eocd = i; break }
  }
  if (eocd < 0) return refus('NOT_ZIP')
  const total = view.getUint16(eocd + 10, true)
  const cdSize = view.getUint32(eocd + 12, true)
  const cdOffset = view.getUint32(eocd + 16, true)
  // Une seule de ces sentinelles suffit pour que JSZip suive l'annuaire zip64.
  if ([4, 6, 8, 10].some(o => view.getUint16(eocd + o, true) === MAX16) || cdSize === MAX32 || cdOffset === MAX32) return refus('ZIP64_UNSUPPORTED')
  if (total > maxEntries) return refus('TOO_MANY_ENTRIES')
  const entrees: Entree[] = []
  let off = cdOffset
  let uncompressed = 0
  for (let n = 0; n < total; n++) {
    if (off + 46 > buf.length || view.getUint32(off, true) !== CDH_SIG) return refus('NOT_ZIP')
    const e: Entree = {
      flags: view.getUint16(off + 8, true), method: view.getUint16(off + 10, true),
      compressed: view.getUint32(off + 20, true), size: view.getUint32(off + 24, true), offset: view.getUint32(off + 42, true),
    }
    if (e.size === MAX32 || e.compressed === MAX32 || e.offset === MAX32) return refus('ZIP64_UNSUPPORTED')
    uncompressed += e.size
    if (uncompressed > maxUncompressed) return refus('TOO_LARGE_UNCOMPRESSED')
    entrees.push(e)
    off += 46 + view.getUint16(off + 28, true) + view.getUint16(off + 30, true) + view.getUint16(off + 32, true)
  }
  // JSZip ignore le nombre annoncé (il lit tant qu'il trouve des entrées) et décale ses lectures si l'annuaire
  // ne touche pas l'enregistrement de fin : l'annuaire lu ici doit s'arrêter exactement là.
  if (off !== eocd || cdOffset + cdSize !== eocd) return refus('NOT_ZIP')
  return { ok: true, entrees, uncompressed }
}

/** Inspecte l'annuaire central d'un zip et applique les plafonds aux tailles ANNONCÉES (rien n'est décompressé). */
export function checkXlsxArchive(buf: Uint8Array, limits: Limites = {}): XlsxArchiveCheck {
  const a = lireAnnuaire(buf, limits)
  return a.ok ? { ok: true, entries: a.entrees.length, uncompressed: a.uncompressed } : a
}

/** Octets réellement produits par une entrée compressée, arrêt dès que `max` est dépassé ; null si le flux est invalide. */
async function tailleReelle(donnees: Uint8Array, max: number): Promise<number | null> {
  const flux = createInflateRaw()
  let n = 0
  try {
    flux.end(donnees)
    for await (const morceau of flux) {
      n += (morceau as Buffer).length
      if (n > max) break
    }
    return n
  } catch {
    return null
  } finally {
    flux.destroy()
  }
}

/** Contrôle complet AVANT chargement : annuaire puis taille réelle de chaque entrée (à utiliser avant ExcelJS). */
export async function verifyXlsxArchive(buf: Uint8Array, limits: Limites = {}): Promise<XlsxArchiveCheck> {
  const a = lireAnnuaire(buf, limits)
  if (!a.ok) return a
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  for (const e of a.entrees) {
    if (e.offset + 30 > buf.length || view.getUint32(e.offset, true) !== LFH_SIG) return refus('NOT_ZIP')
    const debut = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true)
    if (debut + e.compressed > buf.length) return refus('NOT_ZIP')
    // Chiffré, ou méthode autre que « stocké » (0) et deflate (8) : jamais produit par un tableur.
    if ((e.flags & 1) || (e.method !== 0 && e.method !== 8)) return refus('NOT_ZIP')
    const reel = e.method === 0 ? e.compressed : await tailleReelle(buf.subarray(debut, debut + e.compressed), e.size)
    if (reel === null || reel < e.size) return refus('NOT_ZIP')
    if (reel > e.size) return refus('SIZE_MISMATCH')
  }
  return { ok: true, entries: a.entrees.length, uncompressed: a.uncompressed }
}
