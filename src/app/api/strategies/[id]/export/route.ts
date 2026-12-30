// ─── GET /api/strategies/[id]/export?format=pptx|pdf&lang=&tz= — export de la stratégie et de sa feuille de route (lot S4) ──
// Droits : lecture des stratégies (peutVoirStrategie), module actif, stratégie DE l'organisation active (404 sinon).
// Actions rattachées chargées avec la visibilité du demandeur (gatherActionItems, mêmes règles que /actions) ; seules
// celles-ci figurent dans l'export. 15 dernières évolutions. Export journalisé (EXPORT), limité comme les autres
// exports (LIMIT_EXPORT). Rendu : lib/strategie-pptx (pptxgenjs) ; lib/strategie-pdf compilé (pdf-runtime).
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { peutVoirStrategie } from '@/lib/permissions'
import { gatherActionItems } from '@/lib/action-items.server'
import { chargerCadre, contexteStrategie, echec, nomsUtilisateurs } from '@/lib/strategie.server'
import { donneesStrategieExport, fuseauValide, HISTORIQUE_EXPORT_MAX, labelsStrategieExport, nomFichierStrategie } from '@/lib/strategie-export'
import { renderStrategiePptx } from '@/lib/strategie-pptx'
import { getT, LOCALES, type Locale } from '@/lib/i18n'
import { LIMIT_EXPORT } from '@/lib/rate-limit'
import { loadPdfRuntime } from '@/lib/pdf-runtime'
import { applyVocabulaire, sanitizeVocabulaire } from '@/lib/vocabulaire'
import { auditLog, getClientIp } from '@/lib/logger'
// Import side-effect uniquement : force Next à TRACER @react-pdf/renderer dans le build standalone.
import '@react-pdf/renderer'

export const dynamic = 'force-dynamic'

const TYPES = {
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pdf: 'application/pdf',
} as const

export const GET = withAccess(
  { org: 'active', allow: peutVoirStrategie, rateLimit: { bucket: 'export', limit: LIMIT_EXPORT.limit, windowMs: LIMIT_EXPORT.windowMs } },
  async (req, { user, role, orgId, scope, params: { id } }) => {
    const sp = req.nextUrl.searchParams
    const format = sp.get('format')
    if (format !== 'pptx' && format !== 'pdf') return echec(400, 'format_invalide')
    const lang = sp.get('lang') ?? ''
    const locale: Locale = (LOCALES as string[]).includes(lang) ? (lang as Locale) : 'fr'

    const c = await contexteStrategie(orgId, id)
    if ('erreur' in c) return c.erreur
    const s = c.strategie
    const [axes, actions, evolutions, noms] = await Promise.all([
      chargerCadre(id),
      gatherActionItems(orgId, {
        incidentsActive: c.cfg.incidentsActive, controlePermanentActive: c.cfg.controlePermanentActive,
        auditInterneActive: c.cfg.auditInterneActive, registreRisquesActive: c.cfg.registreRisquesActive, conformiteActive: c.cfg.conformiteActive,
        plansPrivesSecondeLigneActive: c.cfg.plansPrivesSecondeLigneActive,
      }, { userId: user.id, role, scope }),
      prisma.strategieEvolution.findMany({
        where: { strategieId: id, organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: HISTORIQUE_EXPORT_MAX,
        select: { type: true, createdAt: true, justification: true },
      }),
      nomsUtilisateurs([s.valideePar]),
    ])

    const t = applyVocabulaire(getT(locale), sanitizeVocabulaire(c.cfg.vocabulaire), locale)
    const data = donneesStrategieExport({
      strategie: s, valideeParNom: s.valideePar ? noms[s.valideePar] ?? null : null,
      axes, actions, evolutions, t, locale, now: new Date(), fuseau: fuseauValide(sp.get('tz')),
    })
    const labels = labelsStrategieExport(t)
    let buffer: Buffer
    try {
      buffer = format === 'pptx'
        ? await renderStrategiePptx(data, labels)
        : await loadPdfRuntime('strategie-pdf').renderStrategiePDF(data, labels)
    } catch (err) {
      console.error(`[export stratégie ${format}] génération échouée`, err)
      return echec(500, 'export_echec')
    }
    await auditLog('EXPORT', {
      userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req), targetType: 'strategie', targetId: id,
      details: { scope: `strategie-${format}`, format, locale, version: s.version },
    })
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': TYPES[format],
        'Content-Disposition': `attachment; filename="${nomFichierStrategie(s.titre, s.version, format)}"`,
        'Cache-Control': 'no-store',
      },
    })
  },
)
