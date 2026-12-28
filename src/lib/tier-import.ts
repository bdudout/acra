// ─── Import de tiers (CSV / XLSX) — moteur d'aperçu PUR ──────────────────────
// Crée des entités de tiers (personnes morales) et, si la colonne existe, leurs services. Chaque ligne reçoit un statut
// expliqué : prête / déjà présente (même LEI) / doublon possible (même nom, à confirmer) / rejetée. Un tiers existant n'est
// jamais modifié ni fusionné. Règles d'identité : lib/tier-identity.
import { cleanTierInput, comparableTierName, indexTierCandidates, type TierInputError, type TierLite } from './tier-identity'
import { MAX_SERVICE_NAME } from './tier-offers'

export const MAX_TIER_IMPORT_ROWS = 1000
export const MAX_SERVICES_PAR_LIGNE = 20

export interface TierImportRow { line: number; nom: string; lei?: string; pays?: string; alias?: string; services?: string }
export type TierLineStatus = 'READY' | 'EXISTING' | 'POSSIBLE_DUPLICATE' | 'REJECTED'
export type TierRejectReason = TierInputError | 'lei_en_double' | 'tiers_du_groupe' | 'service_trop_long' | 'trop_de_services'
export interface PlannedTierLine {
  line: number; status: TierLineStatus; reason?: TierRejectReason
  nom: string; lei: string | null; pays: string | null; aliases: string[]; services: string[]
  /** Tiers déjà connu de l'organisation, ou première ligne du fichier qui porte le même nom. */
  duplicateOf?: string; duplicateOfLine?: number
}
export interface TierImportPlan {
  lines: PlannedTierLine[]; toCreate: PlannedTierLine[]
  counts: { ready: number; existing: number; possibleDuplicate: number; rejected: number }
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const LEI = /^(lei|code lei|lei code|identifiant lei|legal entity identifier)$/
const PAYS = /^(pays|country|land|pais|paese|code pays|country code)$/
const ALIAS = /^(alias|aliases|aliasse|autres noms|autre nom|other names|weitere namen|otros nombres|altri nomi|nom commercial|trade name)$/
const SERVICES = /^(services?|services? fournis?|services provided|offres?|leistungen|dienste|servicios?|servizi|servizio|prestations?)$/
const NOM = /^(nom|name|tiers|nom du tiers|raison sociale|fournisseur|nom du fournisseur|prestataire|supplier|supplier name|vendor|third party|company|company name|lieferant|dienstleister|firma|nombre|proveedor|tercero|nome|fornitore|terzo|ragione sociale)$/

export type TierImportColumns = { nom?: string; lei?: string; pays?: string; alias?: string; services?: string }
/** Associe les en-têtes aux champs ; une colonne ne sert qu'un champ. */
export function mapTierColumns(headers: string[]): TierImportColumns {
  const trouver = (re: RegExp) => headers.find(h => re.test(norm(h)))
  const out: TierImportColumns = {}
  for (const [champ, re] of [['nom', NOM], ['lei', LEI], ['pays', PAYS], ['alias', ALIAS], ['services', SERVICES]] as const) {
    const h = trouver(re); if (h) out[champ] = h
  }
  return out
}

let pays: Map<string, string> | null = null
function tablePays(): Map<string, string> {
  if (pays) return pays
  pays = new Map()
  const noms = ['fr', 'en', 'de', 'es', 'it'].map(l => new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }))
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b)
    // Codes ISO non attribués ou réservés connus d'Intl : écartés ; anciens codes ramenés à l'actuel (DD → DE, UK → GB).
    if (['EU', 'EZ', 'UN', 'QO', 'XA', 'XB', 'ZZ'].includes(code)) continue
    const actuel = new Intl.Locale(`und-${code}`).region ?? code
    for (const n of noms) { const nom = n.of(code); if (nom) { pays.set(code.toLowerCase(), actuel); if (!pays.has(norm(nom))) pays.set(norm(nom), actuel) } }
  }
  return pays
}
/** Code pays ISO à partir d'un code ou d'un nom (fr, en, de, es, it) ; `null` si vide, `undefined` si inconnu. */
export function codePays(valeur: string | undefined): string | null | undefined {
  const v = norm(valeur ?? '')
  return v ? tablePays().get(v) : (valeur ?? '').trim() ? undefined : null
}

