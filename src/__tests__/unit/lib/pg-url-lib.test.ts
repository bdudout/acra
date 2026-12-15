// SEC-4 : scripts/lib/pg-url.sh — décomposition d'une URL PostgreSQL (mot de passe encodé en pourcent compris) et
// transmission par l'environnement du sous-processus ; jamais d'URL ni de secret dans argv. Bash réel, aucun client PostgreSQL.
import { describe, it, expect } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import path from 'node:path'

const LIB = path.resolve(__dirname, '../../../../scripts/lib/pg-url.sh')
const sh = (body: string) => spawnSync('bash', ['-c', `set -Eeuo pipefail; . "${LIB}"; ${body}`], { encoding: 'utf8' })
const parse = (url: string) => {
  const r = sh(`pg_url_parse "$1" && printf '%s\\n' "$PGU_HOST" "$PGU_PORT" "$PGU_USER" "$PGU_PASS" "$PGU_DB" "$PGU_SSLMODE" "$PGU_TIMEOUT"`.replace('"$1"', JSON.stringify(url)))
  return { status: r.status, f: r.stdout.split('\n').slice(0, 7) }
}

describe('pg_url_parse', () => {
  it('décompose hôte, port, utilisateur, mot de passe, base et sslmode', () => {
    expect(parse('postgresql://app:secret-pw@pg.example.org:5433/appdb?sslmode=require&connect_timeout=10'))
      .toEqual({ status: 0, f: ['pg.example.org', '5433', 'app', 'secret-pw', 'appdb', 'require', '10'] })
  })
  it('décode les mots de passe encodés en pourcent (@ : / ? # % espace antislash)', () => {
    const r = parse('postgres://us%40er:p%40ss%3Aw%2Ford%3F%23%25%20%5C@db:5432/app')
    expect(r.f.slice(2, 4)).toEqual(['us@er', 'p@ss:w/ord?#% \\'])
  })
  it('accepte un mot de passe contenant « @ » non encodé (dernier @ = séparateur), IPv6, sans port ni identifiants', () => {
    expect(parse('postgresql://u:p@ss@h/db').f.slice(0, 5)).toEqual(['h', '', 'u', 'p@ss', 'db'])
    expect(parse('postgresql://u:pw@[::1]:6432/db').f.slice(0, 2)).toEqual(['::1', '6432'])
    expect(parse('postgresql://h/db').f.slice(0, 5)).toEqual(['h', '', '', '', 'db'])
  })
  it('rejette schéma, encodage, port, sslmode invalides', () => {
    for (const u of ['mysql://x/y', 'postgresql://u:a%zz@h/db', 'postgresql://u:a%@h/db', 'postgresql://u:a%00@h/db', 'postgresql://h:abc/db', 'postgresql://h/db?sslmode=bogus'])
      expect(parse(u).status, u).not.toBe(0)
  })
})

describe('pg_run', () => {
  it('place les variables PG* dans l\'environnement du seul sous-processus, avec le mot de passe décodé', () => {
    const r = sh(`pg_run 'postgresql://app:p%40%2B%3D@h.example:5433/appdb?sslmode=verify-full' other env | grep '^PG' | sort; echo "after:\${PGPASSWORD:-unset}"`)
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toBe('PGDATABASE=other\nPGHOST=h.example\nPGPASSWORD=p@+=\nPGPORT=5433\nPGSSLMODE=verify-full\nPGUSER=app\nafter:unset\n')
  })
  it('ne met aucun secret ni URL dans les arguments des processus lancés (argv, y compris via un conteneur simulé)', () => {
    const r = sh(`pg_docker_prefix 16; pg_run 'postgresql://app:sup3r%40secret@h:5432/appdb' "" bash -c 'printf "%s\\n" "$@"' _ "\${PG_PREFIX[@]:1}"`)
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toContain('-e\nPGPASSWORD\n')
    expect(r.stdout + r.stderr).not.toMatch(/sup3r|secret|postgresql:\/\//)
  })
  it('refuse une URL ou un nom de base invalide (10), sans afficher l\'URL', () => {
    for (const body of [`pg_run 'mysql://u:topsecret@h/d' "" true`, `pg_run 'postgresql://u:topsecret@h/d' 'x host=evil' true`, `pg_run 'postgresql://u:topsecret@h/d' '-x' true`]) {
      const r = sh(body); expect(r.status, body).toBe(10); expect(r.stdout + r.stderr).not.toContain('topsecret')
    }
  })
  it('la sonde de version utilise une image épinglée (pas postgres:alpine)', () => {
    expect(execFileSync('bash', ['-c', `. "${LIB}"; echo "$PG_PROBE_IMAGE"`], { encoding: 'utf8' }).trim()).toBe('postgres:16-alpine')
  })
})
