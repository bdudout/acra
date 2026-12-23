/**
 * Recette 2026-12-16 (KO-0) : un export ACRA (JSON ou CSV) doit toujours se réimporter.
 * Aller-retour réel : GET /api/export/:id (JSON puis CSV) → POST /api/import, sur une analyse complète
 * (cadrage, sources, parties prenantes, scénarios stratégiques et opérationnels avec actions élémentaires,
 * risques, mesures). Les données créées sont confrontées au schéma Prisma (`*ScalarFieldEnum`) comme le
 * ferait `prisma.analyse.create` : aucun champ inconnu (cause du 422 « Unknown argument cheminsAttaque »).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Prisma } from '@prisma/client'

const m = vi.hoisted(() => ({ findFirst: vi.fn(), count: vi.fn(), create: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { analyse: { findFirst: m.findFirst, count: m.count, create: m.create }, configuration: { findUnique: vi.fn(async () => null) } } }))
vi.mock('@/lib/org-context.server', () => ({ analyseAccessWhere: vi.fn(async () => ({})), getEffectiveRoleForOrg: vi.fn(async () => 'ANALYSTE') }))
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}),
  LIMIT_EXPORT: { limit: 20, windowMs: 1 }, LIMIT_IMPORT: { limit: 10, windowMs: 1 },
}))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: vi.fn(() => '') }))
vi.mock('@/lib/analyse-create-guard.server', () => ({ checkAnalyseCreation: vi.fn(async () => ({ ok: true, organizationId: 'org1' })) }))
vi.mock('@react-pdf/renderer', () => ({}))
vi.mock('@/lib/pdf-runtime', () => ({ loadPdfRuntime: vi.fn() }))

import { GET as exporter } from '@/app/api/export/[id]/route'
import { POST as importer } from '@/app/api/import/route'

const t0 = new Date('2026-12-01T10:00:00.000Z')
const meta = (id: string) => ({ id, analyseId: 'old', createdAt: t0, updatedAt: t0 })

// Analyse « complète » telle que Prisma la renvoie (tous les champs scalaires renseignés).
const ANALYSE = {
  id: 'old', userId: 'u1', organizationId: 'org0', nom: 'RCA-01', organisation: 'Org', secteur: 'SANTE', statut: 'APPROUVE',
  atelierCourant: 5, methode: 'EBIOS_RM', createdAt: t0, updatedAt: t0, deletedAt: null, patternsArchi: [], sousSecteurs: [],
  accesUtilisateurs: [], revisions: [],
  cadrage: {
    ...meta('c-old'), perimetre: 'SI de santé', objectifsEtude: 'Objectifs', missions: 'Soigner', tailleAnalyse: 'PME',
    valeursMetier: [{ id: 'vm1', nom: 'Dossier patient' }], biensSupports: [{ id: 'bs1', nom: 'DPI' }],
    evenementsRedoutes: [{ id: 'er1', description: 'Fuite', gravite: 4 }], referentiels: [{ nom: 'ISO27001' }],
    socleSecurite: [{ ref: 'A.5.1', statut: 'CONFORME' }], customControles: [],
  },
  sourcesRisque: [{
    ...meta('sr-old'), nom: 'Cybercriminel', categorie: 'CYBERCRIMINEL', description: 'd', motivation: 'Forte', ressources: 'Élevées',
    activite: 'Intense', motivationScore: 4, ressourcesScore: 3, activiteScore: 3, pertinence: 4,
    objectifsVises: [{ id: 'ov1', nom: 'Rançon' }], retenu: true, justification: 'j',
  }],
  partiesPrenantes: [{
    ...meta('pp-old'), tierId: 'tier-org0', nom: 'Infogérant', nomCourt: 'INFO', type: 'PRESTATAIRE', description: 'd', rang: 1,
    cle: 'k1', parentCle: null, dependance: 4, penetration: 3, maturite: 2, confiance: 2, exposition: 12, fiabilite: 4, critique: true,
  }],
  scenariosStrategiques: [{
    ...meta('ss-old'), nom: 'Rançongiciel via infogérant', sourceRisqueId: 'sr-old', objectifVise: 'Rançon', description: 'd',
    evenementRedouteRef: 'er1', evenementsRedoutesIds: ['er1'], cheminAttaque: [{ etape: 1, partiePrenante: 'Infogérant' }],
    mesuresEcosysteme: [{ id: 'me1', mesure: 'Clause' }], vraisemblance: 3, gravite: 4, niveauRisque: 12, retenu: true,
  }],
  scenariosOperationnels: [{
    ...meta('so-old'), nom: 'Hameçonnage puis chiffrement', scenarioStrategiqueId: 'ss-old', description: 'd',
    actionsElementaires: [{ id: 'ae1', nom: 'Hameçonnage', type: 'CONNAITRE' }, { id: 'ae2', nom: 'Chiffrement', type: 'EXPLOITER' }],
    vraisemblance: 3, gravite: 4,
  }],
  risques: [{
    ...meta('r-old'), nom: 'R1 Rançongiciel', scenarioOpId: 'so-old', description: 'd', taxonomieCode: 'CYBER', gravite: 4, vraisemblance: 3,
    niveauRisque: 12, strategie: 'REDUIRE', evenementRedouteRef: 'er1', vulnerabilitesResiduelles: [], vulnerabilites: [{ description: 'v' }],
    facteursAggravants: [], graviteActuelle: 4, vraisemblanceActuelle: 3, niveauActuel: 12, graviteResiduelle: 3, vraisemblanceResiduelle: 2,
    niveauResiduel: 6, justificationResiduelle: 'mesures', statutQualite: 'VALIDE_4_YEUX', qualiteValideurIds: ['x', 'y'], qualiteValideLe: t0,
    contestee: false, reporteRegulateur: true, proprietaire: 'DSI', qualificationRuleId: 'rule1', domaine: 'CYBER', sourceRisqueId: 'autre',
    sourceAnalyseId: 'autre-analyse', suppressionDemandeePar: null, suppressionDemandeeLe: null, suppressionRappelLe: null,
  }],
  mesures: [{
    ...meta('m-old'), risqueId: 'r-old', nom: 'Sauvegardes hors ligne', description: 'd', type: 'TECHNIQUE', priorite: 1, statut: 'EN_COURS',
    responsable: 'DSI', entite: 'DSI', entiteId: 'entite-org0', echeance: t0, cout: '10 k€', efficacite: 3, categorieEbios: 'RESILIENCE',
  }],
}

const MODELES: Record<string, Record<string, string>> = {
  cadrage: Prisma.CadrageScalarFieldEnum,
  sourcesRisque: Prisma.SourceRisqueScalarFieldEnum,
  partiesPrenantes: Prisma.PartiePrenanteScalarFieldEnum,
  scenariosStrategiques: Prisma.ScenarioStrategiqueScalarFieldEnum,
  scenariosOperationnels: Prisma.ScenarioOperationnelScalarFieldEnum,
  risques: Prisma.RisqueScalarFieldEnum,
  mesures: Prisma.MesureScalarFieldEnum,
}
// Champs que Prisma pose lui-même dans un create imbriqué, ou qui ne doivent jamais venir d'un fichier.
const INTERDITS = ['analyseId', 'createdAt', 'updatedAt']

/** Échoue comme `prisma.analyse.create` sur un argument inconnu (Unknown argument …). */
function verifierCommePrisma(data: Record<string, unknown>) {
  const erreurs: string[] = []
  for (const [rel, modele] of Object.entries(MODELES)) {
    const bloc = data[rel] as { create?: unknown } | undefined
    if (!bloc?.create) continue
    const lignes = Array.isArray(bloc.create) ? bloc.create : [bloc.create]
    for (const ligne of lignes as Record<string, unknown>[]) {
      for (const [k, v] of Object.entries(ligne)) {
        if (v === undefined) continue
        if (!(k in modele) || INTERDITS.includes(k)) erreurs.push(`${rel}.${k}`)
      }
    }
  }
  return erreurs
}

