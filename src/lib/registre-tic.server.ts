// ─── Registre d'informations TIC — lecture serveur partagée (lot G3b) ─────────
// Requête unique du registre de l'organisation, réutilisée par la page / l'API (GET /api/reglementaire/registre-tic)
// et par l'édition arrêtée R-TIC (lib/rapport-arretes.server) : toujours filtrée sur l'organisation demandée.
import { prisma } from './prisma'

export function chargerArrangementsTic(orgId: string) {
  return prisma.arrangementTic.findMany({ where: { organizationId: orgId }, orderBy: [{ createdAt: 'desc' }] })
}
