/**
 * Purge des organisations de démonstration, sur base réelle (contraintes de clés étrangères
 * comprises). Les tests unitaires mockent Prisma : ils ne voient pas qu'un tiers, un usage de
 * service ou un bénéficiaire de contrat TIC (FK « Restrict » vers Organization) bloque la
 * suppression de l'organisation.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/prisma'
import { resolveScaleConfig } from '@/lib/risk-scale'
import { makeOrg, makeUser } from './helpers'

const mails = vi.hoisted(() => ({ envois: [] as { to: string; text?: string }[] }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn(async (m: { to: string; text?: string }) => { mails.envois.push(m); return { ok: true } }) }))

import { activeDemoOrgCount, createDemoOrgForUser, purgeComptesNonVerifies, purgeExpiredDemoOrgs, warnExpiringDemoOrgs, touchOrgActivity, __resetInstanceModeCache } from '@/lib/demo-server'

const JOUR = 24 * 3600 * 1000
const ilYa = (j: number) => new Date(Date.now() - j * JOUR)

let envDemoAvant: string | undefined
let configAvant: { instanceMode: string | null } | null = null

beforeAll(async () => {
  envDemoAvant = process.env.ACRA_DEMO_MODE
  process.env.ACRA_DEMO_MODE = 'true'
  configAvant = await prisma.configuration.findUnique({ where: { id: 'global' }, select: { instanceMode: true } })
  const s = resolveScaleConfig(null)
  // Instance de démo prouvée : marqueur figé DEMO (+ env ci-dessus).
  await prisma.configuration.upsert({
    where: { id: 'global' },
    update: { instanceMode: 'DEMO' },
    create: {
      id: 'global', nbNiveaux: s.nbNiveaux, matriceMode: s.matriceMode, instanceMode: 'DEMO',
      echelleGravite: s.echelleGravite as unknown as object,
      echelleVraisemblance: s.echelleVraisemblance as unknown as object,
      seuilsMatrice: s.seuilsMatrice as unknown as object,
    },
  })
  __resetInstanceModeCache()
})

afterAll(async () => {
  // Rend la base de test dans son état (les autres fichiers ne sont pas des démos).
  if (configAvant) await prisma.configuration.update({ where: { id: 'global' }, data: { instanceMode: configAvant.instanceMode } })
  else await prisma.configuration.delete({ where: { id: 'global' } }).catch(() => {})
  if (envDemoAvant === undefined) delete process.env.ACRA_DEMO_MODE
  else process.env.ACRA_DEMO_MODE = envDemoAvant
  __resetInstanceModeCache()
  await prisma.$disconnect()
})

/** Organisation démo peuplée du plus grand nombre de types de données possible. */
async function peupler(orgId: string, auteurId: string) {
  await prisma.analyse.create({ data: { userId: auteurId, nom: 'Analyse démo', organizationId: orgId } })
  const processus = await prisma.processus.create({ data: { organizationId: orgId, nom: 'Paiements' } })
  const tier = await prisma.tier.create({ data: { rootOrganizationId: orgId, nom: 'Hébergeur' } })
  await prisma.tierOrganization.create({ data: { tierId: tier.id, organizationId: orgId } })
  const service = await prisma.tierService.create({ data: { tierId: tier.id, nom: 'Cloud', typeService: 'AUTRE' } })
  const contrat = await prisma.arrangementTic.create({ data: { organizationId: orgId, reference: 'C-1', prestataireNom: 'Hébergeur', criticite: 'CRITIQUE', tierId: tier.id } })
  const offre = await prisma.tierContractService.create({ data: { arrangementId: contrat.id, tierServiceId: service.id } })
  await prisma.tierContractBeneficiary.create({ data: { arrangementId: contrat.id, organizationId: orgId } })
  await prisma.tierServiceUsage.create({ data: { organizationId: orgId, tierServiceId: service.id, processusId: processus.id, contractServiceId: offre.id, useCase: 'Hébergement' } })
  await prisma.incident.create({ data: { organizationId: orgId, intitule: 'Panne', declarantId: auteurId } })
  await prisma.riskItem.create({ data: { organizationId: orgId, intitule: 'Indisponibilité', graviteResiduelle: 3, vraisemblanceResiduelle: 3 } })
  await prisma.derogation.create({ data: { organizationId: orgId, portee: 'ORG', intitule: 'Dérogation MFA', motif: 'Démo', mesuresCompensatoires: 'Surveillance', demandeurId: auteurId } })
  await prisma.controle.create({ data: { organizationId: orgId, intitule: 'Revue des accès' } })
  await prisma.document.create({ data: { organizationId: orgId, titre: 'PSSI', fichierNom: 'pssi.pdf', mime: 'application/pdf', taille: 1, checksum: 'x', storageKey: `k-${orgId}` } as never })
  await prisma.auditLog.create({ data: { action: 'EXPORT', organizationId: orgId, details: 'trace démo' } })
}

