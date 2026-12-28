/**
 * Détermine si un chemin est accessible SANS authentification.
 *
 * Centralise la liste des routes publiques utilisée par le proxy (src/proxy.ts)
 * (`authorized`). En particulier, `/api/health` doit rester public : c'est le
 * endpoint sondé par le healthcheck Docker / les orchestrateurs ; le placer
 * derrière l'auth provoque une redirection 307 et un conteneur « unhealthy ».
 */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname.startsWith('/auth') ||
    pathname === '/' ||
    // Lus par les moteurs de recherche, sans compte (chemins exacts).
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname.startsWith('/api/auth') ||
    // Endpoint de santé — exact (avec slash final optionnel) pour ne pas exposer
    // par erreur une route du type /api/health-internal.
    pathname === '/api/health' ||
    pathname === '/api/health/' ||
    // Endpoints cron (planificateur externe) : auth propre par CRON_SECRET dans le
    // handler, donc exemptés de l'auth par session du proxy.
    pathname.startsWith('/api/cron/') ||
    // API publique v1 : authentification propre par clé d'API (Bearer) dans le
    // handler, donc exemptée de l'auth par session du proxy.
    pathname.startsWith('/api/v1/') ||
    // SCIM 2.0 : provisioning par l'IdP (SailPoint/Azure AD), auth Bearer (clé
    // d'API scope provision) dans le handler → exempté de l'auth par session.
    pathname.startsWith('/api/scim/') ||
    // Serveur MCP : clé d'API Bearer + scope `mcp` + interrupteurs d'instance et d'organisation vérifiés dans le
    // handler → exempté de l'auth par session. Chemin exact : /api/mcp-proposals (validation humaine) reste protégé.
    pathname === '/api/mcp' ||
    pathname === '/api/mcp/' ||
    // Statut démo : lu par la page d'accueil (visiteur anonyme) pour afficher
    // l'encart « mode démonstration ». Ne renvoie aucune donnée sensible.
    pathname === '/api/demo/status' ||
    // Page publique de documentation « déployer ACRA » (cible du bandeau démo).
    // Invitation à rejoindre une organisation (T23) : l'invité peut ne pas avoir de compte ;
    // le jeton (256 bits, haché, usage unique, 7 jours) fait office d'autorisation.
    pathname.startsWith('/invitations/') ||
    pathname.startsWith('/api/invitations/') ||
    pathname === '/deployer' ||
    pathname.startsWith('/legal')
  )
}
