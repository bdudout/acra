/**
 * rapport-masquage.ts — Masquage des données identifiantes et gabarits de rapport (lot L2, suite). PUR.
 * - `masquerContenu` : rapport destiné à l'externe (régulateur, prestataire) — les colonnes qui
 *   nomment des personnes ou des objets internes deviennent des pseudonymes cohérents (#1, #2…).
 * - Gabarits : titre, introduction et sections à masquer, surchargeables par organisation
 *   (`OrganizationConfig.rapportsConfig`). L'édition figée n'est jamais modifiée.
 */

import { RAPPORT_CODES, periodePreset, type Bloc, type Periode, type RapportCode, type RapportContenu } from './rapport-model'
import { frequenceEdition, sanitizeFrequences, type FrequenceRapport } from './rapport-catalogue'

/** Colonnes (suffixe de `rapports.cols.*`) contenant des noms de personnes ou d'objets internes. */
export const COLONNES_IDENTIFIANTES = ['incident', 'controle', 'responsable', 'mission', 'constat', 'univers', 'entite'] as const
/** Colonnes identifiantes des éditions arrêtées (lot G3b), par clé complète : risques, KRI, contrats et prestataires TIC. */
export const COLONNES_IDENTIFIANTES_ARRETES = [
  'rapports.colsArr.risque', 'rapports.colsArr.kri', 'registreTic.champ.reference', 'registreTic.champ.prestataire', 'registreTic.champ.identifiant',
] as const

export function masquerContenu(c: RapportContenu): RapportContenu {
  const ident = new Set<string>([...COLONNES_IDENTIFIANTES, ...COLONNES_IDENTIFIANTES_ARRETES])
  const pseudo = new Map<string, Map<string, string>>()
  const sections = c.sections.map(s => ({
    ...s,
    blocs: s.blocs.map((b): Bloc => {
      if (b.type !== 'tableau') return b
      const idx = b.colonnes.map((col, i) => (ident.has(col) || ident.has(col.replace('rapports.cols.', '')) ? i : -1)).filter(i => i >= 0)
      if (!idx.length) return b
      const lignes = b.lignes.map(l => l.map((cell, i) => {
        if (!idx.includes(i) || typeof cell !== 'string' || !cell) return cell
        const m = pseudo.get(b.colonnes[i]) ?? new Map<string, string>()
        pseudo.set(b.colonnes[i], m)
        if (!m.has(cell)) m.set(cell, `#${m.size + 1}`)
        return m.get(cell)!
      }))
      return { ...b, lignes }
    }),
  }))
  return { ...c, sections }
}

export interface GabaritRapport { titre?: string; introduction?: string; sectionsMasquees?: string[] }
export type GabaritsRapports = Record<string, GabaritRapport>

/** Assainit la configuration des gabarits (codes de rapport connus, textes bornés). */
export function sanitizeGabarits(input: unknown): GabaritsRapports {
  const out: GabaritsRapports = {}
  if (!input || typeof input !== 'object') return out
  for (const [code, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!(RAPPORT_CODES as readonly string[]).includes(code) || !raw || typeof raw !== 'object') continue
    const o = raw as Record<string, unknown>
    const g: GabaritRapport = {}
    if (typeof o.titre === 'string' && o.titre.trim()) g.titre = o.titre.trim().slice(0, 150)
    if (typeof o.introduction === 'string' && o.introduction.trim()) g.introduction = o.introduction.trim().slice(0, 2000)
    if (Array.isArray(o.sectionsMasquees)) {
      const s = [...new Set(o.sectionsMasquees.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x)))].slice(0, 30)
      if (s.length) g.sectionsMasquees = s
    }
    if (Object.keys(g).length) out[code] = g
  }
  return out
}

/** Applique le gabarit (retrait de sections) sans toucher l'édition figée ; titre et introduction sont rendus par l'UI. */
export function appliquerGabarit(c: RapportContenu, g: GabaritRapport | undefined): RapportContenu {
  if (!g?.sectionsMasquees?.length) return c
  return { ...c, sections: c.sections.filter(s => !g.sectionsMasquees!.includes(s.id)) }
}

