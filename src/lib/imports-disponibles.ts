// ─── Imports proposés à la personne (PUR) ─────────────────────────────────────
// Une seule page réunit tous les imports ; chacun garde son écran et ses contrôles serveur. On ne montre que ceux que le
// rôle et les modules actifs permettent vraiment. Testé : imports-disponibles.test.ts.
import { isAdminRole, peutGererConformite, peutGererRegistreTic, type UserRole } from './permissions'
import { peutQualifierIncident } from './incident'

export type CleImport = 'tiers' | 'analyses' | 'processus' | 'contrats' | 'incidents' | 'conformite' | 'entites' | 'utilisateurs'

export function importsDisponibles({ role, roleCompte, peutCreerAnalyse, modules }: {
  role: UserRole; roleCompte: UserRole; peutCreerAnalyse: boolean
  modules: { incidentsActive: boolean; reglementaireActive: boolean; conformiteActive: boolean; secondeLigneActive: boolean }
}): { cle: CleImport; href: string }[] {
  const tous: [CleImport, string, boolean][] = [
    ['tiers', '/tiers/entites', peutGererRegistreTic(role)],
    ['analyses', '/analyses?import=1', peutCreerAnalyse],
    ['processus', '/processus', isAdminRole(role)],
    ['contrats', '/registre-tic', modules.reglementaireActive && peutGererRegistreTic(role)],
    ['incidents', '/incidents', modules.incidentsActive && peutQualifierIncident(role, modules.secondeLigneActive)],
    ['conformite', '/conformite', modules.conformiteActive && peutGererConformite(role)],
    ['entites', '/configuration/entites', isAdminRole(role)],
    ['utilisateurs', '/admin/users', isAdminRole(roleCompte)],
  ]
  return tous.filter(([, , ok]) => ok).map(([cle, href]) => ({ cle, href }))
}
