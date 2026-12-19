// Relecture 1.0.6, constat 4 : une variable lue par l'application mais absente des fichiers compose
// n'atteint jamais le conteneur (ex. SIEM_ALLOWED_HOSTS : un SIEM interne cessait de recevoir).
// Garde : toute variable d'environnement lue dans src/lib et src/app est soit transmise au service
// « app » par un fichier compose, soit listée ci-dessous avec la raison de son absence.
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve('.')
const compose = (f: string) => readFileSync(path.join(root, f), 'utf8')

/** Bloc `environment:` du service `app` d'un fichier compose (indentation à 2 espaces). */
function appEnvironment(text: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex(l => /^ {2}app:\s*$/.test(l))
  if (start < 0) return ''
  const end = lines.findIndex((l, i) => i > start && /^ {2}[a-z][\w-]*:\s*$/.test(l))
  return lines.slice(start, end < 0 ? undefined : end).join('\n')
}

/** Variables volontairement NON transmises par les compose, avec la raison. */
const NON_TRANSMISES: Record<string, string> = {
  NODE_ENV: 'fixée par l’image (Dockerfile)',
  NEXT_RUNTIME: 'positionnée par Next.js',
  VERCEL: 'plateforme Vercel uniquement',
  ACRA_VERSION: 'argument de construction de l’image',
  ACRA_REVISION: 'argument de construction de l’image',
  ACRA_DEPLOY_PROFILE: 'profil « ha » : docker-compose.ha.yml',
  REDIS_OPTIONNEL: 'profil « ha » : docker-compose.ha.yml',
  DOCUMENT_STORAGE: 'profil « ha » : docker-compose.ha.yml (s3) ; local par défaut',
  S3_FORCE_PATH_STYLE: 'profil « ha »', S3_PREFIX: 'profil « ha »', S3_SESSION_TOKEN: 'profil « ha »', S3_SSE: 'profil « ha »', S3_TIMEOUT_MS: 'profil « ha »',
  DOCUMENT_STORAGE_DIR: 'chemin interne ; le volume documents_data est monté sur le chemin par défaut',
  ACRA_UPDATE_DIR: 'chemin interne ; le volume .acra-update est monté sur le chemin par défaut',
  ACRA_DRAIN_FILE: 'chemin interne du drainage (profil « ha »)',
  ACRA_SEED_CONFIRM: 'seed de démonstration, lancé hors du service app',
  ACRA_SEED_ANALYSTE_PASSWORD: 'seed de démonstration', ACRA_SEED_RSSI_PASSWORD: 'seed de démonstration', ACRA_SEED_DIRECTION_PASSWORD: 'seed de démonstration',
  GITHUB_DEPLOY_TOKEN: 'secret de déploiement : jamais dans le conteneur applicatif',
  GITHUB_REPO: 'dépôt des releases, défaut correct', ACRA_ISSUES_REPO: 'fork éventuel, défaut correct',
  SSO_DEBUG: 'journalise des données d’authentification : à activer à la main, jamais par défaut',
  SSO_SAML_ENABLED: 'fonction expérimentale désactivée par défaut',
  // Transmise par le seul overlay démo (et ha). L'ajouter à la base changerait la clé de chiffrement des secrets
  // d'une installation de production qui l'aurait dans .env sans qu'elle soit lue (repli NEXTAUTH_SECRET).
  SECRETS_ENCRYPTION_KEY: 'overlays demo et ha ; à la base, changerait la clé des secrets déjà chiffrés',
}

function lisVariables(dir: string, out = new Set<string>()): Set<string> {
  for (const nom of readdirSync(dir)) {
    const p = path.join(dir, nom)
    if (statSync(p).isDirectory()) { lisVariables(p, out); continue }
    if (!/\.(ts|tsx)$/.test(nom)) continue
    const src = readFileSync(p, 'utf8')
    for (const m of src.matchAll(/\b(?:process\.env|env)\.([A-Z][A-Z0-9_]{2,})\b|\benv\[['"]([A-Z][A-Z0-9_]+)['"]\]/g)) out.add(m[1] ?? m[2])
  }
  return out
}

describe('Variables d’environnement transmises au service app', () => {
  const base = appEnvironment(compose('docker-compose.yml'))
  const tous = ['docker-compose.yml', 'docker-compose.demo.yml', 'docker-compose.ha.yml', 'docker-compose.release.yml', 'docker-compose.production.yml']
    .map(f => appEnvironment(compose(f))).join('\n')

  it('SIEM_ALLOWED_HOSTS et les réglages sans risque sont transmis par la base, vides par défaut', () => {
    for (const v of ['SIEM_ALLOWED_HOSTS', 'LOGIN_IP_MAX_FAILURES', 'DB_POOL_MAX', 'DB_POOL_TIMEOUT_MS', 'DB_POOL_IDLE_MS', 'DB_STATEMENT_TIMEOUT_MS', 'ACRA_FAILED_DB_RETENTION_DAYS', 'ACRA_OFFSITE_MAX_AGE_HOURS', 'AUDIT_CHAIN_KEY']) {
      expect(base, v).toContain(`${v}: \${${v}:-}`)
    }
  })

  it('toute variable lue par src/lib et src/app est transmise ou explicitement écartée', () => {
    const lues = new Set([...lisVariables(path.join(root, 'src/lib')), ...lisVariables(path.join(root, 'src/app'))])
    const manquantes = [...lues].filter(v => !new RegExp(`\\b${v}\\b`).test(tous) && !(v in NON_TRANSMISES)).sort()
    expect(manquantes).toEqual([])
  })
})