const post = (body: unknown) => new NextRequest('http://x/api/import', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const exporterEn = async (format: string) => {
  const res = await exporter(new NextRequest(`http://x/api/export/old?format=${format}`), { params: Promise.resolve({ id: 'old' }) })
  expect(res.status).toBe(200)
  return res.text()
}

beforeEach(() => {
  vi.clearAllMocks()
  m.findFirst.mockResolvedValue(ANALYSE)
  m.count.mockResolvedValue(0)
  m.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
    const erreurs = verifierCommePrisma(data)
    if (erreurs.length) throw new Error(`Unknown argument ${erreurs.join(', ')}`)
    return { id: 'new', nom: data.nom }
  })
})

type Ligne = Record<string, unknown>
const lignes = (data: Ligne, rel: string) => ((data[rel] as { create: Ligne[] }).create)

describe('Aller-retour export JSON → import (KO-0)', () => {
  it('201 : l\'analyse complète est recréée sans champ inconnu', async () => {
    const res = await importer(post({ format: 'json', data: await exporterEn('json') }))
    expect(res.status).toBe(201)
    const data = m.create.mock.calls[0][0].data as Ligne
    expect(verifierCommePrisma(data)).toEqual([])
    expect(data).toMatchObject({ nom: 'RCA-01 (importé)', statut: 'EN_COURS', organizationId: 'org1', userId: 'u1' })
  })
  it('les actions élémentaires du scénario opérationnel et le cadrage sont conservés', async () => {
    await importer(post({ format: 'json', data: await exporterEn('json') }))
    const data = m.create.mock.calls[0][0].data as Ligne
    const [so] = lignes(data, 'scenariosOperationnels')
    expect(so.actionsElementaires).toEqual(ANALYSE.scenariosOperationnels[0].actionsElementaires)
    expect((data.cadrage as { create: Ligne }).create).toMatchObject({ objectifsEtude: 'Objectifs', missions: 'Soigner', tailleAnalyse: 'PME' })
    const [ss] = lignes(data, 'scenariosStrategiques')
    expect(ss.cheminAttaque).toEqual(ANALYSE.scenariosStrategiques[0].cheminAttaque)
    const [r] = lignes(data, 'risques')
    expect(r).toMatchObject({ graviteResiduelle: 3, vraisemblanceResiduelle: 2, niveauResiduel: 6, proprietaire: 'DSI', strategie: 'REDUIRE' })
  })
  it('les liens internes sont recâblés vers les nouvelles lignes ; aucun identifiant de l\'analyse source ne subsiste', async () => {
    await importer(post({ format: 'json', data: await exporterEn('json') }))
    const data = m.create.mock.calls[0][0].data as Ligne
    const [sr] = lignes(data, 'sourcesRisque'); const [ss] = lignes(data, 'scenariosStrategiques')
    const [so] = lignes(data, 'scenariosOperationnels'); const [r] = lignes(data, 'risques'); const [me] = lignes(data, 'mesures')
    expect(ss.sourceRisqueId).toBe(sr.id)
    expect(so.scenarioStrategiqueId).toBe(ss.id)
    expect(r.scenarioOpId).toBe(so.id)
    expect(me.risqueId).toBe(r.id)
    expect(JSON.stringify(data)).not.toMatch(/"(sr|ss|so|r|m|pp|c)-old"/)
  })
  it('aucun attribut de gouvernance ou d\'une autre organisation n\'est repris (CWE-915)', async () => {
    await importer(post({ format: 'json', data: await exporterEn('json') }))
    const data = m.create.mock.calls[0][0].data as Ligne
    const [r] = lignes(data, 'risques'); const [me] = lignes(data, 'mesures'); const [pp] = lignes(data, 'partiesPrenantes')
    for (const k of ['statutQualite', 'qualiteValideurIds', 'qualiteValideLe', 'reporteRegulateur', 'qualificationRuleId', 'sourceRisqueId', 'sourceAnalyseId', 'suppressionDemandeePar']) {
      expect(r[k]).toBeUndefined()
    }
    expect(me.entiteId).toBeUndefined()
    expect(pp.tierId).toBeUndefined()
  })
})

describe('Aller-retour export CSV → import (KO-0)', () => {
  it('201 : nom repris, collections recréées sans champ inconnu ni type invalide', async () => {
    const res = await importer(post({ format: 'csv', data: await exporterEn('csv') }))
    expect(res.status).toBe(201)
    const data = m.create.mock.calls[0][0].data as Ligne
    expect(verifierCommePrisma(data)).toEqual([])
    expect(data.nom).toBe('RCA-01 (importé)')
    expect(lignes(data, 'scenariosOperationnels')).toHaveLength(1)
    const [sr] = lignes(data, 'sourcesRisque')
    expect(typeof sr.motivation === 'number').toBe(false) // String? dans le schéma
    const [me] = lignes(data, 'mesures')
    expect(me).toMatchObject({ type: 'TECHNIQUE', statut: 'EN_COURS', entite: 'DSI' })
    const [pp] = lignes(data, 'partiesPrenantes')
    expect(pp).toMatchObject({ nom: 'Infogérant', type: 'PRESTATAIRE' })
  })
})
