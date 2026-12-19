import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const script = path.resolve('scripts/deploy-release.sh')
function exercise(previousHash: string, pendingHash: string, snapshot: string | null = null) {
 const dir = mkdtempSync(path.join(tmpdir(), 'acra-deploy-test-'))
 try {
  mkdirSync(path.join(dir, 'bin')); mkdirSync(path.join(dir, '.release-state'))
  writeFileSync(path.join(dir, 'bin/docker'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$AUDIT_LOG"\n', { mode: 0o755 })
  writeFileSync(path.join(dir, 'bin/flock'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  mkdirSync(path.join(dir, 'scripts')); writeFileSync(path.join(dir, 'scripts/acra-snapshot.sh'), '#!/bin/sh\necho "SNAPSHOT $*" >> "$AUDIT_LOG"\n', { mode: 0o755 })
  if (snapshot) writeFileSync(path.join(dir, '.release-state/snapshot'), snapshot + '\n')
  const state = (version: string, hash: string) => `ghcr.io/bdudout/acra@sha256:${'a'.repeat(64)}\n${version}\n${'b'.repeat(40)}\n${hash}\n`
  writeFileSync(path.join(dir, '.release-state/previous'), state('v1.0.0', previousHash))
  writeFileSync(path.join(dir, '.release-state/pending'), state('v1.0.1', pendingHash))
  const log = path.join(dir, 'calls')
  const result = spawnSync('bash', [script, 'rollback'], { cwd: dir, env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, AUDIT_LOG: log }, encoding: 'utf8' })
  return { status: result.status, calls: readFileSync(log, 'utf8') }
 } finally { rmSync(dir, { recursive: true, force: true }) }
}
it('revient à l’image précédente sans rejouer les migrations si le schéma est identique', () => {
 const r = exercise('c'.repeat(64), 'c'.repeat(64))
 expect(r.status).toBe(0)
 expect(r.calls).toContain('--no-deps --wait app')
 expect(r.calls).not.toContain('migrator')
})
it('migrations différentes : restaure le point de restauration (base + documents) puis relance l’image précédente', () => {
 const id = '20261003T101500Z-pre-update-1.0.0'
 const r = exercise('c'.repeat(64), 'd'.repeat(64), id)
 expect(r.status).toBe(0)
 const calls = r.calls.split('\n')
 const restore = calls.findIndex(c => c === `SNAPSHOT restore ${id} --yes`)
 const up = calls.findIndex(c => c.includes('--no-deps --wait app'))
 expect(restore).toBeGreaterThanOrEqual(0)
 expect(up).toBeGreaterThan(restore)
 expect(r.calls).not.toContain('migrator')
})
it('migrations différentes sans point de restauration valide : application arrêtée, aucune restauration', () => {
 for (const bad of [null, '../../etc/passwd']) {
  const r = exercise('c'.repeat(64), 'd'.repeat(64), bad)
  expect(r.status).not.toBe(0)
  expect(r.calls).toContain('stop app')
  expect(r.calls).not.toContain('SNAPSHOT restore')
  expect(r.calls).not.toContain('up -d')
 }
})

// ─── Relecture 1.0.6 : retour par l'image seule, fichiers du serveur, clé de chaînage ───
type Opts = { current?: string; previous?: string; pending?: string; env?: string; failExec?: boolean; files?: (dir: string) => void; revision?: (dir: string) => string }
const IMG = (c: string) => `ghcr.io/bdudout/acra@sha256:${c.repeat(64)}`
const etat = (img: string, version: string, hash: string, rev = 'b'.repeat(40)) => `${img}\n${version}\n${rev}\n${hash}\n`
const git = (dir: string, ...args: string[]) => {
 const r = spawnSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' })
 if (r.status !== 0) throw new Error(r.stderr)
 return r.stdout.trim()
}
function lance(args: string[], o: Opts = {}) {
 const dir = mkdtempSync(path.join(tmpdir(), 'acra-deploy-test-'))
 try {
  mkdirSync(path.join(dir, 'bin')); mkdirSync(path.join(dir, '.release-state')); mkdirSync(path.join(dir, 'scripts'))
  // Faux docker : journalise l'appel et l'image sélectionnée ; `exec` (contrôle de santé) échoue sur demande.
  writeFileSync(path.join(dir, 'bin/docker'), '#!/bin/sh\nprintf "%s [%s]\\n" "$*" "$ACRA_IMAGE" >> "$AUDIT_LOG"\ncase "$*" in *" exec "*) [ -n "$FAIL_EXEC" ] && exit 1;; esac\nexit 0\n', { mode: 0o755 })
  writeFileSync(path.join(dir, 'bin/flock'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  writeFileSync(path.join(dir, 'scripts/acra-snapshot.sh'), '#!/bin/sh\necho "SNAPSHOT $*" >> "$AUDIT_LOG"\n', { mode: 0o755 })
  writeFileSync(path.join(dir, 'scripts/scheduler.sh'), '#!/bin/sh\nhit audit-scellement\n')
  writeFileSync(path.join(dir, 'docker-compose.yml'), 'services: {}\n'); writeFileSync(path.join(dir, 'Caddyfile'), 'max_size 26MB\n')
  if (o.current) writeFileSync(path.join(dir, '.release-state/current'), o.current)
  if (o.previous) writeFileSync(path.join(dir, '.release-state/previous'), o.previous)
  if (o.pending) writeFileSync(path.join(dir, '.release-state/pending'), o.pending)
  if (o.env !== undefined) writeFileSync(path.join(dir, '.env'), o.env)
  const rev = o.revision ? o.revision(dir) : ''
  o.files?.(dir)
  const log = path.join(dir, 'calls'); writeFileSync(log, '')
  const finalArgs = args.map(a => (a === '$REV' ? rev : a))
  const r = spawnSync('bash', [script, ...finalArgs], { cwd: dir, env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, AUDIT_LOG: log, FAIL_EXEC: o.failExec ? '1' : '', AUDIT_CHAIN_KEY: '' }, encoding: 'utf8' })
  const lire = (f: string) => { try { return readFileSync(path.join(dir, '.release-state', f), 'utf8') } catch { return null } }
  return { status: r.status, out: r.stdout + r.stderr, calls: readFileSync(log, 'utf8'), current: lire('current'), rolledBack: lire('rolled-back') }
 } finally { rmSync(dir, { recursive: true, force: true }) }
}

describe('rollback-image : retour à l’image précédente après finalize, sans migrator ni restauration', () => {
 const nouvelle = etat(IMG('e'), 'v1.0.6', 'd'.repeat(64))
 it('schéma identique : relance l’image précédente, contrôle sa santé, met à jour le manifeste', () => {
  const r = lance(['rollback-image'], { current: etat(IMG('e'), 'v1.0.6', 'c'.repeat(64)), previous: etat(IMG('a'), 'v1.0.5', 'c'.repeat(64)) })
  expect(r.status).toBe(0)
  expect(r.calls).toContain(`--no-build --no-deps --wait app [${IMG('a')}]`)
  expect(r.calls).toContain(' exec ')
  expect(r.calls).not.toContain('migrator'); expect(r.calls).not.toContain('SNAPSHOT')
  expect(r.current).toBe(etat(IMG('a'), 'v1.0.5', 'c'.repeat(64)))
  expect(r.rolledBack).toContain('v1.0.6')
 })
 it('migrations différentes : refuse sans --migrations-additives, rien n’est relancé', () => {
  const r = lance(['rollback-image'], { current: nouvelle, previous: etat(IMG('a'), 'v1.0.5', 'c'.repeat(64)) })
  expect(r.status).not.toBe(0)
  expect(r.out).toContain('--migrations-additives')
  expect(r.calls).not.toContain('up -d')
  expect(r.current).toBe(nouvelle)
 })
 it('migrations additives confirmées : image précédente sans migrator ni restauration, reprise SQL rappelée', () => {
  const r = lance(['rollback-image', '--migrations-additives'], { current: nouvelle, previous: etat(IMG('a'), 'v1.0.5', 'c'.repeat(64)) })
  expect(r.status).toBe(0)
  expect(r.calls).not.toContain('migrator'); expect(r.calls).not.toContain('SNAPSHOT')
  expect(r.out).toContain('runbook-exploitation.md')
  expect(r.current).toContain('v1.0.5')
 })
 it('livraison en attente ou aucune version précédente : refus', () => {
  expect(lance(['rollback-image'], { current: nouvelle, previous: nouvelle, pending: nouvelle }).status).not.toBe(0)
  const r = lance(['rollback-image'], { current: nouvelle })
  expect(r.status).not.toBe(0); expect(r.calls).not.toContain('up -d')
 })
 it('image précédente en échec de santé : relance l’image courante, manifeste inchangé', () => {
  const r = lance(['rollback-image'], { current: etat(IMG('e'), 'v1.0.6', 'c'.repeat(64)), previous: etat(IMG('a'), 'v1.0.5', 'c'.repeat(64)), failExec: true })
  expect(r.status).not.toBe(0)
  expect(r.calls).toContain(`--wait app [${IMG('a')}]`)
  expect(r.calls).toContain(`--wait app [${IMG('e')}]`)
  expect(r.current).toContain('v1.0.6')
 })
})

describe('stage : fichiers du serveur alignés sur la révision et clé de chaînage présente', () => {
 const KEY = 'AUDIT_CHAIN_KEY=Zm9vYmFyLWNsZS1zZWNyZXRlLWRlLXRlc3QtMzItb2N0ZXRz\n'
 const commit = (dir: string) => { git(dir, 'init', '-q'); git(dir, 'add', 'scripts', 'docker-compose.yml', 'Caddyfile'); git(dir, 'commit', '-qm', 'r'); return git(dir, 'rev-parse', 'HEAD') }
 const stage = ['stage', IMG('a'), 'v1.0.6', '$REV', 'c'.repeat(64)]
 it('fichiers identiques à la révision et clé présente : le déploiement continue, la clé n’est jamais affichée', () => {
  const r = lance(stage, { env: KEY, revision: commit })
  expect(r.calls).toContain('pull app migrator')
  expect(r.out).not.toContain('Zm9vYmFy')
 })
 it('fichier du serveur différent (scheduler, compose ou Caddyfile) : arrêt avant toute action, commande de synchronisation', () => {
  for (const f of ['scripts/scheduler.sh', 'docker-compose.yml', 'Caddyfile']) {
   const r = lance(stage, { env: KEY, revision: commit, files: dir => writeFileSync(path.join(dir, f), 'ancienne version\n') })
   expect(r.status, f).not.toBe(0)
   expect(r.out).toContain(f)
   expect(r.out).toContain('git checkout')
   expect(r.calls).toBe('')
  }
 })
 it('révision absente du dépôt du serveur : arrêt, invite à git fetch (jamais de pull automatique)', () => {
  const r = lance(['stage', IMG('a'), 'v1.0.6', 'f'.repeat(40), 'c'.repeat(64)], { env: KEY, revision: commit })
  expect(r.status).not.toBe(0)
  expect(r.out).toContain('git fetch')
  expect(r.calls).toBe('')
 })
 it('AUDIT_CHAIN_KEY absente ou vide dans .env : arrêt avant toute action, génération expliquée', () => {
  for (const env of ['', 'AUDIT_CHAIN_KEY=\n', '# AUDIT_CHAIN_KEY=x\n']) {
   const r = lance(stage, { env, revision: commit })
   expect(r.status).not.toBe(0)
   expect(r.out).toContain('openssl rand -base64 32')
   expect(r.calls).toBe('')
  }
 })
})
