// ─── export_report : édition arrêtée d'un rapport du catalogue (lot G5) ──────
// Grammaire MCP §7.1 : `export_report` renvoie la DERNIÈRE édition arrêtée (RapportEdition validée ou diffusée) d'un
// rapport du catalogue (rapport-catalogue.ts), pour l'organisation de la clé et la période demandée, dans l'enveloppe
// commune (source.edition = id). LECTURE SEULE : aucune édition n'est jamais créée, régénérée ni validée par MCP.
// Mêmes gardes que l'écran des rapports : module Rapports GRC (+ module de l'entrée du catalogue), rôle lecteur des
// rapports (peutLireRapports). Code inconnu, entrée sans édition figée ou aucune édition → résultat vide (pas d'erreur).
// Une donnée renvoyée est journalisée `EXPORT` comme les exports existants.
import { prisma } from '@/lib/prisma'
import { auditLog } from '@/lib/logger'
import { CATALOGUE } from '@/lib/rapport-catalogue'
import { peutLireRapports } from '@/lib/rapport-acces'
import { accesModuleRapports, rapportsDisponibles, type ModulesRapport } from '@/lib/rapport-model'
import { toolText, type McpToolResult } from './protocol'
import { envelopper } from './enveloppe'
import { outil } from './tools-domaines.server'

