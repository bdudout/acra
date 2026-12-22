/**
 * Recette 2026-12-16 (D-1) — un projet 360 privé (EN_COURS, non partagé) d'un ANALYSTE n'est pas lisible par les
 * autres membres de l'organisation : la page /projets/[id] et l'export PPTX passent par `chargerVueProjet`, qui applique
 * la même règle que l'analyse (`canViewAnalyse` + STATUTS_ANALYSE_PUBLIES, rôle effectif dans l'organisation).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ctx = vi.hoisted(() => ({ roleOrg: 'LECTEUR' as string | null }))
const db = vi.hoisted(() => ({ analyse: { findFirst: vi.fn() } }))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})),
  countOrgMembers: vi.fn(async () => 2),
  getEffectiveRoleForOrg: vi.fn(async () => ctx.roleOrg),
}))
const cfg = vi.hoisted(() => ({ getOrgConfig: vi.fn() }))
// Module Projets 360 coupé : un utilisateur autorisé s'arrête APRÈS la garde de visibilité (getOrgConfig appelé).
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: cfg.getOrgConfig, optionsStructure: vi.fn(async () => ({})) }))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn() }))
vi.mock('@/lib/projet360-sources.server', () => ({ analysesCyberDuProjet: vi.fn(async () => []) }))

import { chargerVueProjet } from '@/lib/projet-vue.server'

const projet = (over: Record<string, unknown> = {}) => ({
  id: 'p1', methode: 'PROJET_360', deletedAt: null, organizationId: 'org1', userId: 'owner', statut: 'EN_COURS',
  accesUtilisateurs: [], risques: [], ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  ctx.roleOrg = 'LECTEUR'
  cfg.getOrgConfig.mockResolvedValue({ projets360Active: false })
  db.analyse.findFirst.mockResolvedValue(projet())
})

describe('chargerVueProjet — visibilité d’un projet privé', () => {
  it.each(['LECTEUR', 'METIER', 'RSSI', 'CONTROLEUR'])('%s, projet EN_COURS non partagé → null, rien d’autre chargé', async role => {
    ctx.roleOrg = role
    expect(await chargerVueProjet('p1', 'autre', 'ANALYSTE', 'fr')).toBeNull()
    expect(cfg.getOrgConfig).not.toHaveBeenCalled()
  })

  it('le rôle effectif dans l’organisation prime sur le rôle d’instance (ADMIN d’instance, LECTEUR dans l’org)', async () => {
    expect(await chargerVueProjet('p1', 'autre', 'ADMIN', 'fr')).toBeNull()
  })

  it('le propriétaire passe la garde', async () => {
    ctx.roleOrg = 'ANALYSTE'
    await chargerVueProjet('p1', 'owner', 'ANALYSTE', 'fr')
    expect(cfg.getOrgConfig).toHaveBeenCalled()
  })

  it('un destinataire d’un partage passe la garde', async () => {
    db.analyse.findFirst.mockResolvedValue(projet({ accesUtilisateurs: [{ userId: 'autre', permission: 'LECTURE' }] }))
    await chargerVueProjet('p1', 'autre', 'LECTEUR', 'fr')
    expect(cfg.getOrgConfig).toHaveBeenCalled()
  })

  it('un projet soumis est lisible par un rôle de lecture globale (RSSI), pas par un LECTEUR', async () => {
    db.analyse.findFirst.mockResolvedValue(projet({ statut: 'SOUMIS' }))
    ctx.roleOrg = 'RSSI'
    await chargerVueProjet('p1', 'autre', 'RSSI', 'fr')
    expect(cfg.getOrgConfig).toHaveBeenCalledTimes(1)
    ctx.roleOrg = 'LECTEUR'
    expect(await chargerVueProjet('p1', 'autre', 'LECTEUR', 'fr')).toBeNull()
    expect(cfg.getOrgConfig).toHaveBeenCalledTimes(1)
  })

  it('l’ADMIN de l’organisation passe la garde', async () => {
    ctx.roleOrg = 'ADMIN'
    await chargerVueProjet('p1', 'autre', 'ANALYSTE', 'fr')
    expect(cfg.getOrgConfig).toHaveBeenCalled()
  })
})
