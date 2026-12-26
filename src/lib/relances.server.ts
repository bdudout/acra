// ─── Relances : passage unique et e-mail de synthèse par personne ────────────
// Toutes les relances d'ACRA partent d'un même passage : un seul e-mail par personne, toutes
// organisations confondues, qui regroupe ses éléments à traiter et les décisions qu'elle doit prendre.
//  - à traiter : questionnaires, préconisations, plans d'action (lib/relances) ; recommandations
//    d'audit (audit-config / audit-rappels) ; contrôles à exécuter (lib/controle) ; dérogations
//    arrivant à expiration (lib/derogation) ;
//  - décisions en attente : préconisation et recommandation d'audit réalisées à vérifier, analyse /
//    projet 360 à approuver, dérogation en revue.
// Chaque source garde ses règles, son paramétrage et son marqueur anti-doublon (`rappelLe` ou
// `alerteeLe`) : le passage est idempotent, quel que soit le nombre d'appels.
import { liensActifs, liensNatifs, SELECT_LIENS_PLAN } from '@/lib/plan-action-ajustement'
import { lecteurDePlans } from '@/lib/plan-action-fiche.server'
import { prisma } from './prisma'
import { getOrgConfig } from './org-config.server'
import { evaluerKri, type KriSens } from './kri'
import { peutQualifierIncident } from './incident'
import { libelleProposition, sanitizeRelancesConfig, typeRelance, typeEcheance, controlesNonExecutes, PREAVIS_CONTRAT_TIC_JOURS, PREAVIS_INVITATION_JOURS, relanceAttenteDue, approbateursAnalyse, valideursDerogation, attenteDerogationDepuis, type RelancesConfig } from './relances'
import { resolveAuditConfig, type AuditConfig } from './audit-config'
import { calculerRappels } from './audit-rappels'
import { prochaineEcheance, etatEcheance, type Periodicite } from './controle'
import { needsExpiryAlert, joursAvantExpiration, type DerogationStatut } from './derogation'
import { cheminPlanAction, cheminRelance } from '@/lib/relances-chemins'
import type { CorrespondanceMesActions } from '@/lib/mes-actions'
import { sanitizeApprobations } from './projet360'
import { relanceHomologation } from './homologation'
import { validateurSuppression } from './projet360-suppression'
import { peutDefinir2eLigne, type UserRole } from './permissions'
import { sendEmail } from './email'
import { relancesEmail, type RelanceItem } from './email-i18n'
import { appUrl } from './org-invitation.server'
import { auditLog } from './logger'
import { expirerPropositionsMcp } from './mcp/tampon-expiration.server'
import { piaRequis } from './ropa'
import { aipdARelancer, type StatutAipd } from './ropa-aipd'
import { sanitizePlanificationConfig, soumisDepuis, valideursPlanAnnee, type TypePlan } from './planification'
import { echeanceRevue } from './revues'
import { prochaineEvaluation } from './tier-evaluation'

// Gouvernance de l'organisation : repli des éléments sans responsable identifiable, destinataire
// des contrôles à exécuter et des dérogations arrivant à expiration.
const GOUVERNANCE = ['RSSI', 'ADMIN', 'RISK_MANAGER']
// Recommandations d'audit : l'audité (gouvernance) pour l'échéance, l'audit pour la vérification.
const AUDIT_ROLES = { AUDITE: GOUVERNANCE, AUDIT: ['AUDITEUR', 'ADMIN'] }
// Ordre de l'e-mail : le plus urgent d'abord.
const URGENCE: Record<RelanceItem['type'], number> = { EN_RETARD: 0, EN_ATTENTE: 1, ECHEANCE_PROCHE: 2, PERIODIQUE: 3 }

type Destinataire = { email: string; locale: string | null }
type Membre = { role: string; user: { id: string; email: string; name: string | null; role: string; isActive: boolean; locale: string | null } }
type Config = {
  relances: RelancesConfig; controle: boolean; audit: boolean; auditConfig: AuditConfig; derogations: boolean; derogationAlerteJours: number; secondeLigne: boolean; auditeurHorsDefinition: boolean
  reglementaire: boolean; kri: boolean; homologations: boolean; conformite: boolean; acceptationRisques: boolean; petiteStructure: boolean
  incidents: boolean; mcp: boolean; planification: ReturnType<typeof sanitizePlanificationConfig>; registreIa: boolean
  correspondance?: CorrespondanceMesActions
}

export interface ResultatRelances {
  checked: number
  reminded: Record<string, number>
  emailsSent: number
  emailsSkipped: number
}

const jour = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)
const versDest = (u: { email: string; isActive: boolean; locale: string | null } | undefined): Destinataire[] => (u?.isActive && u.email ? [{ email: u.email, locale: u.locale }] : [])

export async function executerRelances(now: Date = new Date()): Promise<ResultatRelances> {
  return (await passageRelances(now, false)) as ResultatRelances
}

/** Boîte de relances : par adresse, éléments à traiter (avec l'organisation d'origine). */
export type BoiteRelances = Map<string, { email: string; locale: string | null; items: (RelanceItem & { orgId: string })[] }>
/** Champs anti-doublon : ignorés en aperçu (tout ce qui est en attente, pas seulement ce qui est à relancer aujourd'hui). */
const ANTI_DOUBLON = ['rappelLe', 'rappelEcheanceLe', 'suppressionRappelLe', 'aipdRappelLe', 'revueRappelLe', 'alerteeLe'] as const

/**
 * Passage unique du moteur. `apercu` (page « À traiter ») : mêmes règles et mêmes destinataires, mais AUCUN envoi, AUCUN
 * marquage ni journalisation ; anti-doublon et délais d'attente ignorés, relances considérées actives — on obtient ce qui
 * attend chaque personne maintenant.
 */
