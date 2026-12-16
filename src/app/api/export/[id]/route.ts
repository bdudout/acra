import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { analyseAccessWhere } from '@/lib/org-context.server'
import { canViewAnalyse } from '@/lib/permissions'
import { rateLimit, rateLimitHeaders, LIMIT_EXPORT } from '@/lib/rate-limit'
import { sanitizeForSpreadsheet } from '@/lib/spreadsheet-safe'
import ExcelJS from 'exceljs'
import { loadPdfRuntime } from '@/lib/pdf-runtime'
import { auditLog, getClientIp } from '@/lib/logger'
import { usesDirectRiskEntry } from '@/lib/methodes'
import { patternLabel, patternsOf } from '@/lib/patterns-archi'
import { loadDirectReport } from '@/lib/rapport-methode-directe.server'
import { buildDirectReportWorkbook } from '@/lib/rapport-methode-directe-xlsx'
import { addAtelier1Sheets, type CadrageAtelier1 } from '@/lib/analyse-xlsx-atelier1'
// Import side-effect uniquement : force Next à TRACER @react-pdf/renderer dans le
// build standalone (le rendu réel passe par le CJS esbuild chargé au runtime).
import '@react-pdf/renderer'

// GET /api/export/[id] — exporte une analyse complète (format via ?format, défaut JSON) si l'utilisateur y a accès (canViewAnalyse) ; limité à 20 exports/h.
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

  // A01: utiliser canViewAnalyse — inclut propriétaire ET accès partagés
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

  if (!canViewAnalyse(
    { id: userId, role: userRole },
    { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs, statut: analyse.statut }
  )) {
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
      const report = await loadDirectReport(analyse)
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
    return NextResponse.json({ analyse: exportData })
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
      const config = await prisma.configuration.findUnique({ where: { id: 'global' } }).catch(() => null)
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
      const config = await prisma.configuration.findUnique({ where: { id: 'global' } }).catch(() => null)
      // Appétit au risque résolu dans l'arbre d'organisations (best-effort)
      const orgCfg = await getOrgConfig(analyse.organizationId).catch(() => null)
      // Nom de l'approbateur (si l'analyse a été approuvée)
      const approbateur = analyse.approbateurId
        ? await prisma.user.findUnique({ where: { id: analyse.approbateurId }, select: { name: true, email: true } }).catch(() => null)
        : null
      const langParam = searchParams.get('lang')
      const locale = ['fr', 'en', 'de', 'es', 'it'].includes(langParam ?? '') ? (langParam as string) : 'fr'
      const buffer = await renderAnalysePptx(pptxData as Record<string, unknown>, config, locale, {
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
      const config = await prisma.configuration.findUnique({ where: { id: 'global' } }).catch(() => null)
      const langParam = searchParams.get('lang')
      const locale = ['fr', 'en', 'de', 'es', 'it'].includes(langParam ?? '') ? (langParam as string) : 'fr'
      const buffer = await renderAnalyseDocx(docxData as Record<string, unknown>, config, locale)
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

    lines.push('=== ANALYSE ACRA — EBIOS RM ===')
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
    // Alias court pour neutraliser l'injection de formules sur les champs texte libres
    const S = sanitizeForSpreadsheet
    const wb = new ExcelJS.Workbook()
    wb.creator  = 'ACRA — Augmented Cyber (& Business) Risk Analysis'
    wb.created  = new Date()
    wb.modified = new Date()

    // Style partagé pour les lignes d'en-tête
    const headerFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } }
    const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
    function styleHeaderRow(ws: ExcelJS.Worksheet) {
      ws.getRow(1).eachCell((cell: ExcelJS.Cell) => {
        cell.fill = headerFill
        cell.font = headerFont
        cell.alignment = { vertical: 'middle', wrapText: false }
      })
      ws.getRow(1).height = 20
    }

    // ── Feuille 1 : Résumé ─────────────────────────────────────────────
    const wsResume = wb.addWorksheet('Résumé')
    wsResume.columns = [
      { key: 'champ', width: 32 },
      { key: 'valeur', width: 52 },
    ]
    const cadrage = analyse.cadrage as { perimetre?: string } | null
    wsResume.addRows([
      ['ACRA — Analyse de risques EBIOS RM', ''],
      ['', ''],
      ['Nom de l\'analyse', S(analyse.nom)],
      ['Organisation', S(analyse.organisation ?? '')],
      ['Secteur', S(analyse.secteur ?? '')],
      ['Patterns d\'architecture', S(patternsOf(analyse).map(c => patternLabel(c, 'fr')).join(' ; '))],
      ['Périmètre', S(cadrage?.perimetre ?? '')],
      ['Statut', analyse.statut],
      ['Date de création', new Date(analyse.createdAt).toLocaleDateString('fr-FR')],
      ['Dernière mise à jour', new Date(analyse.updatedAt).toLocaleDateString('fr-FR')],
      ['', ''],
      ['Statistiques', ''],
      ['Sources de risque retenues', analyse.sourcesRisque.filter((s: { retenu: boolean }) => s.retenu).length],
      ['Scénarios stratégiques retenus', analyse.scenariosStrategiques.filter((s: { retenu: boolean }) => s.retenu).length],
      ['Scénarios opérationnels', analyse.scenariosOperationnels.length],
      ['Risques identifiés', analyse.risques.length],
      ['Mesures de sécurité', analyse.mesures.length],
    ])
    // Titre en gras sur la première ligne
    wsResume.getCell('A1').font = { bold: true, size: 13 }

    // ── Atelier 1 : valeurs métier, biens supports, événements redoutés (KO-C,
    // parité avec le PDF) — libellés dans la langue de l'export (?lang=, repli fr).
    const xlsxLangParam = searchParams.get('lang')
    const xlsxLocale = ['fr', 'en', 'de', 'es', 'it'].includes(xlsxLangParam ?? '') ? (xlsxLangParam as string) : 'fr'
    addAtelier1Sheets(wb, analyse.cadrage as CadrageAtelier1 | null, xlsxLocale)

    // ── Feuille 2 : Sources de risque ──────────────────────────────────
    const wsSR = wb.addWorksheet('Sources de risque')
    wsSR.columns = [
      { header: 'Nom',           key: 'nom',    width: 42 },
      { header: 'Catégorie',     key: 'cat',    width: 22 },
      { header: 'Pertinence',    key: 'pert',   width: 13 },
      { header: 'Retenu',        key: 'ret',    width: 11 },
      { header: 'Objectifs visés', key: 'ovs',  width: 62 },
    ]
    analyse.sourcesRisque.forEach((sr: {
      nom: string; categorie: string | null; pertinence: number; retenu: boolean; objectifsVises: unknown
    }) => wsSR.addRow({
      nom:  S(sr.nom),
      cat:  S(sr.categorie ?? ''),
      pert: sr.pertinence,
      ret:  sr.retenu ? 'Oui' : 'Non',
      ovs:  S((sr.objectifsVises as { nom: string }[] || []).map(o => o.nom).join(', ')),
    }))
    styleHeaderRow(wsSR)

    // ── Feuille 3 : Scénarios stratégiques ────────────────────────────
    const wsSS = wb.addWorksheet('Scénarios stratégiques')
    wsSS.columns = [
      { header: 'Nom',            key: 'nom',   width: 42 },
      { header: 'Vraisemblance',  key: 'vrai',  width: 15 },
      { header: 'Gravité',        key: 'grav',  width: 11 },
      { header: 'Niveau risque',  key: 'niv',   width: 14 },
      { header: 'Retenu',         key: 'ret',   width: 11 },
      { header: 'Description',    key: 'desc',  width: 62 },
    ]
    analyse.scenariosStrategiques.forEach((ss: {
      nom: string; vraisemblance: number; gravite: number; niveauRisque: number;
      retenu: boolean; description: string | null
    }) => wsSS.addRow({
      nom: S(ss.nom), vrai: ss.vraisemblance, grav: ss.gravite,
      niv: ss.niveauRisque, ret: ss.retenu ? 'Oui' : 'Non', desc: S(ss.description ?? ''),
    }))
    styleHeaderRow(wsSS)

    // ── Feuille 4 : Scénarios opérationnels ──────────────────────────
    const wsSO = wb.addWorksheet('Scénarios opérationnels')
    wsSO.columns = [
      { header: 'Nom',           key: 'nom',  width: 42 },
      { header: 'Vraisemblance', key: 'vrai', width: 15 },
      { header: 'Gravité',       key: 'grav', width: 11 },
      { header: 'Description',   key: 'desc', width: 62 },
    ]
    analyse.scenariosOperationnels.forEach((so: {
      nom: string; vraisemblance: number; gravite: number; description: string | null
    }) => wsSO.addRow({
      nom: S(so.nom), vrai: so.vraisemblance, grav: so.gravite, desc: S(so.description ?? ''),
    }))
    styleHeaderRow(wsSO)

    // ── Feuille 5 : Risques ───────────────────────────────────────────
    const wsR = wb.addWorksheet('Risques')
    wsR.columns = [
      { header: 'Nom',            key: 'nom',    width: 42 },
      { header: 'Gravité',        key: 'grav',   width: 11 },
      { header: 'Vraisemblance',  key: 'vrai',   width: 15 },
      { header: 'Niveau risque',  key: 'niv',    width: 14 },
      { header: 'Stratégie',      key: 'strat',  width: 15 },
      { header: 'Niveau résiduel',key: 'resid',  width: 16 },
      { header: 'Description',    key: 'desc',   width: 62 },
    ]
    analyse.risques.forEach((r: {
      nom: string; gravite: number; vraisemblance: number; niveauRisque: number;
      strategie: string | null; niveauResiduel: number | null; description: string | null
    }) => wsR.addRow({
      nom: S(r.nom), grav: r.gravite, vrai: r.vraisemblance, niv: r.niveauRisque,
      strat: S(r.strategie ?? ''), resid: r.niveauResiduel ?? '', desc: S(r.description ?? ''),
    }))
    styleHeaderRow(wsR)

    // ── Feuille 6 : Mesures de sécurité ──────────────────────────────
    const wsM = wb.addWorksheet('Mesures de sécurité')
    wsM.columns = [
      { header: 'Nom',         key: 'nom',   width: 42 },
      { header: 'Type',        key: 'type',  width: 18 },
      { header: 'Priorité',    key: 'prio',  width: 11 },
      { header: 'Statut',      key: 'stat',  width: 14 },
      { header: 'Responsable', key: 'resp',  width: 22 },
      { header: 'Entité',      key: 'ent',   width: 18 },
      { header: 'Échéance',    key: 'ech',   width: 14 },
      { header: 'Description', key: 'desc',  width: 62 },
    ]
    analyse.mesures.forEach((m: {
      nom: string; type: string | null; priorite: number; statut: string;
      responsable: string | null; entite?: string | null; echeance: Date | null; description: string | null
    }) => wsM.addRow({
      nom: S(m.nom), type: S(m.type ?? ''), prio: `P${m.priorite}`, stat: S(m.statut),
      resp: S(m.responsable ?? ''),
      ent: S(m.entite ?? ''),
      ech: m.echeance ? new Date(m.echeance).toLocaleDateString('fr-FR') : '',
      desc: S(m.description ?? ''),
    }))
    styleHeaderRow(wsM)

    // ── Feuille 7 : Parties prenantes ─────────────────────────────────
    if (analyse.partiesPrenantes.length > 0) {
      const wsPP = wb.addWorksheet('Parties prenantes')
      wsPP.columns = [
        { header: 'Nom',          key: 'nom',  width: 42 },
        { header: 'Type',         key: 'type', width: 18 },
        { header: 'Dépendance',   key: 'dep',  width: 12 },
        { header: 'Pénétration',  key: 'pen',  width: 12 },
        { header: 'Maturité',     key: 'mat',  width: 12 },
        { header: 'Confiance',    key: 'conf', width: 12 },
        { header: 'Exposition',   key: 'exp',  width: 12 },
        { header: 'Fiabilité',    key: 'fid',  width: 12 },
        { header: 'Menace',       key: 'men',  width: 10 },
      ]
      analyse.partiesPrenantes.forEach((pp: {
        nom: string; type: string; exposition: number; fiabilite: number
        dependance: number; penetration: number; maturite: number; confiance: number
      }) => wsPP.addRow({
        nom: S(pp.nom), type: S(pp.type),
        dep: pp.dependance, pen: pp.penetration, mat: pp.maturite, conf: pp.confiance,
        exp: pp.exposition, fid: pp.fiabilite,
        men: Number((pp.exposition / pp.fiabilite).toFixed(2)),
      }))
      styleHeaderRow(wsPP)
    }

    // ── Feuille 8 : Conformité au socle (cohérence avec PDF/CSV) ───────
    const socleXlsx = (analyse.cadrage as { socleSecurite?: { ref?: string; nom?: string; statut?: string }[] } | null)?.socleSecurite ?? []
    if (socleXlsx.length > 0) {
      const wsSocle = wb.addWorksheet('Conformité socle')
      wsSocle.columns = [
        { header: 'Référence', key: 'ref', width: 24 },
        { header: 'Statut', key: 'statut', width: 18 },
      ]
      socleXlsx.forEach(e => wsSocle.addRow({ ref: S(e.ref ?? e.nom ?? ''), statut: S(e.statut ?? '') }))
      styleHeaderRow(wsSocle)
    }

    // ── Feuille 9 : Révisions ─────────────────────────────────────────
    if (analyse.revisions.length > 0) {
      const wsRev = wb.addWorksheet('Révisions')
      wsRev.columns = [
        { header: 'Version', key: 'version', width: 12 },
        { header: 'Date',    key: 'date',    width: 14 },
        { header: 'Cycle',   key: 'cycle',   width: 16 },
        { header: 'Note',    key: 'note',    width: 62 },
      ]
      analyse.revisions.forEach((rev: { version: string; createdAt: Date; cycle?: string; note: string | null }) => wsRev.addRow({
        version: S(rev.version),
        date: rev.createdAt ? new Date(rev.createdAt).toLocaleDateString('fr-FR') : '',
        cycle: S(rev.cycle ?? ''),
        note: S(rev.note ?? ''),
      }))
      styleHeaderRow(wsRev)
    }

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