async function compter(orgIds: string[]) {
  const o = { in: orgIds }
  return {
    organisations: await prisma.organization.count({ where: { id: o } }),
    analyses: await prisma.analyse.count({ where: { organizationId: o } }),
    tiers: await prisma.tier.count({ where: { rootOrganizationId: o } }),
    usages: await prisma.tierServiceUsage.count({ where: { organizationId: o } }),
    beneficiaires: await prisma.tierContractBeneficiary.count({ where: { organizationId: o } }),
    contrats: await prisma.arrangementTic.count({ where: { organizationId: o } }),
    incidents: await prisma.incident.count({ where: { organizationId: o } }),
    risques: await prisma.riskItem.count({ where: { organizationId: o } }),
    derogations: await prisma.derogation.count({ where: { organizationId: o } }),
    controles: await prisma.controle.count({ where: { organizationId: o } }),
    documents: await prisma.document.count({ where: { organizationId: o } }),
    processus: await prisma.processus.count({ where: { organizationId: o } }),
    membres: await prisma.orgMembership.count({ where: { organizationId: o } }),
  }
}

describe('purgeExpiredDemoOrgs — base réelle', () => {
  it('supprime une organisation expirée avec tiers, usages, bénéficiaires et sous-organisation ; épargne le reste', async () => {
    // Organisation démo expirée (créée il y a 100 j, inactive depuis 40 j) + une sous-organisation.
    const expiree = await makeOrg('Expirée')
    await prisma.organization.update({ where: { id: expiree.id }, data: { createdAt: ilYa(100), lastActivityAt: ilYa(40) } })
    const enfantId = `${expiree.id}-f`
    await prisma.organization.create({ data: { id: enfantId, nom: 'Filiale', slug: enfantId, parentId: expiree.id, path: `/${expiree.id}/${enfantId}/`, createdAt: ilYa(100), lastActivityAt: ilYa(40) } })
    // Organisation expirée sans tiers, traitée APRÈS la première : ne doit pas être bloquée par elle.
    const expireeSimple = await makeOrg('Expirée simple')
    await prisma.organization.update({ where: { id: expireeSimple.id }, data: { createdAt: ilYa(100), lastActivityAt: ilYa(40) } })
    // Organisation active, qui doit rester intacte.
    const active = await makeOrg('Active')

    const proprietaire = await makeUser('ADMIN', [expiree])          // orphelin après purge
    const membreFiliale = await makeUser('ANALYSTE', [{ id: enfantId }]) // orphelin après purge
    const partage = await makeUser('ANALYSTE', [expiree, active])    // garde son autre organisation
    const simple = await makeUser('ADMIN', [expireeSimple])
    const actif = await makeUser('ADMIN', [active])
    await peupler(expiree.id, proprietaire.id)
    await peupler(enfantId, membreFiliale.id)
    await peupler(active.id, actif.id)

    const avantActive = await compter([active.id])
    const auditsAvant = await prisma.auditLog.count({ where: { organizationId: { in: [expiree.id, enfantId] } } })

    const res = await purgeExpiredDemoOrgs()

    expect(res.orgIds).toEqual(expect.arrayContaining([expiree.id, expireeSimple.id]))
    // (base partagée : d'autres organisations en échec peuvent y figurer, pas les nôtres)
    expect(res.failed).not.toContain(expiree.id)
    expect(res.failed).not.toContain(expireeSimple.id)
    // Organisation, filiale et toutes leurs données : supprimées.
    expect(await compter([expiree.id, enfantId, expireeSimple.id])).toEqual({
      organisations: 0, analyses: 0, tiers: 0, usages: 0, beneficiaires: 0, contrats: 0, incidents: 0,
      risques: 0, derogations: 0, controles: 0, documents: 0, processus: 0, membres: 0,
    })
    // Comptes orphelins supprimés ; le compte partagé conserve son autre organisation.
    expect(await prisma.user.count({ where: { id: { in: [proprietaire.id, membreFiliale.id, simple.id] } } })).toBe(0)
    expect(await prisma.user.count({ where: { id: { in: [partage.id, actif.id] } } })).toBe(2)
    // Organisation active intacte ; racine « global » jamais touchée.
    expect(await compter([active.id])).toEqual(avantActive)
    // Journal d'audit : append-only (déclencheur), jamais supprimé par la purge.
    expect(await prisma.auditLog.count({ where: { organizationId: { in: [expiree.id, enfantId] } } })).toBe(auditsAvant)
  })

  it('une organisation en échec n\'empêche pas les suivantes et est renvoyée dans failed', async () => {
    // Tiers de l'org expirée utilisé par une organisation ACTIVE : le supprimer détruirait des
    // données d'une autre organisation → la purge doit échouer pour CETTE org seulement.
    const bloquee = await makeOrg('Bloquée')
    await prisma.organization.update({ where: { id: bloquee.id }, data: { createdAt: ilYa(100), lastActivityAt: ilYa(40) } })
    const voisine = await makeOrg('Voisine')
    const tier = await prisma.tier.create({ data: { rootOrganizationId: bloquee.id, nom: 'Partagé' } })
    const service = await prisma.tierService.create({ data: { tierId: tier.id, nom: 'SaaS', typeService: 'AUTRE' } })
    await prisma.tierServiceUsage.create({ data: { organizationId: voisine.id, tierServiceId: service.id, useCase: 'Messagerie' } })
    const membreBloquee = await makeUser('ADMIN', [bloquee])
    const suivante = await makeOrg('Suivante')
    await prisma.organization.update({ where: { id: suivante.id }, data: { createdAt: ilYa(100), lastActivityAt: ilYa(40) } })

    const res = await purgeExpiredDemoOrgs()

    expect(res.failed).toContain(bloquee.id)
    expect(res.orgIds).toContain(suivante.id)
    expect(res.orgIds).not.toContain(bloquee.id)
    expect(await prisma.organization.count({ where: { id: bloquee.id } })).toBe(1)
    expect(await prisma.tierServiceUsage.count({ where: { organizationId: voisine.id } })).toBe(1)
    // Compte de l'org en échec conservé (son organisation n'a pas été supprimée).
    expect(await prisma.user.count({ where: { id: membreBloquee.id } })).toBe(1)
    expect(await prisma.organization.count({ where: { id: 'global' } })).toBeLessThanOrEqual(1)
  })

  it('une sous-organisation encore active retient la purge de sa racine', async () => {
    const racine = await makeOrg('Racine')
    await prisma.organization.update({ where: { id: racine.id }, data: { createdAt: ilYa(60), lastActivityAt: ilYa(40) } })
    const filleId = `${racine.id}-f`
    await prisma.organization.create({ data: { id: filleId, nom: 'Fille', slug: filleId, parentId: racine.id, path: `/${racine.id}/${filleId}/`, createdAt: ilYa(60), lastActivityAt: new Date() } })
    const res = await purgeExpiredDemoOrgs()
    expect(res.orgIds).not.toContain(racine.id)
    expect(await prisma.organization.count({ where: { id: { in: [racine.id, filleId] } } })).toBe(2)
  })

  it('ne fait rien hors instance de démo prouvée', async () => {
    const o = await makeOrg('Hors démo')
    await prisma.organization.update({ where: { id: o.id }, data: { createdAt: ilYa(100), lastActivityAt: ilYa(40) } })
    process.env.ACRA_DEMO_MODE = 'false'
    try {
      expect(await purgeExpiredDemoOrgs()).toMatchObject({ purged: 0, orgIds: [] })
    } finally { process.env.ACRA_DEMO_MODE = 'true' }
    expect(await prisma.organization.count({ where: { id: o.id } })).toBe(1)
    await purgeExpiredDemoOrgs() // nettoyage
  })
})