export const FORMATS_EXPORT = ['json'] as const
export const LANGUES_EXPORT = ['fr', 'en', 'de', 'es', 'it'] as const
/** Borne du contenu figé renvoyé (JSON sérialisé, octets) ; au-delà : `export_trop_volumineux`. */
export const TAILLE_CONTENU_MAX = 1_000_000
const STATUTS_ARRETES = ['VALIDE', 'DIFFUSE']
const erreur = (texte: string): McpToolResult => ({ content: [{ type: 'text', text: texte }], isError: true })
const DATE = /^\d{4}-\d{2}-\d{2}$/
/** Date AAAA-MM-JJ réelle (aller-retour toISOString : rejette 2026-02-30, 2026-13-01…). */
const dateReelle = (v: string): Date | null => {
  if (!DATE.test(v)) return null
  const d = new Date(`${v}T00:00:00.000Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? d : null
}
const jour = (d: Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null)
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null)

/** 'derniere' (ou absent) → null ; { debut, fin } ISO valides et ordonnées → bornes ; sinon 'invalide'. */
export function lirePeriode(v: unknown): { debut: Date; fin: Date } | null | 'invalide' {
  if (v === undefined || v === null || v === 'derniere') return null
  if (typeof v !== 'object' || Array.isArray(v)) return 'invalide'
  const { debut, fin } = v as Record<string, unknown>
  const a = typeof debut === 'string' ? dateReelle(debut) : null
  const b = typeof fin === 'string' ? dateReelle(fin) : null
  if (!a || !b || a > b) return 'invalide'
  return { debut: a, fin: b }
}

export const exportReportTool = outil({
  name: 'export_report',
  description:
    "Dernière édition ARRÊTÉE (validée ou diffusée) d'un rapport du catalogue de l'organisation : `code` (code du catalogue, " +
    "ex. REGISTRE-TIC, COMITE-PACK, APPETENCE-EXPORT, R-INC-1), `periode` ('derniere' par défaut, ou { debut, fin } en " +
    "AAAA-MM-JJ : édition dont la période est comprise dans ces bornes), `format` ('json' seulement), `langue` facultative " +
    "(fr, en, de, es, it). Contenu figé (1 Mo au plus, sinon export_trop_volumineux), jamais " +
    "recalculé ; aucune édition n'est créée par cet outil. Code inconnu ou sans édition : résultat vide. Réponse : enveloppe " +
    "commune { data, page, taille, total, asOf, qualite, source } avec source.edition = identifiant de l'édition. Module " +
    "Rapports GRC (ou, pour un arrêté réglementaire comme REGISTRE-TIC, le seul module réglementaire) et rôle lecteur des " +
    "rapports requis. Lecture seule, bornée à l'organisation de la clé.",
  inputSchema: {
    type: 'object',
    properties: {
      code: { type: 'string', description: 'Code du rapport dans le catalogue (ou code d’édition R-*).' },
      periode: {
        description: "'derniere' (défaut) ou { debut, fin } (AAAA-MM-JJ).",
        oneOf: [
          { type: 'string', enum: ['derniere'] },
          { type: 'object', properties: { debut: { type: 'string' }, fin: { type: 'string' } }, required: ['debut', 'fin'], additionalProperties: false },
        ],
      },
      format: { type: 'string', enum: [...FORMATS_EXPORT], description: 'Format de sortie (json seulement pour l’instant).' },
      langue: { type: 'string', enum: [...LANGUES_EXPORT], description: 'Langue de l’édition (facultatif ; sinon la plus récente, toutes langues).' },
    },
    required: ['code'],
    additionalProperties: false,
  },
  // D14d : pas de garde sur le seul module Rapports GRC — un arrêté réglementaire est servi avec son module réglementaire.
  garde: { lecture: peutLireRapports },
  async lire(args, ctx, { cfg, acteur }) {
    if (!accesModuleRapports(cfg as unknown as ModulesRapport)) return erreur('module_inactif : rapportsGrcActive (à activer par l’administrateur de l’organisation)')
    const format = args.format === undefined ? 'json' : args.format
    if (!(FORMATS_EXPORT as readonly unknown[]).includes(format)) return erreur(`format_non_supporte : formats disponibles ${FORMATS_EXPORT.join(', ')}`)
    const langue = args.langue === undefined ? null : args.langue
    if (langue !== null && !(LANGUES_EXPORT as readonly unknown[]).includes(langue)) return erreur(`langue_invalide : ${LANGUES_EXPORT.join(', ')}`)
    const periode = lirePeriode(args.periode)
    if (periode === 'invalide') return erreur("periode_invalide : 'derniere' ou { debut, fin } en AAAA-MM-JJ, debut ≤ fin")
    const asOf = new Date()
    const vide = () => toolText(envelopper({ data: [], page: 1, taille: 1, total: 0, asOf, organisation: ctx.organizationId, edition: null }))

    const code = typeof args.code === 'string' ? args.code.trim() : ''
    const entree = CATALOGUE.find(x => x.code === code) ?? CATALOGUE.find(x => x.editionCode === code)
    if (!entree?.editionCode) return vide()
    // Même règle que l'écran des rapports : l'édition doit être disponible avec les modules sources actifs (R-RAD :
    // appétence, R-COM : registre, R-TIC : réglementaire…), en plus du module de l'export rattaché.
    const modules = cfg as unknown as ModulesRapport & Record<string, unknown>
    if (!rapportsDisponibles(modules).some(r => r.code === entree.editionCode) || (entree.module && !modules[entree.module])) {
      return erreur(`module_inactif : ${entree.editionCode} (module source à activer par l’administrateur de l’organisation)`)
    }

    const ed = await prisma.rapportEdition.findFirst({
      where: {
        organizationId: ctx.organizationId, code: entree.editionCode, statut: { in: STATUTS_ARRETES }, ...(langue ? { langue: langue as string } : {}),
        ...(periode ? { periodeDebut: { gte: periode.debut }, periodeFin: { lte: periode.fin } } : {}),
      },
      orderBy: [{ periodeFin: 'desc' }, { createdAt: 'desc' }],
      select: { id: true, code: true, statut: true, langue: true, periodeDebut: true, periodeFin: true, valideLe: true, diffuseLe: true, createdAt: true, contenu: true },
    })
    if (!ed) return vide()
    if (Buffer.byteLength(JSON.stringify(ed.contenu ?? null), 'utf8') > TAILLE_CONTENU_MAX) {
      return erreur(`export_trop_volumineux : contenu de l’édition au-delà de ${TAILLE_CONTENU_MAX} octets (export par l’écran des rapports)`)
    }

    await auditLog('EXPORT', {
      userId: acteur.userId, userRole: acteur.role, organizationId: ctx.organizationId, targetType: 'rapport-edition', targetId: ed.id,
      details: { canal: 'mcp', keyId: ctx.keyId, code: entree.code, editionCode: ed.code, format },
    })
    const data = [{
      id: ed.id, code: ed.code, catalogue: entree.code, statut: ed.statut, langue: ed.langue,
      periodeDebut: jour(ed.periodeDebut), periodeFin: jour(ed.periodeFin), valideLe: iso(ed.valideLe), diffuseLe: iso(ed.diffuseLe), creeLe: iso(ed.createdAt),
      contenu: ed.contenu,
    }]
    return toolText(envelopper({ data, page: 1, taille: 1, total: 1, asOf, organisation: ctx.organizationId, edition: ed.id }))
  },
})
