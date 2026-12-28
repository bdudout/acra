import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { peutGererRegistreTic } from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { rateLimit, rateLimitHeaders, LIMIT_EXCEL_PARSE } from '@/lib/rate-limit'
import { checkTabularUpload } from '@/lib/import-file-format'
import { importErrorStatus } from '@/lib/import-errors'
import { loadTabularWorkbook } from '@/lib/tabular-workbook'
import { detectHistoricHeaderLayout } from '@/lib/historic-import'
import { readDataRows, readSheetSample } from '@/lib/excel-grid'
import { rootOrganizationIdOf, normalizeLei, TIER_WRITE_LOCK } from '@/lib/tier-identity'
import { mapTierColumns, planTierImport, MAX_TIER_IMPORT_ROWS, type TierImportColumns, type TierImportRow } from '@/lib/tier-import'

export const dynamic = 'force-dynamic'

const schema = z.object({
  filename: z.string().max(255), data: z.string().min(1).max(14_000_000), dryRun: z.boolean().optional(),
  /** Lignes du fichier dont l'utilisateur confirme la création malgré un doublon possible. */
  createAnyway: z.array(z.number().int().positive()).max(MAX_TIER_IMPORT_ROWS).optional(),
})
const asAliases = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/**
 * Import de tiers (CSV / XLSX) dans l'organisation active : `dryRun` = aperçu sans écriture ; sinon création des lignes prêtes
 * et de leurs services. Mêmes droits et mêmes règles de doublon que la création à l'unité (POST /api/tier-registry).
 */
export const POST = withAccess({ org: 'active', allow: peutGererRegistreTic }, async (req, { user, role, orgId }) => {
  // Limite de débit AVANT la lecture du corps (jusqu'à 14 Mo).
  const rl = await rateLimit(`excel-parse:${user.id}`, LIMIT_EXCEL_PARSE.limit, LIMIT_EXCEL_PARSE.windowMs)
  if (!rl.allowed) return NextResponse.json({ error: 'excel_rate_limited' }, { status: 429, headers: rateLimitHeaders(rl.remaining, rl.resetAt) })
  let body: z.infer<typeof schema>
  try { body = schema.parse(await req.json()) } catch { return NextResponse.json({ error: 'excel_file_invalid' }, { status: 400 }) }
  const buffer = Buffer.from(body.data, 'base64')
  const formatError = checkTabularUpload(body.filename, buffer.subarray(0, 16))
  if (formatError) return NextResponse.json({ error: formatError }, { status: importErrorStatus(formatError) })

  let rows: TierImportRow[]; let columns: TierImportColumns; let sheetName: string
  try {
    const loaded = await loadTabularWorkbook(buffer, body.filename)
    if (!loaded.ok) return NextResponse.json({ error: loaded.error, details: loaded.details }, { status: loaded.status })
    const sheet = loaded.workbook.worksheets.find(ws => ws.rowCount > 0)
    if (!sheet) return NextResponse.json({ error: 'excel_no_importable_sheet' }, { status: 400 })
    sheetName = sheet.name
    const layout = detectHistoricHeaderLayout(readSheetSample(sheet, 20, 100))
    const headers = layout.columns.map(c => c.key)
    columns = mapTierColumns(headers)
    if (!columns.nom) return NextResponse.json({ error: 'name_column_missing', headers }, { status: 400 })
    const data = readDataRows(sheet, layout, { max: MAX_TIER_IMPORT_ROWS })
    if (data.truncated) return NextResponse.json({ error: 'excel_too_many_rows', details: sheet.name }, { status: 413 })
    const cell = (row: Record<string, string>, h?: string) => (h ? (row[h] ?? '').trim() : '')
    rows = data.rows.flatMap((row, i) => {
      const v = { nom: cell(row, columns.nom), lei: cell(row, columns.lei), pays: cell(row, columns.pays), alias: cell(row, columns.alias), services: cell(row, columns.services) }
      return Object.values(v).some(Boolean) ? [{ line: data.rowNumbers[i], ...v }] : []
    })
  } catch { return NextResponse.json({ error: 'excel_workbook_unreadable' }, { status: 422 }) }

  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
  const rootId = rootOrganizationIdOf(org?.path, orgId)
  const planifier = async (db: Pick<typeof prisma, 'tier' | 'tierOrganization'>) => {
    const connus = (await db.tierOrganization.findMany({ where: { organizationId: orgId }, select: { tier: { select: { id: true, nom: true, lei: true, aliases: true } } } }))
      .map(g => ({ ...g.tier, aliases: asAliases(g.tier.aliases) }))
    const leis = [...new Set(rows.map(r => normalizeLei(r.lei)).filter((l): l is string => !!l))]
    const ailleurs = leis.length ? await db.tier.findMany({ where: { rootOrganizationId: rootId, lei: { in: leis }, organizations: { none: { organizationId: orgId } } }, select: { lei: true } }) : []
    return planTierImport(rows, connus, { createAnyway: body.createAnyway, leisDuGroupe: ailleurs.flatMap(t => t.lei ?? []) })
  }
  if (body.dryRun) {
    const plan = await planifier(prisma)
    // Un LEI refusé révèle qu'une autre organisation du groupe le connaît : l'aperçu laisse alors une trace (nombre seulement).
    const reserves = plan.lines.filter(l => l.reason === 'tiers_du_groupe').length
    if (reserves) await auditLog('ORGANIZATION_CONFIG_UPDATED', { userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req), details: { scope: 'tier-registry', action: 'import_preview', reserved: reserves } })
    return NextResponse.json({ sheet: sheetName, columns, lines: plan.lines, counts: plan.counts })
  }

  try {
    // Verrou par groupe : deux imports simultanés ne créent pas deux fois le même tiers ; plan recalculé sur l'état courant.
    const { plan, services } = await prisma.$transaction(async tx => {
      await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${rootId}), hashtext(${TIER_WRITE_LOCK}))::text`)
      const plan = await planifier(tx as unknown as typeof prisma)
      const crees = plan.toCreate.map(l => ({ id: randomUUID(), l }))
      const services = crees.flatMap(({ id, l }) => l.services.map(nom => ({ tierId: id, nom, typeService: 'AUTRE' })))
      if (crees.length) {
        await tx.tier.createMany({ data: crees.map(({ id, l }) => ({ id, rootOrganizationId: rootId, nom: l.nom, lei: l.lei, pays: l.pays, aliases: l.aliases })) })
        await tx.tierOrganization.createMany({ data: crees.map(({ id }) => ({ tierId: id, organizationId: orgId })) })
        if (services.length) await tx.tierService.createMany({ data: services })
      }
      return { plan, services: services.length }
    }, { timeout: 20_000 })
    const created = plan.toCreate.length
    await auditLog('ORGANIZATION_CONFIG_UPDATED', { userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req), details: { scope: 'tier-registry', action: 'import', file: body.filename.slice(0, 120), created, services, ...plan.counts } })
    return NextResponse.json({ sheet: sheetName, columns, lines: plan.lines, counts: plan.counts, created, services }, { status: created ? 201 : 200 })
  } catch (error) {
    console.error('[tier import]', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'import_failed' }, { status: 500 })
  }
})