// ─── Configuration des rapports de l'organisation ────────────────────────────

export const FREQUENCES_PLANIFICATION = ['MENSUEL', 'TRIMESTRIEL', 'ANNUEL'] as const
export interface Planification { code: RapportCode; frequence: (typeof FREQUENCES_PLANIFICATION)[number] }
// `frequences` : fréquence par défaut du catalogue (rapport-catalogue.ts) surchargée par l'ADMIN de l'organisation.
export interface RapportsConfig { gabarits: GabaritsRapports; planifies: Planification[]; frequences: Record<string, FrequenceRapport> }

export function sanitizeRapportsConfig(input: unknown): RapportsConfig {
  const o = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const frequences = sanitizeFrequences(o.frequences)
  const planifies: Planification[] = []
  if (Array.isArray(o.planifies)) {
    for (const p of o.planifies) {
      if (!p || typeof p !== 'object') continue
      const { code, frequence: brute } = p as Record<string, unknown>
      if (!(RAPPORT_CODES as readonly string[]).includes(code as string)) continue
      // Fréquence absente : fréquence effective du catalogue (défaut ou surcharge de l'ADMIN), si elle est planifiable.
      const frequence = brute === undefined ? frequenceEdition(code as RapportCode, frequences) : brute
      if (!(FREQUENCES_PLANIFICATION as readonly unknown[]).includes(frequence)) continue
      if (planifies.some(x => x.code === code)) continue
      planifies.push({ code: code as RapportCode, frequence: frequence as Planification['frequence'] })
    }
  }
  return { gabarits: sanitizeGabarits(o.gabarits), planifies, frequences }
}

/** Corps de PUT : si `frequences` est absent (ancien client), les fréquences déjà enregistrées sont conservées. */
export function fusionnerRapportsConfig(body: unknown, existant: unknown): RapportsConfig {
  const next = sanitizeRapportsConfig(body)
  const aFrequences = !!body && typeof body === 'object' && 'frequences' in (body as Record<string, unknown>)
  return aFrequences ? next : { ...next, frequences: sanitizeRapportsConfig(existant).frequences }
}

/**
 * Brouillons à générer aujourd'hui : les 1er–3 du mois (marge si le planificateur a du retard),
 * la période PRÉCÉDENTE (mois ; trimestre au premier mois d'un trimestre ; année en janvier), si aucune
 * édition n'existe déjà pour ce rapport et cette période. Les codes `rattrapables` sont proposés chaque jour tant que
 * leur période précédente reste sans édition.
 */
export function editionsAPlanifier(
  planifies: Planification[], existantes: { code: string; debut: string; fin: string }[], now: Date,
  opts: { rattrapables?: ReadonlySet<string> } = {},
): { code: RapportCode; periode: Periode }[] {
  const fenetre = now.getUTCDate() <= 3
  const premierMoisTrimestre = now.getUTCMonth() % 3 === 0
  const janvier = now.getUTCMonth() === 0
  const out: { code: RapportCode; periode: Periode }[] = []
  for (const p of planifies) {
    // Rattrapable (édition réglementaire, possiblement bloquée par la qualité) : tous les jours tant que la période
    // précédente n'a pas d'édition ; sinon seulement dans la fenêtre du 1er au 3 du mois de la nouvelle période.
    if (!opts.rattrapables?.has(p.code)) {
      if (!fenetre) continue
      if (p.frequence === 'TRIMESTRIEL' && !premierMoisTrimestre) continue
      if (p.frequence === 'ANNUEL' && !janvier) continue
    }
    const periode = periodePreset(p.frequence === 'MENSUEL' ? 'MOIS_PRECEDENT' : p.frequence === 'TRIMESTRIEL' ? 'TRIMESTRE_PRECEDENT' : 'ANNEE_PRECEDENTE', now)
    if (existantes.some(e => e.code === p.code && e.debut === periode.debut && e.fin === periode.fin)) continue
    out.push({ code: p.code, periode })
  }
  return out
}