describe('warnExpiringDemoOrgs — base réelle', () => {
  it('prévient une seule fois, dans la fenêtre warningDays, jamais au-delà', async () => {
    // Défauts : inactivité 30 j, préavis 7 j. Inactive depuis 25 j → purge dans 5 j → préavis.
    const proche = await makeOrg('Proche')
    await prisma.organization.update({ where: { id: proche.id }, data: { createdAt: ilYa(25), lastActivityAt: ilYa(25) } })
    // Inactive depuis 10 j → purge dans 20 j → hors fenêtre.
    const lointaine = await makeOrg('Lointaine')
    await prisma.organization.update({ where: { id: lointaine.id }, data: { createdAt: ilYa(10), lastActivityAt: ilYa(10) } })
    const u1 = await makeUser('ADMIN', [proche])
    const u2 = await makeUser('ADMIN', [lointaine])
    mails.envois.length = 0

    const premier = await warnExpiringDemoOrgs()
    expect(premier.orgIds).toContain(proche.id)
    expect(premier.orgIds).not.toContain(lointaine.id)
    expect(mails.envois.map(m => m.to)).toContain(u1.email)
    expect(mails.envois.map(m => m.to)).not.toContain(u2.email)
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: proche.id } })).warnedAt).not.toBeNull()

    mails.envois.length = 0
    const second = await warnExpiringDemoOrgs()
    expect(second.orgIds).not.toContain(proche.id)
    expect(mails.envois.map(m => m.to)).not.toContain(u1.email)
  })

  it('une sous-organisation active retient sa racine : aucun préavis pour une org qui ne sera pas purgée', async () => {
    // Seule, la racine (inactive depuis 25 j) serait dans la fenêtre ; sa fille active la retient.
    const racine = await makeOrg('Racine retenue')
    await prisma.organization.update({ where: { id: racine.id }, data: { createdAt: ilYa(60), lastActivityAt: ilYa(25) } })
    const filleId = `${racine.id}-f`
    await prisma.organization.create({ data: { id: filleId, nom: 'Fille active', slug: filleId, parentId: racine.id, path: `/${racine.id}/${filleId}/`, createdAt: ilYa(60), lastActivityAt: new Date() } })
    const admin = await makeUser('ADMIN', [racine])
    mails.envois.length = 0

    const res = await warnExpiringDemoOrgs()
    expect(res.orgIds).not.toContain(racine.id)
    expect(res.orgIds).not.toContain(filleId)
    expect(mails.envois.map(m => m.to)).not.toContain(admin.email)
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: racine.id } })).warnedAt).toBeNull()
  })

  it('une racine expirante prévient une seule fois, l\'ADMIN de la racine seulement', async () => {
    const racine = await makeOrg('Racine expirante')
    await prisma.organization.update({ where: { id: racine.id }, data: { createdAt: ilYa(25), lastActivityAt: ilYa(25) } })
    const filleId = `${racine.id}-f`
    await prisma.organization.create({ data: { id: filleId, nom: 'Fille', slug: filleId, parentId: racine.id, path: `/${racine.id}/${filleId}/`, createdAt: ilYa(25), lastActivityAt: ilYa(25) } })
    const admin = await makeUser('ADMIN', [racine])
    const analyste = await makeUser('ANALYSTE', [racine])
    const adminFille = await makeUser('ADMIN', [{ id: filleId }])
    mails.envois.length = 0

    const res = await warnExpiringDemoOrgs()
    expect(res.orgIds).toContain(racine.id)
    expect(res.orgIds).not.toContain(filleId)
    const destinataires = mails.envois.map(m => m.to)
    expect(destinataires.filter(d => d === admin.email)).toHaveLength(1)
    expect(destinataires).not.toContain(analyste.email)
    expect(destinataires).not.toContain(adminFille.email)
  })

  it('PLAFOND DUR : une organisation active de 87 jours sur 90 est prévenue, sans promettre qu\'une reconnexion la prolonge', async () => {
    const vieille = await makeOrg('Plafond')
    await prisma.organization.update({ where: { id: vieille.id }, data: { createdAt: ilYa(87), lastActivityAt: new Date() } })
    const admin = await makeUser('ADMIN', [vieille])
    mails.envois.length = 0

    const res = await warnExpiringDemoOrgs()
    expect(res.orgIds).toContain(vieille.id)
    const mail = mails.envois.find(m => m.to === admin.email) as { to: string; text: string } | undefined
    expect(mail).toBeDefined()
    expect(mail!.text).not.toMatch(/compte à rebours repart/)

    // Le testeur se reconnecte : l'échéance (plafond) ne recule pas → pas de second préavis.
    await touchOrgActivity(vieille.id)
    mails.envois.length = 0
    expect((await warnExpiringDemoOrgs()).orgIds).not.toContain(vieille.id)
    expect(mails.envois.map(m => m.to)).not.toContain(admin.email)
  })
})

