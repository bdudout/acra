import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { checkAnalyseCreation } from '@/lib/analyse-create-guard.server'
import { withAccess } from '@/lib/with-access.server'
import { diagnoseJsonText } from '@/lib/import-json-diagnostic'
import { ImportError, importErrorStatus, type ImportErrorCode } from '@/lib/import-errors'
import { randomUUID } from 'node:crypto'
import { clampInt, cleanCadrage, prepareImportCollections, type ImportCollections } from '@/lib/import-sanitize'

// Allowlists + clamps + caps par modèle : voir src/lib/import-sanitize.ts (#117).
// Recette 2026-12-16 (KO-0) : JSON et CSV passent par les mêmes cleaners, alignés sur le schéma Prisma ;
// identifiants neufs et liens internes recâblés (`prepareImportCollections`).

/** Blocs `create` imbriqués : une collection vide n'est pas envoyée. */
function nestedCreates(c: ImportCollections) {
  const bloc = <T,>(rows: T[]) => (rows.length ? { create: rows } : undefined)
  return {
    sourcesRisque:          bloc(c.sourcesRisque),
    partiesPrenantes:       bloc(c.partiesPrenantes),
    scenariosStrategiques:  bloc(c.scenariosStrategiques),
    scenariosOperationnels: bloc(c.scenariosOperationnels),
    risques:                bloc(c.risques),
    mesures:                bloc(c.mesures),
  }
}

// ─── JSON import ──────────────────────────────────────────────────────────────

async function importJSON(raw: string, userId: string, organizationId: string) {
  const diag = diagnoseJsonText(raw)
  if (!diag.ok) throw new ImportError(diag.code, { line: diag.line, column: diag.column, snippet: diag.snippet, hint: diag.hint })
  const payload = diag.value as any
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ImportError('json_not_object')

  // Support both `{ analyse: {...} }` (export format) and a bare analyse object
  const src = payload.analyse ?? payload
  if (!src || typeof src !== 'object' || !src.nom) throw new ImportError('json_missing_name')

  // Deduplicate name
  const baseName = `${src.nom} (importé)`
  const existing = await prisma.analyse.count({ where: { userId, nom: { startsWith: baseName } } })
  const nom = existing > 0 ? `${baseName} ${existing + 1}` : baseName

  const analyse = await prisma.analyse.create({
    data: {
      userId,
      organizationId,
      nom,
      organisation:   src.organisation != null ? String(src.organisation).slice(0, 255) : '',
      secteur:        src.secteur      != null ? String(src.secteur).slice(0, 100)      : '',
      // Sécurité (#117) : ne JAMAIS faire confiance au `statut` du fichier importé.
      // Une analyse importée repart toujours EN_COURS — sinon un importeur pourrait
      // forger SOUMIS (injection dans la file d'approbation sans soumission auditée)
      // ou TERMINE/ARCHIVE (analyse « validée » sans revue) → contournement du
      // workflow RBAC (A01). Le chemin CSV force déjà EN_COURS (cohérence).
      statut:         'EN_COURS',
      atelierCourant: clampInt(src.atelierCourant, 1, 5, 1),
      cadrage: src.cadrage && typeof src.cadrage === 'object' ? {
        create: cleanCadrage(src.cadrage),
      } : undefined,
      // capArr borne chaque collection à IMPORT_MAX_ITEMS (anti-DoS #117) ; liens recâblés vers les nouvelles lignes.
      ...nestedCreates(prepareImportCollections(src, randomUUID)),
    },
  })

  return { id: analyse.id, nom: analyse.nom }
}

// ─── CSV import ───────────────────────────────────────────────────────────────
// Format: sections délimitées par "=== TITRE ===" comme dans l'export

