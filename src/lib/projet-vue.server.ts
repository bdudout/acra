// ─── Vue d'un projet 360 (serveur) : page de présentation et export PowerPoint ─
// Un seul chargement pour /projets/[id] et /api/projets/[id]/export : description, synthèse et matrice des risques,
// plans d'action (par priorité) et indicateurs (date de mise en service comprise), analyses cyber liées accessibles et
// leurs risques à traiter non importés, droits de validation (mêmes règles que la page de l'analyse : rôle effectif
// dans l'organisation, petite structure, auto-validation mono-utilisateur).
import { SELECT_LIENS_PLAN } from '@/lib/plan-action-ajustement'
import { plansDeLAnalyse } from '@/lib/plan-action-fiche.server'
import { prisma } from '@/lib/prisma'
import { analyseAccessWhere, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { getOrgConfig, optionsStructure } from '@/lib/org-config.server'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import {
  canAcceptResidualRisks, canCreateAnalyse, canEditAnalyse, canManageAccess,
  canSubmitAnalyse, canViewAnalyse, resolveAnalyseRole, type UserRole,
} from '@/lib/permissions'
import { syntheseProjet } from '@/lib/projet-synthese'
import { indicateursProjet } from '@/lib/projet-indicateurs'
import { cyberLiesNonImportes } from '@/lib/projet-cyber-lies'
import { trierPlansParPriorite } from '@/lib/plans-priorite'
import { cotations } from '@/lib/cotation-risque'
import { refsRisquesCotes } from '@/lib/risque-refs'
import { sousSecteursOf } from '@/lib/sous-secteurs'
import { getEbiosData } from '@/lib/ebios-data-i18n'
import type { Locale } from '@/lib/i18n'
import { burndownPlans } from '@/lib/projet-burndown'
import { sanitizeApprobations } from '@/lib/projet360'
import { chargerDroitsApprobation } from '@/lib/droits-approbation.server'
import { analysesCyberDuProjet } from '@/lib/projet360-sources.server'
import { normalizePatterns, PATTERNS_MAX_MAX } from '@/lib/patterns-archi'
import { resumeRisquesResiduels } from '@/lib/acceptation-residuels'
import { riskTreatmentHref } from '@/lib/methodes'

const RISQUE_SELECT = {
  id: true, nom: true, gravite: true, vraisemblance: true, niveauRisque: true, graviteActuelle: true, vraisemblanceActuelle: true,
  niveauActuel: true, graviteResiduelle: true, vraisemblanceResiduelle: true, niveauResiduel: true, taxonomieCode: true, domaine: true,
} as const

export async function chargerVueProjet(id: string, userId: string, instanceRole: UserRole, locale: Locale) {
  const analyse = await prisma.analyse.findFirst({
    where: await analyseAccessWhere(userId, instanceRole, id),
    select: {
      id: true, nom: true, statut: true, secteur: true, sousSecteur: true, sousSecteurs: true, patternsArchi: true, methode: true, deletedAt: true, userId: true, organizationId: true,
      dateEcheance: true, meteoProjet: true, meteoProjetLe: true, createdAt: true, accesUtilisateurs: true, approbations: true, commentaireApprobation: true, approuveLe: true, approbateurId: true,
      risquesResiduelsStatut: true, risquesResiduelsLe: true, risquesResiduelsCommentaire: true,
      user: { select: { name: true, email: true } },
      cadrage: { select: { perimetre: true, objectifsEtude: true } },
      risques: { select: { ...RISQUE_SELECT, sourceRisqueId: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
    },
  })
  if (!analyse || analyse.deletedAt || analyse.methode !== 'PROJET_360') return null
  // Même règle de visibilité que l'analyse (withAccess, n° 63 ; recette 2026-12-16 D-1) : `analyseAccessWhere` ne borne
  // qu'à l'organisation ; un projet privé (brouillon non partagé) reste réservé au propriétaire, aux partages et à
  // l'administrateur, selon le rôle EFFECTIF dans l'organisation du projet. Page et export PPTX passent par ici.
  const role = resolveAnalyseRole(instanceRole, analyse.organizationId, analyse.organizationId ? await getEffectiveRoleForOrg(userId, instanceRole, analyse.organizationId) : null)
  if (!canViewAnalyse({ id: userId, role }, { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs, statut: analyse.statut })) return null
  const orgConfig = await getOrgConfig(analyse.organizationId)
  if (!orgConfig.projets360Active) return null

  const scale = await getEffectiveScaleConfig(analyse.organizationId)
  const ctx = { scale, appetit: orgConfig.appetitRisque }
  const now = new Date()
  const synthese = syntheseProjet(analyse.risques, ctx)

  // Plans rattachés aux risques du projet (terminés compris : avancement), ordonnés par priorité.
  const plansBruts = analyse.organizationId ? await plansDeLAnalyse(analyse.organizationId, await prisma.planAction.findMany({
    where: { organizationId: analyse.organizationId, liens: { some: { type: 'RISQUE_ANALYSE', ref: analyse.id } } },
    select: { id: true, titre: true, statut: true, priorite: true, echeance: true, porteur: true, ...SELECT_LIENS_PLAN },
    take: 500,
  }), analyse.id, { id: userId, role }) : []
  const risqueParId = new Map(analyse.risques.map(r => [r.id, r]))
  const refs = refsRisquesCotes(analyse.risques)
  const plans = trierPlansParPriorite(plansBruts.map(pl => ({
    id: pl.id, titre: pl.titre, statut: pl.statut, priorite: pl.priorite, porteur: pl.porteur, echeance: pl.echeance ? pl.echeance.toISOString() : null,
    risques: pl.liens.flatMap(l => { const r = risqueParId.get(l.targetId); return r ? [{ id: r.id, ref: refs.get(r.id), nom: r.nom, niveau: r.niveauActuel ?? r.niveauRisque }] : [] }),
  })), now)
  const indicateurs = indicateursProjet({
    risques: analyse.risques, ctx, now, miseEnService: analyse.dateEcheance,
    plans: plansBruts.map(pl => ({ statut: pl.statut, echeance: pl.echeance, porteur: pl.porteur, risqueIds: pl.liens.map(x => x.targetId) })),
  })

  // Analyses cyber liées que l'utilisateur peut ouvrir, et leurs risques à traiter pas encore importés.
  const analyses = await analysesCyberDuProjet(userId, instanceRole, analyse)
  const risquesLies = analyses.length ? await prisma.risque.findMany({ where: { analyseId: { in: analyses.map(a => a.id) } }, select: { ...RISQUE_SELECT, analyseId: true }, take: 2000 }) : []
  const cyberLies = cyberLiesNonImportes(
    analyses.map(a => ({ ...a, risques: risquesLies.filter(r => r.analyseId === a.id) })),
    analyse.risques.flatMap(r => (r.sourceRisqueId ? [r.sourceRisqueId] : [])), ctx,
  )

  // Droits : édition, création d'analyse cyber, workflow de validation, acceptation des résiduels.
  const ownership = { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs }
  const sessionUser = { id: userId, role: instanceRole }
  const userWorkflow = { id: userId, role }
  const structure = await optionsStructure(analyse.organizationId)
  const canEdit = canEditAnalyse(userWorkflow, ownership)
  const droits = await chargerDroitsApprobation(userWorkflow, { ...ownership, organizationId: analyse.organizationId }, structure)
  const canCreateCyber = !!analyse.organizationId && canCreateAnalyse(userWorkflow, structure)
  const validation = {
    access: {
      analyseId: analyse.id, statut: analyse.statut, ownerId: analyse.userId, ownerName: analyse.user?.name, ownerEmail: analyse.user?.email,
      currentUserId: userId, currentUserRole: instanceRole,
      canManage: canManageAccess(sessionUser, ownership),
      canSubmit: canSubmitAnalyse(userWorkflow, ownership, structure),
      canEdit,
      canApprove: droits.approuver,
      canAutoValidate: droits.autoValider,
      sansAutreValideur: droits.sansAutreValideur,
      commentaireApprobation: analyse.commentaireApprobation ?? null,
      approuveLe: analyse.approuveLe ? analyse.approuveLe.toISOString() : null,
      approbateurId: analyse.approbateurId ?? null,
      approbations: sanitizeApprobations(analyse.approbations),
    },
    residuels: orgConfig.acceptationRisquesActive ? {
      analyseId: analyse.id, statut: analyse.risquesResiduelsStatut ?? 'EN_ATTENTE',
      le: analyse.risquesResiduelsLe ? analyse.risquesResiduelsLe.toISOString() : null,
      commentaire: analyse.risquesResiduelsCommentaire ?? null,
      statutAnalyse: analyse.statut, resume: resumeRisquesResiduels(analyse.risques, scale), risquesHref: riskTreatmentHref(analyse.id, analyse.methode),
      canAct: canAcceptResidualRisks(userWorkflow, orgConfig.acceptationRisquesActive),
      gelActive: orgConfig.gelApresAcceptationActive, canReopen: canEdit, locale,
    } : undefined,
  }

  // Plans restants : prévu par jalons depuis la création du projet, cible jusqu'à la mise en service.
  const bd = burndownPlans({ plans: plansBruts.map(pl => ({ statut: pl.statut, echeance: pl.echeance })), debut: analyse.createdAt, miseEnService: analyse.dateEcheance, now })
  const iso = (d: Date) => d.toISOString()
  const restants = bd ? {
    total: bd.total, fin: iso(bd.fin), aujourdhui: { date: iso(bd.aujourdhui.date), restants: bd.aujourdhui.restants },
    prevu: bd.prevu.map(x => ({ date: iso(x.date), restants: x.restants })), cible: bd.cible.map(x => ({ date: iso(x.date), restants: x.restants })),
  } : null

  const libelleSousSecteur = new Map((getEbiosData(locale).SOUS_SECTEURS as { id: string; label: string }[]).map(x => [x.id, x.label]))
  const parDomaine = new Map<string, number>()
  for (const r of analyse.risques) parDomaine.set(r.domaine ?? '', (parDomaine.get(r.domaine ?? '') ?? 0) + 1)

  return {
    canEdit, canCreateCyber, validation, plans, scale,
    vue: {
      id: analyse.id, nom: analyse.nom, statut: analyse.statut, secteur: analyse.secteur,
      sousSecteurs: sousSecteursOf(analyse).map(id => libelleSousSecteur.get(id) ?? id),
      patterns: normalizePatterns(analyse.patternsArchi, { max: PATTERNS_MAX_MAX }),
      perimetre: analyse.cadrage?.perimetre ?? null, objectifs: analyse.cadrage?.objectifsEtude ?? null,
      analyses,
      synthese: { ...synthese, principaux: synthese.principaux.map(r => ({ ...r, palier: { label: r.palier.label, couleur: r.palier.couleur } })) },
      matrice: analyse.risques.map(r => ({ id: r.id, ref: refs.get(r.id), nom: r.nom, domaine: r.domaine, ...cotations(r) })),
      scale, indicateurs,
      miseEnService: analyse.dateEcheance ? analyse.dateEcheance.toISOString().slice(0, 10) : null,
      cyberLies, restants,
      meteo: { valeur: analyse.meteoProjet ?? null, le: analyse.meteoProjetLe ? analyse.meteoProjetLe.toISOString() : null },
    },
    parDomaine: [...parDomaine.entries()].map(([domaine, total]) => ({ domaine: domaine || null, total })).sort((a, b) => b.total - a.total),
  }
}
