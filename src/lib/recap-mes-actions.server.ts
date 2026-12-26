// ─── Récapitulatif « Mes actions » : collecte et envoi (lot G5b) ────────────────────────────────────────────────────
// Passage quotidien (cron recap-mes-actions). Pour chaque personne active ayant gardé le récapitulatif (User.recapActionsActif) :
//  • organisations : celles auxquelles elle a accès (getAccessibleOrgIds) ; un SUPER_ADMIN : ses seules appartenances
//    directes (jamais toute l'instance) ;
//  • retenues : option golden `recapActions.actif` de l'organisation ET sa fréquence (entrée 'MES-ACTIONS' du catalogue,
//    réglage ADMIN) périodique et due pour la date du dernier récapitulatif traité (une seule date par personne) ;
//  • contenu : actions de l'organisation (gatherActionItems avec le rôle EFFECTIF dans l'organisation) dont elle est
//    porteuse (filtrerMesActions, correspondance de l'organisation) + validations qui lui reviennent (validationsAFaire) ;
//  • UN e-mail par personne, une section par organisation ; rien à dire → pas d'e-mail (le passage est quand même marqué).
// Anti-doublon : le passage est marqué AVANT l'envoi par une écriture conditionnée sur la valeur lue (un passage
// concurrent qui l'a déjà marqué l'emporte) ; échec ou erreur après réservation → marquage annulé. Erreur d'une
// personne isolée (compteur `erreurs`). Bornes par passage : e-mails et personnes (plus anciennement traitées d'abord).
// SMTP inutilisable → sortie propre. Journal d'audit : compteurs du passage, jamais de contenu.
import { frequenceEffective, sanitizeFrequences } from './rapport-catalogue'
import { prisma } from './prisma'
import { getOrgConfig } from './org-config.server'
import { getAccessibleOrgIds, roleSurRessource } from './org-context.server'
import { gatherActionItems } from './action-items.server'
import { validationsAFaire } from './validations-a-faire.server'
import { filtrerMesActions } from './mes-actions'
import { getSmtpSettings, isUsable, sendEmail } from './email'
import { auditLog } from './logger'
import { appUrl } from './org-invitation.server'
import type { UserRole } from './permissions'
import {
  CODE_RAPPORT_RECAP, LIEN_RECAP_MES_ACTIONS, contenuRecap, recapEmail, recapEstDu, type ContenuRecap,
} from './recap-mes-actions'

/** Bornes par passage : e-mails envoyés, personnes traitées (les plus anciennement traitées d'abord ; reprise au passage suivant). */
export const RECAP_EMAILS_MAX = 500
export const RECAP_PERSONNES_MAX = 2000

export interface ResultatRecap {
  ignore?: 'smtp_indisponible'
  utilisateurs: number
  emailsSent: number
  emailsSkipped: number
  conflits: number
  erreurs: number
  plafondAtteint: boolean
}

type Cfg = Awaited<ReturnType<typeof getOrgConfig>>
type Personne = { id: string; name: string | null; email: string; role: string; locale: string | null; recapActionsEnvoyeLe: Date | null }