async function passageRelances(now: Date, apercu: boolean): Promise<ResultatRelances | { boite: BoiteRelances; orgs: Map<string, string> }> {
  // Tampon MCP : les propositions échues passent en EXPIREE avant le calcul des relances (jamais en aperçu).
  if (!apercu) await expirerPropositionsMcp(now)
  const [reponses, preconisations, plans, aVerifier, analyses, derogationsRevue, constats, controles, derogationsActives] = await Promise.all([
    prisma.questionnaireReponse.findMany({
      where: { statut: { in: ['A_REPONDRE', 'A_COMPLETER'] }, envoi: { statut: 'OUVERT' } },
      select: { id: true, organizationId: true, createdAt: true, rappelLe: true, repondantId: true, envoi: { select: { titre: true, echeance: true } } },
      take: 10000,
    }),
    prisma.preconisation.findMany({
      where: { statut: { in: ['OUVERT', 'EN_COURS'] } },
      select: { id: true, organizationId: true, intitule: true, echeance: true, createdAt: true, rappelLe: true, responsableId: true },
      take: 10000,
    }),
    prisma.planAction.findMany({
      where: { statut: { in: ['A_FAIRE', 'EN_COURS'] } },
      select: { id: true, organizationId: true, titre: true, echeance: true, createdAt: true, rappelLe: true, porteur: true, porteurId: true, ...SELECT_LIENS_PLAN },
      take: 10000,
    }),
    prisma.preconisation.findMany({
      where: { statut: 'RESOLU' },
      select: { id: true, organizationId: true, intitule: true, realiseeLe: true, createdAt: true, rappelLe: true, responsableId: true, createdById: true },
      take: 10000,
    }),
    prisma.analyse.findMany({
      where: { statut: 'SOUMIS' },
      select: { id: true, organizationId: true, nom: true, methode: true, userId: true, soumisLe: true, updatedAt: true, rappelLe: true, approbations: true, accesUtilisateurs: { select: { userId: true, permission: true } } },
      take: 10000,
    }),
    prisma.derogation.findMany({
      where: { statut: { in: ['DEMANDEE', 'DOUBLE_REGARD', 'VALIDATION_METIER'] } },
      select: { id: true, organizationId: true, intitule: true, statut: true, demandeurId: true, avisRssiPar: true, avisRssiLe: true, doubleRegardLe: true, prolongationDemandee: true, prolongations: true, createdAt: true, rappelLe: true },
      take: 10000,
    }),
    prisma.auditConstat.findMany({
      where: { statut: { in: ['OUVERT', 'EN_COURS', 'RESOLU'] } },
      select: { id: true, organizationId: true, intitule: true, statut: true, echeance: true, rappelLe: true, realiseeLe: true, responsableAction: true, mission: { select: { intitule: true } } },
      take: 10000,
    }),
    prisma.controle.findMany({
      where: { actif: true, ...(apercu ? {} : { alerteeLe: null }) },
      select: { id: true, organizationId: true, intitule: true, periodicite: true, createdAt: true, executions: { orderBy: { dateRealisation: 'desc' }, take: 1, select: { dateRealisation: true } } },
      take: 10000,
    }),
    prisma.derogation.findMany({
      where: { statut: 'ACTIVE', ...(apercu ? {} : { alerteeLe: null }) },
      select: { id: true, organizationId: true, intitule: true, statut: true, dateFin: true, demandeurId: true },
      take: 10000,
    }),
  ])
  // Sources « à échéance » et décisions complémentaires.
  const [contrats, tests, kris, documents, campagnes, missions, analysesEcheance, acceptations, invitations, homologations, suppressions, traitementsAipd, plansSoumis, propositionsMcp, revuesIa, revuesTraitements, revuesProcessus, revuesTiers, evaluationsTiers] = await Promise.all([
    prisma.arrangementTic.findMany({ where: { dateFin: { not: null } }, select: { id: true, organizationId: true, reference: true, prestataireNom: true, dateFin: true, createdAt: true, rappelLe: true }, take: 10000 }),
    prisma.testResilience.findMany({ where: { statut: { in: ['PLANIFIE', 'EN_COURS'] }, datePrevue: { not: null } }, select: { id: true, organizationId: true, intitule: true, datePrevue: true, createdAt: true, rappelLe: true }, take: 10000 }),
    prisma.kri.findMany({ where: { actif: true }, select: { id: true, organizationId: true, intitule: true, frequence: true, responsable: true, createdAt: true, rappelLe: true, alerteeLe: true, sens: true, seuilAlerte: true, seuilCritique: true, mesures: { orderBy: { dateMesure: 'desc' }, take: 1, select: { dateMesure: true, valeur: true } } }, take: 10000 }),
    prisma.document.findMany({ where: { dateRevue: { not: null } }, select: { id: true, organizationId: true, titre: true, dateRevue: true, createdAt: true, rappelLe: true, uploadedBy: true }, take: 10000 }),
    prisma.campagneControle.findMany({ where: { statut: { not: 'CLOTUREE' }, archiveLe: null, dateFin: { not: null } }, select: { id: true, organizationId: true, intitule: true, dateDebut: true, dateFin: true, createdAt: true, rappelLe: true, controleIds: true }, take: 10000 }),
    prisma.auditMission.findMany({ where: { statut: 'PLANIFIEE', dateDebut: { not: null } }, select: { id: true, organizationId: true, intitule: true, dateDebut: true, createdAt: true, rappelLe: true }, take: 10000 }),
    prisma.analyse.findMany({ where: { statut: { in: ['EN_COURS', 'REJETE'] }, dateEcheance: { not: null } }, select: { id: true, organizationId: true, nom: true, userId: true, dateEcheance: true, createdAt: true, rappelEcheanceLe: true }, take: 10000 }),
    prisma.analyse.findMany({ where: { statut: 'APPROUVE', risquesResiduelsStatut: 'EN_ATTENTE' }, select: { id: true, organizationId: true, nom: true, userId: true, approuveLe: true, updatedAt: true, rappelLe: true }, take: 10000 }),
    prisma.orgInvitation.findMany({ where: { acceptedAt: null }, select: { id: true, organizationId: true, email: true, invitedById: true, expiresAt: true, createdAt: true, rappelLe: true }, take: 10000 }),
    prisma.homologation.findMany({ where: { statut: { in: ['HOMOLOGUE', 'HOMOLOGUE_RESERVES'] } }, select: { id: true, organizationId: true, systeme: true, statut: true, dateFin: true, rappelLe: true, preparePar: true, autoriteId: true }, take: 10000 }),
    prisma.risque.findMany({ where: { suppressionDemandeeLe: { not: null }, analyse: { methode: 'PROJET_360', deletedAt: null } }, select: { id: true, nom: true, domaine: true, analyseId: true, suppressionDemandeeLe: true, suppressionRappelLe: true, analyse: { select: { organizationId: true, nom: true } } }, take: 10000 }),
    // RGPD : AIPD non engagée (le niveau « requise » se calcule ensuite à partir des critères WP248).
    prisma.traitement.findMany({ where: { OR: [{ aipdStatut: null }, { aipdStatut: 'A_REALISER' }] }, select: { id: true, organizationId: true, nom: true, aipdStatut: true, createdAt: true, aipdRappelLe: true, categoriesDonnees: true, categoriesPersonnes: true, grandeEchelle: true, surveillanceSystematique: true, criteresAipd: true }, take: 10000 }),
    // Plans annuels d'audit ou de contrôle soumis, en attente de validation.
    prisma.planAnnee.findMany({ where: { statut: 'SOUMIS' }, select: { id: true, annee: true, preparePar: true, historique: true, updatedAt: true, rappelLe: true, plan: { select: { id: true, nom: true, type: true, organizationId: true } } }, take: 10000 }),
    // Propositions d'un agent IA (MCP) restées en attente de décision humaine.
    prisma.mcpProposal.findMany({ where: { statut: 'EN_ATTENTE', OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] }, select: { id: true, organizationId: true, type: true, targetType: true, targetId: true, payload: true, createdAt: true, rappelLe: true }, take: 10000 }),
    // Revues périodiques (lib/revues) : systèmes d'IA en service, traitements RGPD, processus actifs, tiers.
    prisma.systemeIA.findMany({ where: { statut: 'EN_SERVICE' }, select: { id: true, organizationId: true, nom: true, derniereRevue: true, createdAt: true, revueRappelLe: true, createdBy: true }, take: 10000 }),
    prisma.traitement.findMany({ select: { id: true, organizationId: true, nom: true, derniereRevue: true, createdAt: true, revueRappelLe: true }, take: 10000 }),
    prisma.processus.findMany({ where: { actif: true }, select: { id: true, organizationId: true, nom: true, proprietaire: true, derniereRevue: true, createdAt: true, revueRappelLe: true }, take: 10000 }),
    prisma.tier.findMany({ select: { id: true, rootOrganizationId: true, nom: true, derniereRevue: true, createdAt: true, revueRappelLe: true }, take: 10000 }),
    // Évaluations d'usages de services tiers (lot T1) : soumises (validation RSSI) ou validées (réévaluation à 12 mois).
    prisma.evaluationUsageTiers.findMany({ where: { statut: { in: ['SOUMISE', 'VALIDEE'] } }, select: { id: true, organizationId: true, statut: true, soumisLe: true, valideLe: true, evaluePar: true, createdAt: true, rappelLe: true, usage: { select: { useCase: true, tierService: { select: { nom: true, tier: { select: { id: true, nom: true } } } } } } }, take: 10000 }),
  ])
  // Recette n° 45 : incidents signalés, pas encore qualifiés.
  const incidentsAQualifier = await prisma.incident.findMany({ where: { statut: 'DECLARE' }, select: { id: true, organizationId: true, intitule: true, createdAt: true, rappelLe: true }, take: 10000 })
  if (apercu) {
    for (const liste of [incidentsAQualifier, reponses, preconisations, plans, aVerifier, analyses, derogationsRevue, constats, controles, derogationsActives, contrats, tests, kris, documents, campagnes, missions, analysesEcheance, acceptations, invitations, homologations, suppressions, traitementsAipd, plansSoumis, propositionsMcp, revuesIa, revuesTraitements, revuesProcessus, revuesTiers, evaluationsTiers] as Record<string, unknown>[][]) {
      for (const x of liste) for (const k of ANTI_DOUBLON) if (k in x) x[k] = null
    }
  }
  // Versions remplacées d'un document : seule la version en vigueur est à revoir.
  const remplaces = new Set((documents.length ? await prisma.document.findMany({ where: { remplaceId: { in: documents.map(d => d.id) } }, select: { remplaceId: true } }) : []).map(d => d.remplaceId))
  const ctrlIdsCampagnes = [...new Set(campagnes.flatMap(c => (Array.isArray(c.controleIds) ? c.controleIds : []).filter((v): v is string => typeof v === 'string')))]
  const executionsCampagnes = ctrlIdsCampagnes.length ? await prisma.controleExecution.findMany({ where: { controleId: { in: ctrlIdsCampagnes } }, select: { controleId: true, dateRealisation: true } }) : []

  // ─── Caches : configuration, membres, décideurs, comptes ───
  const cfgCache = new Map<string, Config>()
  const cfgOf = async (orgId: string) => {
    if (!cfgCache.has(orgId)) {
      const c = await getOrgConfig(orgId)
      cfgCache.set(orgId, {
        // Aperçu : relances actives, sans délai d'attente, périodicité minimale (élément ouvert = à traiter).
        relances: apercu ? { ...sanitizeRelancesConfig(c.relancesConfig), actives: true, attenteJours: 0, periodiciteJours: 1e-6 } : sanitizeRelancesConfig(c.relancesConfig), controle: c.controlePermanentActive,
        audit: c.auditInterneActive, auditConfig: apercu ? { ...resolveAuditConfig(c.auditConfig), rappelsActifs: true } : resolveAuditConfig(c.auditConfig),
        derogations: c.derogationsActive, derogationAlerteJours: c.derogationAlerteJours ?? 30, secondeLigne: c.secondeLigneActive, auditeurHorsDefinition: c.auditeurHorsDefinition === true,
        reglementaire: !!c.reglementaireActive, kri: !!c.kriActive, homologations: !!c.homologationsActive, conformite: c.conformiteActive, acceptationRisques: c.acceptationRisquesActive, petiteStructure: c.petiteStructure,
        incidents: !!c.incidentsActive, mcp: c.mcpActive, planification: sanitizePlanificationConfig(c.planificationConfig), registreIa: !!c.registreIaActive,
        correspondance: c.optionsGolden?.mesActions?.correspondance,
      })
    }
    return cfgCache.get(orgId)!
  }
  const membresCache = new Map<string, Membre[]>()
  const membres = async (orgId: string) => {
    if (!membresCache.has(orgId)) membresCache.set(orgId, await prisma.orgMembership.findMany({ where: { organizationId: orgId }, select: { role: true, user: { select: { id: true, email: true, name: true, role: true, isActive: true, locale: true } } } }))
    return membresCache.get(orgId)!
  }
  const parRoles = async (orgId: string, roles: string[]) => (await membres(orgId)).filter(m => roles.includes(m.role)).flatMap(m => versDest(m.user))
  // Décideurs : membres de l'organisation et des organisations parentes à portée « sous-arbre »
  // (ex. RSSI groupe pour le double regard d'une dérogation de filiale).
  const decideursCache = new Map<string, Membre[]>()
  const decideurs = async (orgId: string) => {
    if (!decideursCache.has(orgId)) {
      const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
      const ancetres = (org?.path ?? '').split('/').filter(id => id && id !== orgId)
      decideursCache.set(orgId, await prisma.orgMembership.findMany({
        where: { OR: [{ organizationId: orgId }, ...(ancetres.length ? [{ organizationId: { in: ancetres }, scope: 'SUBTREE' as const }] : [])] },
        select: { role: true, user: { select: { id: true, email: true, name: true, role: true, isActive: true, locale: true } } },
      }))
    }
    return decideursCache.get(orgId)!
  }
  /** Administrateurs de l'organisation ; à défaut, ceux qui l'administrent depuis une organisation parente. */
  const administrateurs = async (orgId: string) => {
    const admins = async (liste: Promise<Membre[]>) => (await liste).filter(m => m.role === 'ADMIN' && versDest(m.user).length).map(m => m.user)
    const directs = await admins(membres(orgId))
    return directs.length ? directs : admins(decideurs(orgId))
  }
  const destsParIds = async (orgId: string, ids: string[]) => {
    const parId = new Map((await decideurs(orgId)).map(m => [m.user.id, m.user]))
    return ids.flatMap(id => versDest(parId.get(id)))
  }
  const userIds = [...new Set([
    ...reponses.map(r => r.repondantId), ...preconisations.map(p => p.responsableId), ...derogationsActives.map(d => d.demandeurId),
    ...analysesEcheance.map(a => a.userId), ...invitations.map(i => i.invitedById), ...documents.map(d => d.uploadedBy),
  ].filter((v): v is string => !!v))]
  const users = new Map((userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true, name: true, role: true, isActive: true, locale: true } }) : []).map(u => [u.id, u]))
  const responsablePreco = new Map(preconisations.map(p => [p.id, p.responsableId]))

  // ─── Boîte d'envoi : une entrée par personne (e-mail), toutes organisations confondues ───
  const boite: BoiteRelances = new Map()
  const ajouter = (orgId: string, dests: Destinataire[], item: RelanceItem) => {
    for (const [cle, d] of new Map(dests.map(x => [x.email.toLowerCase(), x]))) {
      const e = boite.get(cle) ?? { email: d.email, locale: d.locale, items: [] }
      e.items.push({ ...item, orgId })
      boite.set(cle, e)
    }
  }
  const marques = {
    questionnaires: [] as string[], preconisations: [] as string[], plansAction: [] as string[], preconisationsAVerifier: [] as string[],
    analyses: [] as string[], derogations: [] as string[], constatsAudit: [] as string[], controles: [] as string[], derogationsExpiration: [] as string[],
    contratsTic: [] as string[], testsResilience: [] as string[], kri: [] as string[], documents: [] as string[], campagnes: [] as string[],
    missionsAudit: [] as string[], analysesEcheance: [] as string[], acceptationsRisques: [] as string[], invitations: [] as string[], homologations: [] as string[], suppressions: [] as string[],
    aipd: [] as string[], plansAnnee: [] as string[], propositionsMcp: [] as string[],
    revuesIa: [] as string[], revuesTraitements: [] as string[], revuesProcessus: [] as string[], revuesTiers: [] as string[],
    evaluationsTiers: [] as string[], incidentsAQualifier: [] as string[], kriAlertes: [] as string[],
  }

  // ─── Éléments à traiter ───
  for (const r of reponses) {
    const cfg = await cfgOf(r.organizationId)
    const type = cfg.controle ? typeRelance({ echeance: r.envoi.echeance, rappelLe: r.rappelLe, createdAt: r.createdAt }, cfg.relances, now) : null
    if (!type) continue
    ajouter(r.organizationId, versDest(users.get(r.repondantId)), { categorie: 'QUESTIONNAIRE', intitule: r.envoi.titre, type, echeance: jour(r.envoi.echeance) })
    marques.questionnaires.push(r.id)
  }
  for (const p of preconisations) {
    const cfg = await cfgOf(p.organizationId)
    const type = cfg.controle ? typeRelance(p, cfg.relances, now) : null
    if (!type) continue
    const dests = p.responsableId ? versDest(users.get(p.responsableId)) : await parRoles(p.organizationId, GOUVERNANCE)
    ajouter(p.organizationId, dests, { categorie: 'PRECONISATION', intitule: p.intitule, type, echeance: jour(p.echeance) })
    marques.preconisations.push(p.id)
  }
  const lecteur = lecteurDePlans(orgId => plans.filter(p => p.organizationId === orgId))
  for (const pa of plans) {
    const cfg = await cfgOf(pa.organizationId)
    const type = typeRelance(pa, cfg.relances, now)
    if (!type) continue
    const lit = (u: Membre['user']) => lecteur.lit(pa.organizationId, { id: u.id, role: u.role as UserRole }, pa)
    const lecteurs = async (us: Membre['user'][]) => {
      const oui: Membre['user'][] = []
      for (const u of us) if (versDest(u).length && await lit(u)) oui.push(u)
      return oui
    }
    // Compte désigné d'abord, s'il est encore membre (il reçoit même une action dont la source lui est fermée). À défaut :
    // responsable de la préconisation liée, puis personne reconnue par le texte (e-mail ou nom), mais seulement si elle LIT
    // l'action : chacun modifie son nom dans son profil.
    let responsables: Membre['user'][] = pa.porteurId ? (await decideurs(pa.organizationId)).map(m => m.user).filter(u => u.id === pa.porteurId && versDest(u).length) : []
    if (!responsables.length) {
      const viaPreco = liensActifs(pa.liens, pa.ajustements).filter(l => l.type === 'PRECONISATION').map(l => responsablePreco.get(l.targetId)).filter((v): v is string => !!v)
      responsables = await lecteurs(viaPreco.flatMap(id => users.get(id) ?? []))
    }
    const cle = pa.porteur?.trim().toLowerCase()
    if (!responsables.length && cle) {
      responsables = await lecteurs((await membres(pa.organizationId)).map(m => m.user).filter(u => u.email.toLowerCase() === cle || (u.name ?? '').trim().toLowerCase() === cle))
    }
    const item: RelanceItem = { categorie: 'PLAN_ACTION', intitule: pa.titre, type, echeance: jour(pa.echeance) }
    // Le porteur arrive sur « Mes actions » ; les autres destinataires, sur la liste complète.
    for (const u of new Map(responsables.map(x => [x.email.toLowerCase(), x])).values()) {
      const chemin = u.id === pa.porteurId ? '/actions?mine=1' : cheminPlanAction(pa.porteur, u, cfg.correspondance)
      ajouter(pa.organizationId, versDest(u), chemin ? { ...item, chemin } : item)
    }
    if (!responsables.length) {
      // Repli. Action née dans une analyse privée (fermée à la 2ᵉ ligne) : propriétaire de l'analyse, sinon administrateur.
      // Autrement : ceux de la gouvernance qui lisent l'action.
      const analyseIds = liensNatifs(pa.liens, pa.ajustements).flatMap(l => (l.type === 'ANALYSE' ? [l.targetId] : l.type === 'RISQUE_ANALYSE' && l.ref ? [l.ref] : []))
      const privee = analyseIds.length > 0 && !(await lecteur.enTantQue(pa.organizationId, { id: '', role: 'RSSI' }, pa))
      const parRole = async (roles: string[]) => lecteurs((await membres(pa.organizationId)).filter(m => roles.includes(m.role)).map(m => m.user))
      let repli: Membre['user'][]
      if (privee) {
        const auteurs = new Set((await prisma.analyse.findMany({ where: { organizationId: pa.organizationId, id: { in: analyseIds } }, select: { userId: true } })).map(a => a.userId))
        repli = await lecteurs((await decideurs(pa.organizationId)).map(m => m.user).filter(u => auteurs.has(u.id)))
        if (!repli.length) repli = await lecteurs(await administrateurs(pa.organizationId))
      } else repli = await parRole(GOUVERNANCE)
      // Personne ne lit l'action (module éteint) : rien n'est envoyé ni marqué, elle sera relancée plus tard.
      if (!repli.length) continue
      ajouter(pa.organizationId, repli.flatMap(versDest), item)
    }
    marques.plansAction.push(pa.id)
  }
  // Recommandations d'audit : règles et paramétrage de l'audit interne (auditConfig).
  const constatsParOrg = new Map<string, typeof constats>()
  for (const c of constats) constatsParOrg.set(c.organizationId, [...(constatsParOrg.get(c.organizationId) ?? []), c])
  for (const [orgId, liste] of constatsParOrg) {
    const cfg = await cfgOf(orgId)
    if (!cfg.audit) continue
    const parId = new Map(liste.map(c => [c.id, c]))
    for (const r of calculerRappels(liste, cfg.auditConfig, now)) {
      const c = parId.get(r.constatId)!
      const intitule = `${c.intitule} (${c.mission.intitule})`
      const item: RelanceItem = r.type === 'A_VERIFIER'
        ? { categorie: 'CONSTAT_A_VERIFIER', intitule, type: 'EN_ATTENTE', echeance: jour(c.realiseeLe) }
        : { categorie: 'CONSTAT_AUDIT', intitule, type: r.type, echeance: jour(c.echeance) }
      ajouter(orgId, await parRoles(orgId, AUDIT_ROLES[r.destinataire]), item)
      marques.constatsAudit.push(c.id)
    }
  }
  // Contrôles à exécuter : une alerte par période (le marqueur est levé à la prochaine exécution).
  for (const c of controles) {
    const cfg = await cfgOf(c.organizationId)
    if (!cfg.controle) continue
    const echeance = prochaineEcheance(c.periodicite as Periodicite, c.executions[0]?.dateRealisation ?? null, c.createdAt)
    const etat = etatEcheance(echeance, now)
    if (etat === 'A_VENIR') continue
    ajouter(c.organizationId, await parRoles(c.organizationId, GOUVERNANCE), { categorie: 'CONTROLE_A_EXECUTER', intitule: c.intitule, type: etat === 'EN_RETARD' ? 'EN_RETARD' : 'ECHEANCE_PROCHE', echeance: jour(echeance) })
    marques.controles.push(c.id)
  }
  // Dérogations arrivant à expiration : une alerte par période d'acceptation, au demandeur et à la gouvernance.
  for (const d of derogationsActives) {
    const cfg = await cfgOf(d.organizationId)
    if (!needsExpiryAlert({ statut: d.statut as DerogationStatut, dateFin: d.dateFin }, cfg.derogationAlerteJours, now)) continue
    const jours = joursAvantExpiration(d.dateFin ?? null, now)
    const dests = [...await parRoles(d.organizationId, GOUVERNANCE), ...versDest(users.get(d.demandeurId))]
    ajouter(d.organizationId, dests, { categorie: 'DEROGATION_EXPIRATION', intitule: d.intitule, type: jours < 0 ? 'EN_RETARD' : 'ECHEANCE_PROCHE', echeance: jour(d.dateFin) })
    marques.derogationsExpiration.push(d.id)
    if (!apercu) await auditLog('DEROGATION_EXPIRING', { organizationId: d.organizationId, details: { derogationId: d.id, jours, recipients: new Set(dests.map(x => x.email.toLowerCase())).size } })
  }

  // Homologations à renouveler ou expirées : à la gouvernance, au préparateur et à l'autorité (module actif).
  for (const h of homologations) {
    const cfg = await cfgOf(h.organizationId)
    const type = cfg.homologations ? relanceHomologation(h, now) : null
    if (!type) continue
    const dests = [...await parRoles(h.organizationId, GOUVERNANCE), ...await destsParIds(h.organizationId, [h.preparePar, h.autoriteId].filter((v): v is string => !!v))]
    ajouter(h.organizationId, dests, { categorie: 'HOMOLOGATION_RENOUVELLEMENT', intitule: h.systeme, type, echeance: jour(h.dateFin) })
    marques.homologations.push(h.id)
    if (!apercu) await auditLog('HOMOLOGATION_EXPIRING', { organizationId: h.organizationId, targetId: h.id, targetType: 'homologation', details: { type } })
  }

  // ─── Décisions en attente ───
  for (const p of aVerifier) {
    const cfg = await cfgOf(p.organizationId)
    const depuis = p.realiseeLe ?? p.createdAt
    if (!cfg.controle || !relanceAttenteDue({ depuis, rappelLe: p.rappelLe }, cfg.relances, now)) continue
    // Vérificateur : le contrôleur qui a posé la préconisation, sinon la 2ᵉ ligne ; jamais le responsable.
    const eligibles = (await decideurs(p.organizationId)).filter(m => peutDefinir2eLigne(m.role as UserRole, { secondeLigneActive: cfg.secondeLigne, auditeurHorsDefinition: cfg.auditeurHorsDefinition }) && m.user.id !== p.responsableId)
    const createur = eligibles.filter(m => m.user.id === p.createdById)
    ajouter(p.organizationId, (createur.length ? createur : eligibles).flatMap(m => versDest(m.user)), { categorie: 'PRECONISATION_A_VERIFIER', intitule: p.intitule, type: 'EN_ATTENTE', echeance: jour(depuis) })
    marques.preconisationsAVerifier.push(p.id)
  }
  for (const a of analyses) {
    const cfg = await cfgOf(a.organizationId)
    const depuis = a.soumisLe ?? a.updatedAt
    if (!relanceAttenteDue({ depuis, rappelLe: a.rappelLe }, cfg.relances, now)) continue
    const projet360 = a.methode === 'PROJET_360'
    const ids = approbateursAnalyse((await decideurs(a.organizationId)).map(m => ({ role: m.role, userId: m.user.id })), {
      auteurId: a.userId, projet360, rolesDejaApprouves: sanitizeApprobations(a.approbations).map(x => x.role), acces: a.accesUtilisateurs,
    }, { petiteStructure: cfg.petiteStructure })
    ajouter(a.organizationId, await destsParIds(a.organizationId, ids), { categorie: projet360 ? 'PROJET360_A_APPROUVER' : 'ANALYSE_A_APPROUVER', intitule: a.nom, type: 'EN_ATTENTE', echeance: jour(depuis), chemin: projet360 ? `/projets/${a.id}` : `/analyses/${a.id}` })
    marques.analyses.push(a.id)
  }
  for (const d of derogationsRevue) {
    const cfg = await cfgOf(d.organizationId)
    const depuis = attenteDerogationDepuis(d)
    if (!cfg.derogations || !relanceAttenteDue({ depuis, rappelLe: d.rappelLe }, cfg.relances, now)) continue
    const ids = valideursDerogation((await decideurs(d.organizationId)).map(m => ({ role: m.role, userId: m.user.id })), d, { petiteStructure: cfg.petiteStructure })
    const categorie = d.statut === 'DEMANDEE' ? 'DEROGATION_AVIS' : d.statut === 'DOUBLE_REGARD' ? 'DEROGATION_DOUBLE_REGARD' : 'DEROGATION_VALIDATION'
    ajouter(d.organizationId, await destsParIds(d.organizationId, ids), { categorie, intitule: d.intitule, type: 'EN_ATTENTE', echeance: jour(depuis) })
    marques.derogations.push(d.id)
  }

  // ─── Échéances : contrats TIC, tests de résilience, KRI, documents, campagnes, missions, analyses, invitations ───
  // Porteur reconnu parmi les membres (e-mail ou nom), sinon la gouvernance de l'organisation.
  const parPorteur = async (orgId: string, porteur: string | null) => {
    const cle = (porteur ?? '').trim().toLowerCase()
    const trouves = cle ? (await membres(orgId)).filter(m => m.user.email.toLowerCase() === cle || (m.user.name ?? '').trim().toLowerCase() === cle).flatMap(m => versDest(m.user)) : []
    return trouves.length ? trouves : parRoles(orgId, GOUVERNANCE)
  }
  for (const c of contrats) {
    const cfg = await cfgOf(c.organizationId)
    const type = cfg.reglementaire ? typeEcheance({ echeance: c.dateFin, rappelLe: c.rappelLe, createdAt: c.createdAt }, cfg.relances, now, { joursAvant: PREAVIS_CONTRAT_TIC_JOURS }) : null
    if (!type) continue
    ajouter(c.organizationId, await parRoles(c.organizationId, GOUVERNANCE), { categorie: 'CONTRAT_TIC', intitule: `${c.prestataireNom} — ${c.reference}`, type, echeance: jour(c.dateFin) })
    marques.contratsTic.push(c.id)
  }
  for (const t of tests) {
    const cfg = await cfgOf(t.organizationId)
    const type = cfg.reglementaire ? typeEcheance({ echeance: t.datePrevue, rappelLe: t.rappelLe, createdAt: t.createdAt }, cfg.relances, now) : null
    if (!type) continue
    ajouter(t.organizationId, await parRoles(t.organizationId, GOUVERNANCE), { categorie: 'TEST_RESILIENCE', intitule: t.intitule, type, echeance: jour(t.datePrevue) })
    marques.testsResilience.push(t.id)
  }
  for (const k of kris) {
    const cfg = await cfgOf(k.organizationId)
    if (!cfg.kri) continue
    // Recette n° 45 : dernière mesure en alerte ou critique → responsable du KRI (sinon gouvernance) ; repart à chaque mesure.
    const derniere = k.mesures[0]
    const statutKri = derniere ? evaluerKri(derniere.valeur, { sens: k.sens as KriSens, seuilAlerte: k.seuilAlerte, seuilCritique: k.seuilCritique }) : 'INCONNU'
    if ((statutKri === 'ALERTE' || statutKri === 'CRITIQUE') && relanceAttenteDue({ depuis: derniere!.dateMesure, rappelLe: k.alerteeLe }, cfg.relances, now)) {
      ajouter(k.organizationId, await parPorteur(k.organizationId, k.responsable), { categorie: 'KRI_ALERTE', intitule: k.intitule, type: 'EN_ATTENTE', echeance: jour(derniere!.dateMesure), chemin: `/kri?statut=${statutKri}` })
      marques.kriAlertes.push(k.id)
    }
    // Mesure attendue selon la fréquence du KRI (même calcul que l'échéance d'un contrôle) ; relance du seul retard.
    const attendue = prochaineEcheance(k.frequence as Periodicite, k.mesures[0]?.dateMesure ?? null, k.createdAt)
    if (typeEcheance({ echeance: attendue, rappelLe: k.rappelLe, createdAt: k.createdAt }, cfg.relances, now) !== 'EN_RETARD') continue
    ajouter(k.organizationId, await parPorteur(k.organizationId, k.responsable), { categorie: 'KRI_MESURE', intitule: k.intitule, type: 'EN_RETARD', echeance: jour(attendue) })
    marques.kri.push(k.id)
  }
  // Recette n° 45 : incident à qualifier → qui peut le qualifier dans l'organisation (2ᵉ ligne, ou tout rôle sauf lecteur).
  for (const inc of incidentsAQualifier) {
    const cfg = await cfgOf(inc.organizationId)
    if (!cfg.incidents || !relanceAttenteDue({ depuis: inc.createdAt, rappelLe: inc.rappelLe }, cfg.relances, now)) continue
    const dests = (await membres(inc.organizationId)).filter(m => peutQualifierIncident(m.role, cfg.secondeLigne)).flatMap(m => versDest(m.user))
    ajouter(inc.organizationId, dests.length ? dests : await parRoles(inc.organizationId, ['ADMIN']), { categorie: 'INCIDENT_A_QUALIFIER', intitule: inc.intitule, type: 'EN_ATTENTE', echeance: jour(inc.createdAt), chemin: `/incidents?incident=${inc.id}` })
    marques.incidentsAQualifier.push(inc.id)
  }
  for (const d of documents) {
    const cfg = await cfgOf(d.organizationId)
    const type = cfg.conformite && !remplaces.has(d.id) ? typeEcheance({ echeance: d.dateRevue, rappelLe: d.rappelLe, createdAt: d.createdAt }, cfg.relances, now) : null
    if (!type) continue
    const auteur = d.uploadedBy ? versDest(users.get(d.uploadedBy)) : []
    const membre = auteur.length && (await membres(d.organizationId)).some(m => m.user.email.toLowerCase() === auteur[0].email.toLowerCase())
    ajouter(d.organizationId, membre ? auteur : await parRoles(d.organizationId, GOUVERNANCE), { categorie: 'DOCUMENT_A_REVOIR', intitule: d.titre, type, echeance: jour(d.dateRevue) })
    marques.documents.push(d.id)
  }
  for (const c of campagnes) {
    const cfg = await cfgOf(c.organizationId)
    const type = cfg.controle ? typeEcheance({ echeance: c.dateFin, rappelLe: c.rappelLe, createdAt: c.createdAt }, cfg.relances, now) : null
    if (!type) continue
    const ids = (Array.isArray(c.controleIds) ? c.controleIds : []).filter((v): v is string => typeof v === 'string')
    // Rien à relancer si tous les contrôles du périmètre ont été exécutés depuis le début de la campagne.
    if (!controlesNonExecutes(ids, executionsCampagnes, c.dateDebut ?? c.createdAt).length) continue
    const deuxiemeLigne = (await decideurs(c.organizationId)).filter(m => peutDefinir2eLigne(m.role as UserRole, { secondeLigneActive: cfg.secondeLigne, auditeurHorsDefinition: cfg.auditeurHorsDefinition }))
    ajouter(c.organizationId, deuxiemeLigne.flatMap(m => versDest(m.user)), { categorie: 'CAMPAGNE_CONTROLE', intitule: c.intitule, type, echeance: jour(c.dateFin) })
    marques.campagnes.push(c.id)
  }
  for (const m of missions) {
    const cfg = await cfgOf(m.organizationId)
    const type = cfg.audit ? typeEcheance({ echeance: m.dateDebut, rappelLe: m.rappelLe, createdAt: m.createdAt }, cfg.relances, now) : null
    if (!type) continue
    ajouter(m.organizationId, await parRoles(m.organizationId, AUDIT_ROLES.AUDIT), { categorie: 'MISSION_AUDIT', intitule: m.intitule, type, echeance: jour(m.dateDebut) })
    marques.missionsAudit.push(m.id)
  }
  for (const a of analysesEcheance) {
    const cfg = await cfgOf(a.organizationId)
    const type = typeEcheance({ echeance: a.dateEcheance, rappelLe: a.rappelEcheanceLe, createdAt: a.createdAt }, cfg.relances, now)
    if (!type) continue
    ajouter(a.organizationId, versDest(users.get(a.userId)), { categorie: 'ANALYSE_ECHEANCE', intitule: a.nom, type, echeance: jour(a.dateEcheance) })
    marques.analysesEcheance.push(a.id)
  }
  for (const i of invitations) {
    const cfg = await cfgOf(i.organizationId)
    const type = typeEcheance({ echeance: i.expiresAt, rappelLe: i.rappelLe, createdAt: i.createdAt }, cfg.relances, now, { joursAvant: PREAVIS_INVITATION_JOURS, uneFois: true })
    if (!type) continue
    ajouter(i.organizationId, versDest(users.get(i.invitedById)), { categorie: 'INVITATION', intitule: i.email, type, echeance: jour(i.expiresAt) })
    marques.invitations.push(i.id)
  }
  // Acceptation des risques résiduels par la direction métier (administrateurs à défaut), après approbation.
  for (const a of acceptations) {
    const cfg = await cfgOf(a.organizationId)
    const depuis = a.approuveLe ?? a.updatedAt
    if (!cfg.acceptationRisques || !relanceAttenteDue({ depuis, rappelLe: a.rappelLe }, cfg.relances, now)) continue
    const decid = (await decideurs(a.organizationId)).filter(m => m.user.id !== a.userId)
    const metier = decid.filter(m => m.role === 'DIRECTION_METIER')
    ajouter(a.organizationId, (metier.length ? metier : decid.filter(m => m.role === 'ADMIN')).flatMap(m => versDest(m.user)), { categorie: 'ACCEPTATION_RISQUES', intitule: a.nom, type: 'EN_ATTENTE', echeance: jour(depuis) })
    marques.acceptationsRisques.push(a.id)
  }

  // Projet 360 : demandes de suppression d'un risque en attente — au validateur (RM, ou RSSI si risque cyber),
  // aux administrateurs à défaut.
  for (const r of suppressions) {
    const orgId = r.analyse.organizationId
    if (!orgId || !r.suppressionDemandeeLe) continue
    const cfg = await cfgOf(orgId)
    if (!relanceAttenteDue({ depuis: r.suppressionDemandeeLe, rappelLe: r.suppressionRappelLe }, cfg.relances, now)) continue
    const roles = cfg.petiteStructure ? ['RSSI', 'RISK_MANAGER'] : [validateurSuppression(r.domaine)]
    const dests = await parRoles(orgId, roles)
    ajouter(orgId, dests.length ? dests : await parRoles(orgId, ['ADMIN']), { categorie: 'SUPPRESSION_RISQUE', intitule: `${r.nom} (${r.analyse.nom})`, type: 'EN_ATTENTE', echeance: jour(r.suppressionDemandeeLe), chemin: `/analyses/${r.analyseId}/atelier/1?phase=appreciation` })
    marques.suppressions.push(r.id)
  }

  // RGPD : AIPD requise (≥ 2 critères WP248) non engagée — au DPO, aux administrateurs à défaut.
  const textes = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  for (const t of traitementsAipd) {
    const cfg = await cfgOf(t.organizationId)
    const niveau = piaRequis({ categoriesDonnees: textes(t.categoriesDonnees), categoriesPersonnes: textes(t.categoriesPersonnes), grandeEchelle: t.grandeEchelle, surveillanceSystematique: t.surveillanceSystematique, criteresAipd: textes(t.criteresAipd) }).niveau
    if (!aipdARelancer({ niveau, aipdStatut: t.aipdStatut as StatutAipd | null, depuis: t.createdAt, rappelLe: t.aipdRappelLe }, cfg.relances, now)) continue
    const dpo = await parRoles(t.organizationId, ['DPO'])
    ajouter(t.organizationId, dpo.length ? dpo : await parRoles(t.organizationId, ['ADMIN']), { categorie: 'AIPD_A_REALISER', intitule: t.nom, type: 'EN_ATTENTE', echeance: jour(t.createdAt) })
    marques.aipd.push(t.id)
  }

  // Plan annuel soumis : aux valideurs configurés du type de plan (double regard respecté), module du type actif.
  for (const a of plansSoumis) {
    const cfg = await cfgOf(a.plan.organizationId)
    const type = a.plan.type as TypePlan
    if (!(type === 'AUDIT' ? cfg.audit : cfg.controle)) continue
    const depuis = soumisDepuis(a.historique, a.updatedAt)
    if (!relanceAttenteDue({ depuis, rappelLe: a.rappelLe }, cfg.relances, now)) continue
    const ids = valideursPlanAnnee((await decideurs(a.plan.organizationId)).map(m => ({ role: m.role, userId: m.user.id })), { type, preparePar: a.preparePar }, cfg.planification)
    ajouter(a.plan.organizationId, await destsParIds(a.plan.organizationId, ids), { categorie: 'PLAN_ANNUEL_A_VALIDER', intitule: `${a.plan.nom} — ${a.annee}`, type: 'EN_ATTENTE', echeance: jour(depuis), chemin: `/plans/${a.plan.id}` })
    marques.plansAnnee.push(a.id)
  }

  // Propositions MCP en attente : ancre « analyse » → son auteur, sinon l'administrateur (l'analyse peut être privée) ;
  // autres ancres → gouvernance (module MCP actif).
  const analysesAncres = new Map((await (async () => {
    const ids = [...new Set(propositionsMcp.filter(p => p.targetType === 'ANALYSE').map(p => p.targetId))]
    return ids.length ? prisma.analyse.findMany({ where: { id: { in: ids } }, select: { id: true, userId: true } }) : []
  })()).map(a => [a.id, a.userId]))
  for (const p of propositionsMcp) {
    const cfg = await cfgOf(p.organizationId)
    if (!cfg.mcp || !relanceAttenteDue({ depuis: p.createdAt, rappelLe: p.rappelLe }, cfg.relances, now)) continue
    const auteur = p.targetType === 'ANALYSE' ? analysesAncres.get(p.targetId) : undefined
    let dests = auteur ? await destsParIds(p.organizationId, [auteur]) : []
    if (!dests.length) dests = p.targetType === 'ANALYSE' ? (await administrateurs(p.organizationId)).flatMap(versDest) : await parRoles(p.organizationId, GOUVERNANCE)
    if (!dests.length) continue // personne à prévenir : non marquée, elle sera relancée plus tard
    ajouter(p.organizationId, dests, { categorie: 'PROPOSITION_MCP', intitule: libelleProposition(p), type: 'EN_ATTENTE', echeance: jour(p.createdAt) })
    marques.propositionsMcp.push(p.id)
  }

  // Revues périodiques : prochaine revue 12 mois après la dernière (ou la création) ; relance avant l'échéance puis au retard.
  const revueDue = (o: { derniereRevue: Date | null; createdAt: Date; revueRappelLe: Date | null }, cfg: Config) =>
    typeEcheance({ echeance: echeanceRevue(o.derniereRevue, o.createdAt), rappelLe: o.revueRappelLe, createdAt: o.createdAt }, cfg.relances, now)
  const parRolesOuAdmin = async (orgId: string, roles: string[]) => { const d = await parRoles(orgId, roles); return d.length ? d : parRoles(orgId, ['ADMIN']) }
  for (const x of revuesIa) {
    const cfg = await cfgOf(x.organizationId)
    const type = cfg.registreIa ? revueDue(x, cfg) : null
    if (!type) continue
    // Auteur de la fiche s'il est encore membre, sinon conformité et DPO (administrateurs à défaut).
    const auteur = x.createdBy ? await destsParIds(x.organizationId, [x.createdBy]) : []
    ajouter(x.organizationId, auteur.length ? auteur : await parRolesOuAdmin(x.organizationId, ['CONFORMITE', 'DPO']), { categorie: 'REVUE_SYSTEME_IA', intitule: x.nom, type, echeance: jour(echeanceRevue(x.derniereRevue, x.createdAt)) })
    marques.revuesIa.push(x.id)
  }
  for (const x of revuesTraitements) {
    const cfg = await cfgOf(x.organizationId)
    const type = revueDue(x, cfg)
    if (!type) continue
    ajouter(x.organizationId, await parRolesOuAdmin(x.organizationId, ['DPO']), { categorie: 'REVUE_TRAITEMENT', intitule: x.nom, type, echeance: jour(echeanceRevue(x.derniereRevue, x.createdAt)) })
    marques.revuesTraitements.push(x.id)
  }
  for (const x of revuesProcessus) {
    const cfg = await cfgOf(x.organizationId)
    const type = revueDue(x, cfg)
    if (!type) continue
    ajouter(x.organizationId, await parPorteur(x.organizationId, x.proprietaire), { categorie: 'REVUE_PROCESSUS', intitule: x.nom, type, echeance: jour(echeanceRevue(x.derniereRevue, x.createdAt)) })
    marques.revuesProcessus.push(x.id)
  }
  for (const x of revuesTiers) {
    const cfg = await cfgOf(x.rootOrganizationId)
    const type = revueDue(x, cfg)
    if (!type) continue
    ajouter(x.rootOrganizationId, await parRolesOuAdmin(x.rootOrganizationId, ['RSSI', 'RISK_MANAGER']), { categorie: 'REVUE_TIERS', intitule: x.nom, type, echeance: jour(echeanceRevue(x.derniereRevue, x.createdAt)), chemin: `/tiers/entites?tier=${x.id}` })
    marques.revuesTiers.push(x.id)
  }

  // Évaluations de tiers : soumise → RSSI (administrateurs en petite structure) ; validée → réévaluation à 12 mois, à l'évaluateur.
  for (const ev of evaluationsTiers) {
    const cfg = await cfgOf(ev.organizationId)
    const intitule = `${ev.usage.tierService.tier.nom} — ${ev.usage.tierService.nom} — ${ev.usage.useCase}`
    const chemin = `/tiers/entites?tier=${ev.usage.tierService.tier.id}`
    if (ev.statut === 'SOUMISE') {
      const depuis = ev.soumisLe ?? ev.createdAt
      if (!relanceAttenteDue({ depuis, rappelLe: ev.rappelLe }, cfg.relances, now)) continue
      const rssi = await parRoles(ev.organizationId, cfg.petiteStructure ? ['RSSI', 'ADMIN'] : ['RSSI'])
      ajouter(ev.organizationId, rssi.length ? rssi : await parRoles(ev.organizationId, ['ADMIN']), { categorie: 'EVALUATION_TIERS_A_VALIDER', intitule, type: 'EN_ATTENTE', echeance: jour(depuis), chemin })
    } else {
      const echeance = prochaineEvaluation(ev.valideLe)
      const type = echeance ? typeEcheance({ echeance, rappelLe: ev.rappelLe, createdAt: ev.createdAt }, cfg.relances, now) : null
      if (!type) continue
      const evaluateur = ev.evaluePar ? await destsParIds(ev.organizationId, [ev.evaluePar]) : []
      ajouter(ev.organizationId, evaluateur.length ? evaluateur : await parRoles(ev.organizationId, ['RSSI', 'RISK_MANAGER']), { categorie: 'EVALUATION_TIERS_A_REVOIR', intitule, type, echeance: jour(echeance), chemin })
    }
    marques.evaluationsTiers.push(ev.id)
  }

  // ─── Envoi : un e-mail de synthèse par personne ───
  const orgIds = [...new Set([...boite.values()].flatMap(e => e.items.map(i => i.orgId)))]
  const orgs = new Map((orgIds.length ? await prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, nom: true } }) : []).map(o => [o.id, o.nom]))
  if (apercu) return { boite, orgs }
  let emailsSent = 0, emailsSkipped = 0
  for (const { email, locale, items } of boite.values()) {
    const tries = [...items].sort((a, b) => URGENCE[a.type] - URGENCE[b.type] || (orgs.get(a.orgId) ?? '').localeCompare(orgs.get(b.orgId) ?? ''))
    const mail = relancesEmail(locale, { items: tries.map(({ orgId, ...i }) => ({ ...i, organisation: orgs.get(orgId) ?? '' })), url: appUrl(cheminRelance(tries[0])) })
    const res = await sendEmail({ to: email, subject: mail.subject, text: mail.text, html: mail.html })
    if (res.ok) emailsSent++; else emailsSkipped++
  }

  // ─── Marqueurs anti-doublon ───
  const maj = (ids: string[], f: (ids: string[]) => Promise<unknown>) => (ids.length ? f(ids) : null)
  await Promise.all([
    maj(marques.questionnaires, ids => prisma.questionnaireReponse.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj([...marques.preconisations, ...marques.preconisationsAVerifier], ids => prisma.preconisation.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.plansAction, ids => prisma.planAction.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj([...marques.analyses, ...marques.acceptationsRisques], ids => prisma.analyse.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.analysesEcheance, ids => prisma.analyse.updateMany({ where: { id: { in: ids } }, data: { rappelEcheanceLe: now } })),
    maj(marques.contratsTic, ids => prisma.arrangementTic.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.testsResilience, ids => prisma.testResilience.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.kri, ids => prisma.kri.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.documents, ids => prisma.document.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.campagnes, ids => prisma.campagneControle.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.missionsAudit, ids => prisma.auditMission.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.invitations, ids => prisma.orgInvitation.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.derogations, ids => prisma.derogation.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.constatsAudit, ids => prisma.auditConstat.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.controles, ids => prisma.controle.updateMany({ where: { id: { in: ids } }, data: { alerteeLe: now } })),
    maj(marques.derogationsExpiration, ids => prisma.derogation.updateMany({ where: { id: { in: ids } }, data: { alerteeLe: now } })),
    maj(marques.homologations, ids => prisma.homologation.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.suppressions, ids => prisma.risque.updateMany({ where: { id: { in: ids } }, data: { suppressionRappelLe: now } })),
    maj(marques.aipd, ids => prisma.traitement.updateMany({ where: { id: { in: ids } }, data: { aipdRappelLe: now } })),
    maj(marques.plansAnnee, ids => prisma.planAnnee.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.propositionsMcp, ids => prisma.mcpProposal.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.revuesIa, ids => prisma.systemeIA.updateMany({ where: { id: { in: ids } }, data: { revueRappelLe: now } })),
    maj(marques.revuesTraitements, ids => prisma.traitement.updateMany({ where: { id: { in: ids } }, data: { revueRappelLe: now } })),
    maj(marques.revuesProcessus, ids => prisma.processus.updateMany({ where: { id: { in: ids } }, data: { revueRappelLe: now } })),
    maj(marques.revuesTiers, ids => prisma.tier.updateMany({ where: { id: { in: ids } }, data: { revueRappelLe: now } })),
    maj(marques.evaluationsTiers, ids => prisma.evaluationUsageTiers.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.incidentsAQualifier, ids => prisma.incident.updateMany({ where: { id: { in: ids } }, data: { rappelLe: now } })),
    maj(marques.kriAlertes, ids => prisma.kri.updateMany({ where: { id: { in: ids } }, data: { alerteeLe: now } })),
  ])

  return {
    checked: reponses.length + preconisations.length + plans.length + aVerifier.length + analyses.length + derogationsRevue.length + constats.length + controles.length + derogationsActives.length
      + contrats.length + tests.length + kris.length + documents.length + campagnes.length + missions.length + analysesEcheance.length + acceptations.length + invitations.length + homologations.length + suppressions.length + traitementsAipd.length + plansSoumis.length + propositionsMcp.length + revuesIa.length + revuesTraitements.length + revuesProcessus.length + revuesTiers.length + evaluationsTiers.length + incidentsAQualifier.length,
    reminded: Object.fromEntries(Object.entries(marques).map(([k, v]) => [k, v.length])),
    emailsSent, emailsSkipped,
  }
}

// ─── Page « À traiter » ──────────────────────────────────────────────────────
// Même moteur que les relances, en APERÇU (aucun envoi, aucun marquage) : ce qui attend la personne maintenant, quel que
// soit le dernier rappel. Un passage sert tous les utilisateurs pendant 60 s (calcul à l'échelle de l'instance, comme le cron).
export interface ElementATraiter extends RelanceItem { organisationId: string; organisation: string; lien: string }
const APERCU_TTL_MS = 60_000
let apercuCache: { at: number; data: Promise<{ boite: BoiteRelances; orgs: Map<string, string> }> } | null = null

export async function elementsATraiter(email: string, now: Date = new Date()): Promise<ElementATraiter[]> {
  if (!apercuCache || now.getTime() - apercuCache.at > APERCU_TTL_MS || now.getTime() < apercuCache.at) {
    const data = passageRelances(now, true) as Promise<{ boite: BoiteRelances; orgs: Map<string, string> }>
    apercuCache = { at: now.getTime(), data }
    data.catch(() => { apercuCache = null })
  }
  const { boite, orgs } = await apercuCache.data
  const items = boite.get(email.toLowerCase())?.items ?? []
  return [...items]
    .sort((a, b) => URGENCE[a.type] - URGENCE[b.type] || (a.echeance ?? '9999').localeCompare(b.echeance ?? '9999'))
    .map(({ orgId, ...i }) => ({ ...i, organisationId: orgId, organisation: orgs.get(orgId) ?? '', lien: cheminRelance(i) }))
}

/** Vide le cache de l'aperçu (tests, ou après une action qui change ce qui est à traiter). */
export function invaliderATraiter(): void { apercuCache = null }