async function importCSV(raw: string, userId: string, organizationId: string) {
  const lines = raw.split(/\r?\n/)
  let section = ''
  let nom = 'Analyse importée (CSV)'
  let organisation = ''
  let secteur = ''
  const sourcesRisque: any[] = []
  const partiesPrenantes: any[] = []
  const scenariosStrategiques: any[] = []
  const scenariosOperationnels: any[] = []
  const risques: any[] = []
  const mesures: any[] = []

  let sectionsVues = 0
  const unquote = (s: string) => s.replace(/^"|"$/g, '').replace(/""/g, '"').trim()

  function splitCSVLine(line: string): string[] {
    const result: string[] = []
    let current = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i++) {
      const c = line[i]
      if (c === '"') {
        if (inQuotes && line[i + 1] === '"') { current += '"'; i++ }
        else inQuotes = !inQuotes
      } else if (c === ',' && !inQuotes) {
        result.push(current); current = ''
      } else {
        current += c
      }
    }
    result.push(current)
    return result.map(unquote)
  }

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue

    // Section headers
    const sectionMatch = line.match(/^=== (.+) ===$/)
    if (sectionMatch) {
      section = sectionMatch[1]
      sectionsVues++
      continue
    }

    const cols = splitCSVLine(line)

    // En-tête de l'export (« === ANALYSE ACRA — … === ») ou fichier sans titre : lignes « clé,valeur ».
    if (!section || section.startsWith('ANALYSE ACRA')) {
      const [key, val] = cols
      if (key === 'Nom') nom = val || nom
      else if (key === 'Organisation') organisation = val || ''
      else if (key === 'Secteur') secteur = val || ''
      continue
    }

    // Skip column headers
    if (line.startsWith('Nom,') || line.startsWith('=')) continue

    if (section === 'SOURCES DE RISQUE' && cols[0]) {
      sourcesRisque.push({
        nom: cols[0], categorie: cols[1] || 'CYBERCRIMINEL',
        pertinence: parseInt(cols[2]) || 3,
        retenu: cols[3] === 'Oui',
        objectifsVises: (cols[4] || '').split(' | ').map(n => n.trim()).filter(Boolean).map(n => ({ nom: n })),
      })
    } else if (section === 'SCÉNARIOS STRATÉGIQUES' && cols[0]) {
      scenariosStrategiques.push({
        nom: cols[0], vraisemblance: parseInt(cols[1]) || 2,
        gravite: parseInt(cols[2]) || 2,
        niveauRisque: parseInt(cols[3]) || 4,
        retenu: cols[4] === 'Oui',
      })
    } else if (section === 'SCÉNARIOS OPÉRATIONNELS' && cols[0]) {
      scenariosOperationnels.push({
        nom: cols[0], vraisemblance: parseInt(cols[1]) || 2,
        gravite: parseInt(cols[2]) || 2,
      })
    } else if (section === 'RISQUES ET TRAITEMENT' && cols[0]) {
      risques.push({
        nom: cols[0], gravite: parseInt(cols[1]) || 2,
        vraisemblance: parseInt(cols[2]) || 2,
        niveauRisque: parseInt(cols[3]) || 4,
        strategie: cols[4] || 'REDUIRE',
        niveauResiduel: cols[5] ? parseInt(cols[5]) : null,
      })
    } else if (section === 'MESURES DE SÉCURITÉ' && cols[0]) {
      mesures.push({
        nom: cols[0], type: cols[1] || 'ORGANISATIONNELLE',
        priorite: parseInt(cols[2]) || 2,
        statut: cols[3] || 'A_FAIRE',
        responsable: cols[4] || undefined,
        entite: cols[5] || undefined,
      })
    } else if (section === 'PARTIES PRENANTES' && cols[0]) {
      // Exposition / fiabilité seules sont exportées : les sous-critères gardent leurs valeurs par défaut.
      partiesPrenantes.push({ nom: cols[0], type: cols[1] || undefined })
    }
  }

  // Un CSV sans aucune section « === TITRE === » n'est pas un export ACRA : on ne crée pas une analyse vide.
  if (sectionsVues === 0) throw new ImportError('csv_not_acra')

  // Deduplicate name
  const baseName = `${nom} (importé)`
  const existing = await prisma.analyse.count({ where: { userId, nom: { startsWith: baseName } } })
  const finalNom = existing > 0 ? `${baseName} ${existing + 1}` : baseName

  const analyse = await prisma.analyse.create({
    data: {
      userId, organizationId, nom: finalNom, organisation, secteur,
      statut: 'EN_COURS', atelierCourant: 1,
      // Mêmes cleaners que l'import JSON (champs du schéma, enums, caps #117).
      ...nestedCreates(prepareImportCollections({ sourcesRisque, partiesPrenantes, scenariosStrategiques, scenariosOperationnels, risques, mesures }, randomUUID)),
    },
  })

  return { id: analyse.id, nom: analyse.nom }
}

// ─── Route handler ────────────────────────────────────────────────────────────

// POST /api/import — importe une analyse complète (JSON) pour l'utilisateur connecté ; payload assaini via import-sanitize, limité à 10 imports/h.
// Débit `import` (code dédié `import_rate_limited`) vérifié après le contrôle de création : gardé ici.
export const POST = withAccess({ org: 'none' }, async (req, { user }) => {
  const userId = user.id

  // Audit 2026-10-01 (T11) : même contrôle que la création d'analyse — rôle effectif,
  // organisation active (l'analyse importée lui est rattachée), plafond démo.
  const check = await checkAnalyseCreation(userId, user.role)
  if (!check.ok) {
    const code: ImportErrorCode = check.reason === 'DEMO_CAP' ? 'import_demo_cap' : 'import_forbidden'
    return NextResponse.json({ error: code }, { status: 403 })
  }

  // Rate limiting : 10 imports / heure par utilisateur
  const { rateLimit: rl_fn, rateLimitHeaders: rlHeaders, LIMIT_IMPORT } = await import('@/lib/rate-limit')
  const rl = await rl_fn(`import:${userId}`, LIMIT_IMPORT.limit, LIMIT_IMPORT.windowMs)
  if (!rl.allowed) {
    return NextResponse.json({ error: 'import_rate_limited' satisfies ImportErrorCode }, { status: 429, headers: rlHeaders(rl.remaining, rl.resetAt) })
  }

  let body: { data: string; format: 'json' | 'csv' }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'import_request_invalid' satisfies ImportErrorCode }, { status: 400 })
  }

  if (typeof body.data !== 'string' || !body.format) return NextResponse.json({ error: 'import_request_invalid' satisfies ImportErrorCode }, { status: 400 })
  if (!body.data.trim()) return NextResponse.json({ error: 'import_file_empty' satisfies ImportErrorCode }, { status: 400 })
  if (!['json', 'csv'].includes(body.format)) return NextResponse.json({ error: 'import_format_unsupported' satisfies ImportErrorCode }, { status: 400 })
  // Limiter la taille du payload importé (2 MB max)
  if (body.data.length > 2 * 1024 * 1024) return NextResponse.json({ error: 'import_file_too_large' satisfies ImportErrorCode }, { status: 413 })

  try {
    const result = body.format === 'json'
      ? await importJSON(body.data, userId, check.organizationId)
      : await importCSV(body.data, userId, check.organizationId)

    return NextResponse.json(result, { status: 201 })
  } catch (err: any) {
    // Codes stables + détails structurés (traduits par l'interface) ; jamais le message brut d'une erreur interne.
    if (err instanceof ImportError) return NextResponse.json({ error: err.code, details: err.details }, { status: importErrorStatus(err.code) })
    return NextResponse.json({ error: 'import_failed' satisfies ImportErrorCode }, { status: 422 })
  }
})