describe('inscriptions jamais vérifiées', () => {
  it('hors plafond, puis supprimées après 24 h avec leur organisation ; comptes récents ou vérifiés conservés', async () => {
    const avant = await activeDemoOrgCount()
    const inscrit = async (suffixe: string, data: { createdAt: Date; emailVerified?: Date }) => {
      const u = await prisma.user.create({ data: { email: `nv-${suffixe}-${Date.now()}@ex.test`, emailVerificationRequired: true, ...data } })
      return { u, org: await createDemoOrgForUser(u.id, `nv ${suffixe}`) }
    }
    const ancien = await inscrit('ancien', { createdAt: ilYa(2) })
    const recent = await inscrit('recent', { createdAt: new Date() })
    const verifie = await inscrit('verifie', { createdAt: ilYa(2), emailVerified: ilYa(2) })
    expect(await activeDemoOrgCount()).toBe(avant + 1)

    const r = await purgeComptesNonVerifies()
    expect(r.failed).toEqual([])
    expect(r.orgIds).toContain(ancien.org.id)
    const restants = await prisma.organization.findMany({ where: { id: { in: [ancien.org.id, recent.org.id, verifie.org.id] } }, select: { id: true } })
    expect(restants.map(o => o.id).sort()).toEqual([recent.org.id, verifie.org.id].sort())
    expect(await prisma.user.findUnique({ where: { id: ancien.u.id } })).toBeNull()

    await prisma.organization.deleteMany({ where: { id: { in: [recent.org.id, verifie.org.id] } } })
    await prisma.user.deleteMany({ where: { id: { in: [recent.u.id, verifie.u.id] } } })
  })
})