export async function envoyerRecapsMesActions(now: Date = new Date(), max: number = RECAP_EMAILS_MAX, maxPersonnes: number = RECAP_PERSONNES_MAX): Promise<ResultatRecap> {
  const r: ResultatRecap = { utilisateurs: 0, emailsSent: 0, emailsSkipped: 0, conflits: 0, erreurs: 0, plafondAtteint: false }
  if (!isUsable(await getSmtpSettings())) return { ...r, ignore: 'smtp_indisponible' }

  const configs = new Map<string, Cfg>()
  const config = async (orgId: string) => {
    if (!configs.has(orgId)) configs.set(orgId, await getOrgConfig(orgId))
    return configs.get(orgId)!
  }
  const url = appUrl(LIEN_RECAP_MES_ACTIONS)

  // Un seul lot borné, les plus anciennement traitées d'abord : celles qui restent passent au passage suivant.
  const personnes: Personne[] = await prisma.user.findMany({
    where: {
      isActive: true, recapActionsActif: true,
      // Adresse à vérifier et non vérifiée : jamais d'envoi.
      OR: [{ emailVerificationRequired: false }, { emailVerified: { not: null } }],
    },
    select: { id: true, name: true, email: true, role: true, locale: true, recapActionsEnvoyeLe: true },
    orderBy: [{ recapActionsEnvoyeLe: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }],
    take: maxPersonnes,
  })
  if (personnes.length >= maxPersonnes) r.plafondAtteint = true

  for (const u of personnes) {
    if (r.emailsSent + r.emailsSkipped >= max) { r.plafondAtteint = true; break }
    if (!u.email) continue
    r.utilisateurs++
    const lu = u.recapActionsEnvoyeLe
    let reserve = false
    try {
      const role = u.role as UserRole
      const orgIds = role === 'SUPER_ADMIN'
        ? [...new Set((await prisma.orgMembership.findMany({ where: { userId: u.id }, select: { organizationId: true } })).map(x => x.organizationId))]
        : (await getAccessibleOrgIds(u.id, role)).ids
      // Organisations retenues : récapitulatif actif ET fréquence propre périodique et due pour la date lue.
      const dues: { orgId: string; cfg: Cfg }[] = []
      for (const orgId of orgIds) {
        const cfg = await config(orgId)
        if (!cfg.optionsGolden?.recapActions?.actif) continue
        const frequences = sanitizeFrequences((cfg.rapportsConfig as Record<string, unknown> | undefined)?.frequences)
        if (recapEstDu(frequenceEffective(CODE_RAPPORT_RECAP, frequences), lu, now)) dues.push({ orgId, cfg })
      }
      if (!dues.length) continue

      const noms = new Map((await prisma.organization.findMany({ where: { id: { in: dues.map(e => e.orgId) } }, select: { id: true, nom: true } })).map(o => [o.id, o.nom]))
      const sections: { organisation: string; contenu: ContenuRecap }[] = []
      for (const { orgId, cfg } of dues) {
        const roleOrg = await roleSurRessource(u.id, role, orgId)
        const items = await gatherActionItems(orgId, {
          incidentsActive: cfg.incidentsActive, controlePermanentActive: cfg.controlePermanentActive, auditInterneActive: cfg.auditInterneActive,
          registreRisquesActive: cfg.registreRisquesActive, conformiteActive: cfg.conformiteActive, strategieActive: !!cfg.strategieActive,
          plansPrivesSecondeLigneActive: cfg.plansPrivesSecondeLigneActive,
        }, { userId: u.id, role: roleOrg, scope: { visibleOrgIds: [orgId], isSuperAdmin: false }, correspondance: cfg.optionsGolden.mesActions?.correspondance, mien: { name: u.name, email: u.email } })
        const miennes = filtrerMesActions(items, { name: u.name, email: u.email }, cfg.optionsGolden.mesActions?.correspondance)
        const validations = await validationsAFaire(u.id, role, [orgId])
        const { plafond, horizonJours } = cfg.optionsGolden.recapActions
        const contenu = contenuRecap(miennes, validations, plafond, horizonJours, now)
        if (contenu) sections.push({ organisation: noms.get(orgId) ?? '', contenu })
      }

      // Réservation (« dernier récapitulatif traité », même s'il n'y a rien à dire) : seul le passage qui marque la
      // valeur lue continue.
      const res = await prisma.user.updateMany({ where: { id: u.id, recapActionsEnvoyeLe: lu }, data: { recapActionsEnvoyeLe: now } })
      if (res.count === 0) { r.conflits++; continue }
      reserve = true
      if (!sections.length) continue
      const mail = recapEmail(u.locale, { sections, url })
      const envoi = await sendEmail({ to: u.email, subject: mail.subject, text: mail.text, html: mail.html })
      if (envoi.ok) r.emailsSent++
      else {
        r.emailsSkipped++
        await prisma.user.updateMany({ where: { id: u.id, recapActionsEnvoyeLe: now }, data: { recapActionsEnvoyeLe: lu } })
      }
    } catch {
      r.erreurs++
      if (reserve) await prisma.user.updateMany({ where: { id: u.id, recapActionsEnvoyeLe: now }, data: { recapActionsEnvoyeLe: lu } }).catch(() => undefined)
    }
  }

  await auditLog('RECAP_MES_ACTIONS_ENVOYE', {
    targetType: 'TACHE', targetId: 'recap-mes-actions',
    details: { utilisateurs: r.utilisateurs, emailsSent: r.emailsSent, emailsSkipped: r.emailsSkipped, conflits: r.conflits, erreurs: r.erreurs, plafondAtteint: r.plafondAtteint },
  })
  return r
}