/** Valeurs multiples d'une cellule, séparées par « | », « ; » ou un retour à la ligne. */
const liste = (v: string | undefined): string[] => {
  const vus = new Set<string>()
  return (v ?? '').split(/[|;\n]/).map(x => x.trim()).filter(x => x && !vus.has(x.toLowerCase()) && !!vus.add(x.toLowerCase()))
}

/**
 * Aperçu ligne à ligne, sans écriture. `createAnyway` : lignes de doublon possible confirmées. `leisDuGroupe` : LEI de tiers du
 * groupe non partagés avec l'organisation (la ligne est refusée sans révéler le tiers).
 */
export function planTierImport(rows: TierImportRow[], existing: TierLite[], opts: { createAnyway?: number[]; leisDuGroupe?: string[] } = {}): TierImportPlan {
  const confirmees = new Set(opts.createAnyway ?? []), reserves = new Set(opts.leisDuGroupe ?? [])
  const chercher = indexTierCandidates(existing)
  const nomDe = new Map(existing.map(t => [t.id, t.nom]))
  const leisVus = new Set<string>()
  const vusParNom = new Map<string, { line: number; lei: string | null }[]>()

  const lines = rows.map((r): PlannedTierLine => {
    const services = liste(r.services), code = codePays(r.pays)
    const base = { line: r.line, nom: (r.nom ?? '').trim(), lei: null as string | null, pays: null as string | null, aliases: [] as string[], services }
    const rejet = (reason: TierRejectReason): PlannedTierLine => ({ ...base, status: 'REJECTED', reason })
    const propre = cleanTierInput({ nom: r.nom, lei: r.lei, pays: code ?? '', aliases: liste(r.alias) })
    if (!propre.ok) return rejet(propre.error)
    if (code === undefined) return rejet('pays_invalide')
    Object.assign(base, propre.value)
    if (services.some(s => s.length > MAX_SERVICE_NAME)) return rejet('service_trop_long')
    if (services.length > MAX_SERVICES_PAR_LIGNE) return rejet('trop_de_services')
    const { lei } = propre.value
    if (lei && leisVus.has(lei)) return rejet('lei_en_double')
    if (lei) leisVus.add(lei)

    const noms = [propre.value.nom, ...propre.value.aliases]
    const candidats = noms.flatMap(nom => chercher({ nom, lei }))
    const certain = candidats.find(c => c.strength === 'STRONG')
    if (certain) return { ...base, status: 'EXISTING', duplicateOf: nomDe.get(certain.tierId) }
    if (lei && reserves.has(lei)) return rejet('tiers_du_groupe')

    const cles = [...new Set(noms.map(comparableTierName).filter(Boolean))]
    // Deux LEI différents désignent deux personnes morales, même sous un nom identique.
    const premiere = cles.flatMap(c => vusParNom.get(c) ?? []).find(v => !(v.lei && lei && v.lei !== lei))
    for (const c of cles) vusParNom.set(c, [...(vusParNom.get(c) ?? []), { line: r.line, lei }])
    if (!confirmees.has(r.line)) {
      if (candidats.length) return { ...base, status: 'POSSIBLE_DUPLICATE', duplicateOf: nomDe.get(candidats[0].tierId) }
      if (premiere) return { ...base, status: 'POSSIBLE_DUPLICATE', duplicateOfLine: premiere.line }
    }
    return { ...base, status: 'READY' }
  })
  const n = (s: TierLineStatus) => lines.filter(l => l.status === s).length
  return { lines, toCreate: lines.filter(l => l.status === 'READY'), counts: { ready: n('READY'), existing: n('EXISTING'), possibleDuplicate: n('POSSIBLE_DUPLICATE'), rejected: n('REJECTED') } }
}
