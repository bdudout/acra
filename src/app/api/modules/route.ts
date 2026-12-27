import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { accesModuleRapports } from '@/lib/rapport-model'
import { lienNis2Visible } from '@/lib/nis2-preparation.server'
import { type UserRole } from '@/lib/permissions'

// GET /api/modules — état EFFECTIF des modules GRC pour l'organisation active
// (politique d'instance déjà appliquée par getOrgConfig). Sert à la navigation.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ registreRisquesActive: false, incidentsActive: false, controlePermanentActive: false, auditInterneActive: false, kriActive: false, reglementaireActive: false, profilsOperationnelsActive: false, projets360Active: false, soaLectureSeuleActive: false })
  const userId = (session.user as { id: string }).id
  const userRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole
  const scope = await getAnalyseScope(userId, userRole)
  const cfg = await getOrgConfig(scope.activeOrgId)
  return NextResponse.json({
    // Rôle EFFECTIF dans l'organisation active : le menu l'affiche ; les droits restent vérifiés par chaque route.
    role: scope.role,
    registreRisquesActive: cfg.registreRisquesActive,
    incidentsActive: cfg.incidentsActive,
    controlePermanentActive: cfg.controlePermanentActive,
    auditInterneActive: cfg.auditInterneActive,
    kriActive: cfg.kriActive,
    reglementaireActive: cfg.reglementaireActive,
    profilsOperationnelsActive: cfg.profilsOperationnelsActive,
    projets360Active: cfg.projets360Active,
    homologationsActive: cfg.homologationsActive,
    recertificationActive: cfg.recertificationActive,
    registreIaActive: cfg.registreIaActive,
    campagnesRcsaActive: cfg.campagnesRcsaActive,
    appetenceActive: cfg.appetenceActive,
    rapportsGrcActive: cfg.rapportsGrcActive,
    // D14d : écran des rapports ouvert (Rapports GRC, ou arrêté réglementaire hors FORCE_OFF d'instance).
    rapportsAccessibles: accesModuleRapports(cfg),
    ropaSousTraitantActive: cfg.ropaSousTraitantActive,
    strategieActive: cfg.strategieActive,
    // SoA ouverte aux rôles en lecture seule : la navigation en déduit l'entrée Conformité (lib/soa-acces.accesEcranSoa).
    soaLectureSeuleActive: cfg.soaLectureSeuleActive,
    // Préparation NIS 2 : lien affiché seulement si l'organisation peut être concernée.
    nis2Visible: await lienNis2Visible(scope.activeOrgId, scope.role, cfg),
  })
}
