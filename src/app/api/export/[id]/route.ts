import { kickerMethode } from '@/lib/kicker-methode'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { analyseAccessWhere, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { droitLectureAnalyse } from '@/lib/analyse-lecture.server'
import { rateLimit, rateLimitHeaders, LIMIT_EXPORT } from '@/lib/rate-limit'
import { sanitizeForSpreadsheet } from '@/lib/spreadsheet-safe'
import { loadPdfRuntime } from '@/lib/pdf-runtime'
import { auditLog, getClientIp } from '@/lib/logger'
import { usesDirectRiskEntry } from '@/lib/methodes'
import { patternLabel, patternsOf } from '@/lib/patterns-archi'
import { loadDirectReport } from '@/lib/rapport-methode-directe.server'
import { buildDirectReportWorkbook } from '@/lib/rapport-methode-directe-xlsx'
import { buildAnalyseWorkbook, resolveExportLocale, type AnalyseXlsx } from '@/lib/analyse-xlsx'
import { getServerLocale } from '@/lib/i18n'
// Import side-effect uniquement : force Next à TRACER @react-pdf/renderer dans le
// build standalone (le rendu réel passe par le CJS esbuild chargé au runtime).
import '@react-pdf/renderer'

// GET /api/export/[id] — exporte une analyse complète (format via ?format, défaut JSON) si l'utilisateur peut la lire (droitLectureAnalyse) ; limité à 20 exports/h.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const { id } = await params
  const userId   = (session.user as any).id
  const userRole = (session.user as any).role ?? 'ANALYSTE'

  // Rate limiting : 20 exports / heure par utilisateur
  const rl = await rateLimit(`export:${userId}`, LIMIT_EXPORT.limit, LIMIT_EXPORT.windowMs)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Limite d\'export atteinte. Réessayez dans une heure.' },
      { status: 429, headers: rateLimitHeaders(rl.remaining, rl.resetAt) }
    )
  }
  const { searchParams } = new URL(req.url)
  const format = searchParams.get('format') || 'json'

  const analyse = await prisma.analyse.findFirst({
    where: await analyseAccessWhere(userId, userRole, id),
    include: {
      accesUtilisateurs: true,
      cadrage: true,
      sourcesRisque: true,
      partiesPrenantes: true,
      scenariosStrategiques: true,
      scenariosOperationnels: true,
      risques: true,
      mesures: true,
      revisions: { orderBy: { createdAt: 'desc' } },
    },
  })

  // Analyse en corbeille (soft delete) = introuvable : pas d'export.
  if (!analyse || analyse.deletedAt) return NextResponse.json({ error: 'Analyse introuvable' }, { status: 404 })

  // A01 : rôle EFFECTIF dans l'organisation de l'analyse — qui peut la lire peut l'exporter, et personne d'autre.
  if (!(await droitLectureAnalyse({ id: userId, role: userRole }, analyse)).lisible) {
    return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  }

  // Tout export d'analyse (données de risque sensibles) est tracé.
  await auditLog('EXPORT', {
    userId, userRole, organizationId: analyse.organizationId, targetId: analyse.id, targetType: 'analyse',
    ip: getClientIp(req), details: { format, methode: analyse.methode },
  })

  // P4 — méthodes à saisie directe (ISO/IEC 27005, ISO 31000, NIST SP 800-30) :
  // rapport propre à la méthode (registre 3 niveaux évalué, vulnérabilités,
  // mesures, plans) au lieu du rapport structuré en ateliers EBIOS RM.
  if (usesDirectRiskEntry(analyse.methode) && (format === 'pdf' || format === 'xlsx')) {
    const langParam = searchParams.get('lang')
    const locale = ['fr', 'en', 'de', 'es', 'it'].includes(langParam ?? '') ? (langParam as string) : 'fr'
    const stamp = new Date().toISOString().slice(0, 10)
    const safeName = analyse.nom.replace(/[^a-zA-Z0-9\-_]/g, '-').slice(0, 64)
    const base = `acra-${analyse.methode.toLowerCase().replace(/_/g, '-')}-${safeName}`
    try {
      const role = (analyse.organizationId ? await getEffectiveRoleForOrg(userId, userRole, analyse.organizationId) : null) ?? 'LECTEUR'
      const report = await loadDirectReport(analyse, { id: userId, role })
      if (format === 'xlsx') {
        const wb = await buildDirectReportWorkbook(report, locale)
        const buffer = await wb.xlsx.writeBuffer()
        return new NextResponse(buffer as ArrayBuffer, { headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${base}.xlsx"`, 'Cache-Control': 'no-store',
        } })
      }
      const { renderDirectReportPDF } = loadPdfRuntime('rapport-methode-directe-pdf-template')
      const buffer = await renderDirectReportPDF(report, locale, stamp)
      return new NextResponse(buffer as unknown as ArrayBuffer, { headers: {
        'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${base}.pdf"`, 'Cache-Control': 'no-store',
      } })
    } catch (err) {
      console.error('[export méthode directe] génération échouée', err)
      return NextResponse.json({ error: 'Échec de la génération du rapport' }, { status: 500 })
    }
  }

  if (format === 'json') {
    // Exclure les champs d'accès granulaires de l'export
    const { accesUtilisateurs: _, ...exportData } = analyse
    const fichier = String(analyse.nom).replace(/[^a-zA-Z0-9\-_]/g, '-').slice(0, 64)
    return NextResponse.json({ analyse: exportData }, { headers: { 'Content-Disposition': `attachment; filename="acra-${fichier}.json"`, 'Cache-Control': 'no-store' } })
  }

  if (format === 'pdf') {
    // Génération PDF côté serveur via @react-pdf/renderer
    try {
      // Charge le template PDF pré-compilé par esbuild au RUNTIME (require dynamique
      // hors du bundle Next) — SWC casse le rendu react-pdf (« React error #31 »).

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { renderAnalysePDF } = loadPdfRuntime('pdf-template')
      const { accesUtilisateurs: _ac, ...pdfData } = analyse
      // Échelles configurées par l'organisation (annexe dynamique du PDF)
      const config = await getEffectiveScaleConfig(analyse.organizationId).catch(() => null)
      // Locale du rapport (?lang=) — validée contre la liste connue, repli fr
      const langParam = searchParams.get('lang')
      const locale = ['fr', 'en', 'de', 'es', 'it'].includes(langParam ?? '') ? (langParam as string) : 'fr'
      const buffer = await renderAnalysePDF(pdfData, config, locale)
      const safeName = analyse.nom.replace(/[^a-zA-Z0-9\-_]/g, '-').slice(0, 64)
      return new NextResponse(buffer as unknown as ArrayBuffer, {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="ebios-rm-${safeName}.pdf"`,
          'Cache-Control': 'no-store',
        },
      })
    } catch (err) {
      console.error('[export pdf] génération échouée', err)
      return NextResponse.json({ error: 'Échec de la génération du PDF' }, { status: 500 })
    }
  }

  if (format === 'pptx') {
    // Présentation managériale (pptxgenjs = JS pur, pas de runtime esbuild).
    try {
      const { renderAnalysePptx } = await import('@/lib/analyse-pptx')
      const { getOrgConfig } = await import('@/lib/org-config.server')
      const { accesUtilisateurs: _ap, ...pptxData } = analyse
      const config = await getEffectiveScaleConfig(analyse.organizationId).catch(() => null)
      // Appétit au risque résolu dans l'arbre d'organisations (best-effort)
      const orgCfg = await getOrgConfig(analyse.organizationId).catch(() => null)
      // Nom de l'approbateur (si l'analyse a été approuvée)
      const approbateur = analyse.approbateurId
        ? await prisma.user.findUnique({ where: { id: analyse.approbateurId }, select: { name: true, email: true } }).catch(() => null)
        : null
      const langParam = searchParams.get('lang')
      const locale = ['fr', 'en', 'de', 'es', 'it'].includes(langParam ?? '') ? (langParam as string) : 'fr'
      const buffer = await renderAnalysePptx(pptxData as Record<string, unknown>, config && { ...config }, locale, {
        appetit: orgCfg?.appetitRisque,
        approbateurNom: approbateur?.name ?? approbateur?.email ?? undefined,
      })
      const safeName = analyse.nom.replace(/[^a-zA-Z0-9\-_]/g, '-').slice(0, 64)
      return new NextResponse(buffer as unknown as ArrayBuffer, {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'Content-Disposition': `attachment; filename="acra-${safeName}.pptx"`,
          'Cache-Control': 'no-store',
        },
      })
    } catch (err) {
      console.error('[export pptx] génération échouée', err)
      return NextResponse.json({ error: 'Échec de la génération du PowerPoint' }, { status: 500 })
    }
  }

  if (format === 'docx') {
    // Rapport Word documentaire (lib « docx » = JS pur).
    try {
      const { renderAnalyseDocx } = await import('@/lib/analyse-docx')
      const { accesUtilisateurs: _ad, ...docxData } = analyse
      const config = await getEffectiveScaleConfig(analyse.organizationId).catch(() => null)
      const langParam = searchParams.get('lang')
      const locale = ['fr', 'en', 'de', 'es', 'it'].includes(langParam ?? '') ? (langParam as string) : 'fr'
      const buffer = await renderAnalyseDocx(docxData as Record<string, unknown>, config && { ...config }, locale)
      const safeName = analyse.nom.replace(/[^a-zA-Z0-9\-_]/g, '-').slice(0, 64)
      return new NextResponse(buffer as unknown as ArrayBuffer, {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="acra-${safeName}.docx"`,
          'Cache-Control': 'no-store',
        },
      })
    } catch (err) {
      console.error('[export docx] génération échouée', err)
      return NextResponse.json({ error: 'Échec de la génération du document Word' }, { status: 500 })
    }
  }

  if (format === 'csv') {
    const lines: string[] = []
    // Neutralise l'injection de formules (=,+,-,@) AVANT l'échappement CSV des guillemets
    const esc = (s: any) => `"${sanitizeForSpreadsheet(s).replace(/"/g, '""')}"`

    lines.push(`=== ANALYSE ACRA — ${kickerMethode(analyse.methode, 'fr')} ===`)
    lines.push(`Nom,${esc(analyse.nom)}`)
    lines.push(`Organisation,${esc(analyse.organisation)}`)
    lines.push(`Secteur,${esc(analyse.secteur)}`)
    lines.push(`Patterns d'architecture,${esc(patternsOf(analyse).map(c => patternLabel(c, 'fr')).join(' ; '))}`)
    lines.push(`Date,${new Date(analyse.createdAt).toLocaleDateString('fr-FR')}`)
    lines.push('')

    lines.push('=== SOURCES DE RISQUE ===')
    lines.push('Nom,Catégorie,Pertinence,Retenu,Objectifs visés')
    for (const sr of analyse.sourcesRisque) {
      const ovs = (sr.objectifsVises as any[] || []).map((o: any) => o.nom).join(' | ')
      lines.push(`${esc(sr.nom)},${esc(sr.categorie)},${sr.pertinence},${sr.retenu ? 'Oui' : 'Non'},${esc(ovs)}`)
    }
    lines.push('')

    lines.push('=== SCÉNARIOS STRATÉGIQUES ===')
    lines.push('Nom,Vraisemblance,Gravité,Niveau de risque,Retenu')
    for (const ss of analyse.scenariosStrategiques) {
      lines.push(`${esc(ss.nom)},${ss.vraisemblance},${ss.gravite},${ss.niveauRisque},${ss.retenu ? 'Oui' : 'Non'}`)
    }
    lines.push('')

    lines.push('=== SCÉNARIOS OPÉRATIONNELS ===')
    lines.push('Nom,Vraisemblance,Gravité')
    for (const so of analyse.scenariosOperationnels) {
      lines.push(`${esc(so.nom)},${so.vraisemblance},${so.gravite}`)
    }
    lines.push('')

    lines.push('=== RISQUES ET TRAITEMENT ===')
    lines.push('Nom,Gravité,Vraisemblance,Niveau,Stratégie,Niveau résiduel')
    for (const r of analyse.risques) {
      lines.push(`${esc(r.nom)},${r.gravite},${r.vraisemblance},${r.niveauRisque},${esc(r.strategie)},${r.niveauResiduel ?? ''}`)
    }
    lines.push('')

    lines.push('=== MESURES DE SÉCURITÉ ===')
    lines.push('Nom,Type,Priorité,Statut,Responsable,Entité,Échéance')
    for (const m of analyse.mesures) {
      lines.push(`${esc(m.nom)},${esc(m.type)},${m.priorite},${esc(m.statut)},${esc(m.responsable)},${esc((m as any).entite)},${m.echeance ? new Date(m.echeance).toLocaleDateString('fr-FR') : ''}`)
    }
    lines.push('')

    // Écosystème — parties prenantes (cohérence avec PDF/XLSX)
    lines.push('=== PARTIES PRENANTES ===')
    lines.push('Nom,Type,Exposition,Fiabilité,Menace')
    for (const pp of analyse.partiesPrenantes) {
      const menace = pp.fiabilite ? (pp.exposition / pp.fiabilite).toFixed(2) : ''
      lines.push(`${esc(pp.nom)},${esc(pp.type)},${pp.exposition ?? ''},${pp.fiabilite ?? ''},${menace}`)
    }
    lines.push('')

    // Conformité au socle de sécurité
    const socle = (analyse.cadrage as { socleSecurite?: { ref?: string; nom?: string; statut?: string }[] } | null)?.socleSecurite ?? []
    lines.push('=== CONFORMITÉ AU SOCLE ===')
    lines.push('Référence,Statut')
    for (const e of socle) {
      lines.push(`${esc(e.ref ?? e.nom ?? '')},${esc(e.statut ?? '')}`)
    }
    lines.push('')

    // Historique des révisions
    lines.push('=== RÉVISIONS ===')
    lines.push('Version,Date,Cycle,Note')
    for (const rev of analyse.revisions) {
      lines.push(`${esc(rev.version)},${rev.createdAt ? new Date(rev.createdAt).toLocaleDateString('fr-FR') : ''},${esc((rev as any).cycle)},${esc(rev.note)}`)
    }

    const csv = lines.join('\n')
    // Sanitize filename — pas d'injection dans Content-Disposition
    const safeName = analyse.nom.replace(/[^a-zA-Z0-9\-_]/g, '-').slice(0, 64)
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="acra-${safeName}.csv"`,
      },
    })
  }

  if (format === 'xlsx') {
    // Classeur complet libellé dans la langue de l'utilisateur (?lang= prioritaire, sinon cookie de langue).
    const xlsxLocale = resolveExportLocale(searchParams.get('lang'), await getServerLocale())
    const echelle = await getEffectiveScaleConfig(analyse.organizationId).catch(() => null)
    const wb = buildAnalyseWorkbook(analyse as unknown as AnalyseXlsx, xlsxLocale, echelle?.nbNiveaux)

    const buf = await wb.xlsx.writeBuffer()
    const safeName = analyse.nom.replace(/[^a-zA-Z0-9\-_]/g, '-').slice(0, 64)
    return new NextResponse(buf as ArrayBuffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="acra-${safeName}.xlsx"`,
      },
    })
  }

  return NextResponse.json({ error: 'Format non supporté' }, { status: 400 })
}
