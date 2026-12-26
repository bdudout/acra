// Banc d'essai des scripts de mise à jour (update.sh, acra-snapshot.sh, update-agent.sh) : un dépôt git temporaire réel
// (origine nue + clone de travail), un `docker` simulé en tête du PATH et un journal d'appels (AUDIT_LOG).
// Le `docker` simulé est piloté par des fichiers du dossier FAKE_DIR (voir FAKE_DOCKER) — aucun vrai conteneur.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync, rmSync, chmodSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawn, spawnSync, execFileSync } from 'node:child_process'

const REPO = process.cwd()
// Délai d'un lancement : sous la limite des tests (120 s) pour qu'un blocage réel échoue proprement, mais loin des
// ~7 s nominales — à 60 s, la suite complète sur une machine chargée tuait le lanceur en plein retour arrière.
const RUN_TIMEOUT_MS = 110_000
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' }
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' }).trim()

/** `docker` simulé : consigne ses appels et répond selon les fichiers de FAKE_DIR. */
export const FAKE_DOCKER = `#!/bin/bash
echo "$*\${PGHOST:+ [pg \${PGUSER:-}@\$PGHOST:\${PGPORT:-}/\${PGDATABASE:-} ssl=\${PGSSLMODE:-}]}" >> "$AUDIT_LOG"
a="$*"
f() { [ -e "$FAKE_DIR/$1" ]; }
case "$a" in
  *"config --services"*) if f services; then cat "$FAKE_DIR/services"; else printf 'db\\napp\\nscheduler\\nbackup\\nmigrator\\n'; fi ;;
  *"ps --status running --services"*) if f running; then cat "$FAKE_DIR/running"; else printf 'db\\napp\\n'; fi ;;
  *"ps -q app"*) f no_app_container || echo cid123 ;;
  "system df"*) f no_system_df && exit 1; printf 'Images|12.3GB|4.1GB (33%%)\nContainers|1MB|0B (0%%)\nLocal Volumes|8GB|0B (0%%)\nBuild Cache|3GB|3GB\nEvil$(touch /tmp/pwned)|1GB|1GB\n' ;;
  "image ls"*) cat "$FAKE_DIR/images" 2>/dev/null ;;
  "image rm"*) f image_rm_fail && exit 1 ;;
  inspect*) f mounts && cat "$FAKE_DIR/mounts" ;;
  cp\\ *) dest="\${@: -1}"; mkdir -p "$dest"; echo rescued > "$dest/doc1.txt" ;;
  *"compose"*" cp "*) if f rescue_copy_fail_once; then rm "$FAKE_DIR/rescue_copy_fail_once"; exit 1; fi; f rescue_copy_fail && exit 1 ;;
  *"printenv POSTGRES_DB"*) echo acra_rm ;;
  *"df -Pk"*) printf 'Filesystem 1024-blocks Used Available Capacity Mounted\nx 1 1 %s 1%% /\n' "$(cat "$FAKE_DIR/pg_free" 2>/dev/null || echo 99999999)" ;;
  *"psql -U"*|*"psql -d"*)
    sql="\${@: -1}"
    case "$sql" in
      *pg_terminate_backend*) ;;
      *pg_database_size*) cat "$FAKE_DIR/dbsize" 2>/dev/null || echo 1000000 ;;
      *pg_stat_activity*) cat "$FAKE_DIR/activity" 2>/dev/null || echo 0 ;;
      *server_version_num*) echo 160004 ;;
      *"SHOW server_version"*) echo 16.4 ;;
      *"migration_name||checksum"*) printf 'm1abc\nm2def\n' ;;
      *"migration_name FROM"*) echo 20261003110000_x ;;
      *"FROM \"AuditLog\" WHERE"*) cat "$FAKE_DIR/later" 2>/dev/null || echo 2 ;;
      *pg_tables*) cat "$FAKE_DIR/target_tables" 2>/dev/null || echo 0 ;;
      *storageKey*) if [ -e "$FAKE_DIR/verify_keys" ] && [[ "$*" == *__verify_* ]]; then cat "$FAKE_DIR/verify_keys"; else cat "$FAKE_DIR/keys" 2>/dev/null || printf 'org1/doc1/a.pdf\\norg1/doc2/b.pdf\\n'; fi ;;
      *CronVerrou*RETURNING*) f lease_held || echo 'script:sauvegarde-base'; echo 'INSERT 0 1' ;;
      *SELECT*jeton*FROM*CronVerrou*) cat "$FAKE_DIR/lease_marker" 2>/dev/null ;;
      *"CREATE DATABASE"*__verify_*) f verify_create_fail && exit 1 ;;
      *"count(*) FROM"*) t="$(printf '%s' "$sql" | sed 's/.*FROM "\\(.*\\)".*/\\1/')"
        if [ -e "$FAKE_DIR/renamed" ] && [ -e "$FAKE_DIR/rows2_$t" ]; then cat "$FAKE_DIR/rows2_$t"; elif [ -e "$FAKE_DIR/rows_$t" ]; then cat "$FAKE_DIR/rows_$t"; else echo 5; fi ;;
      *"CREATE DATABASE"*__snap_*) [ -e "$FAKE_DIR/clone_fail" ] && exit 1 ;;
      *"FROM pg_database WHERE datname LIKE"*) cat "$FAKE_DIR/dblist" 2>/dev/null ;;
      *"FROM pg_database WHERE datname"*) cat "$FAKE_DIR/clone_exists" 2>/dev/null || echo 1 ;;
      *"RENAME TO"*__failed_*) : > "$FAKE_DIR/renamed" ;;
    esac ;;
  *"pg_restore -U"*|*"pg_restore -d"*) cat > /dev/null; f restore_fail && exit 1 ;;
  *"du -sk"*) cat "$FAKE_DIR/docs_kb" 2>/dev/null || echo 100 ;;
  *"find /app/.data"*) cat "$FAKE_DIR/docs_files" 2>/dev/null || echo 3 ;;
  *"pg_dump"*) if f dump_fail; then printf 'PARTIAL'; exit 1; fi; if f dump; then cat "$FAKE_DIR/dump"; else printf 'PGDMP-FAKE'; fi ;;
  *"pg_restore --list"*) cat > /dev/null; if f list_fail; then exit 1; fi; if f restore_list_many; then exec awk 'BEGIN { print "; Archive"; print "123; 0 0 TABLE DATA public User x"; for (n = 1; n <= 100000; n++) print "999; 0 0 COMMENT public filler-" n }'; elif f restore_list; then cat "$FAKE_DIR/restore_list"; else printf '; Archive\\n123; 0 0 TABLE DATA public User x\\n'; fi ;;
  *acra-docs-restore*) f docs_restore_fail && exit 1
    script=""; while [ "$1" != acra-docs-restore ]; do script="$1"; shift; done
    mkdir -p "$FAKE_DIR/volume/documents"; exec sh -c "$script" acra-docs-restore "$FAKE_DIR/volume/documents" "$3" "$4" "" ;;
  *"run --rm"*"tar"*) f tar_fail && exit 1; src="$FAKE_DIR/volume"; if [ ! -d "$src/documents" ]; then mkdir -p "$src/documents"; echo docs > "$src/documents/doc1.txt"; fi; tar -cf - -C "$src" documents | gzip ;;
  *coherence-documents*) f no_app && exit 1; if f bucket_gap; then echo 'wget: server returned error: HTTP/1.1 409 Conflict' >&2; exit 1; fi; echo '{"ok":true,"references":2,"manquants":0}' ;;
  *api/cron/sauvegarde-base*) f no_app && exit 1; echo '{"ok":true}' ;;
  *wget*) case "$a" in *" -S "*) if f kill_launcher_on_smoke; then kill "-$(cat "$FAKE_DIR/kill_signal" 2>/dev/null || echo TERM)" "$(cat "$FAKE_DIR/kill_launcher_on_smoke")"; rm "$FAKE_DIR/kill_launcher_on_smoke"; fi; if f smoke_fail; then echo 'CI_SMOKE_FAILURE_DETAIL' >&2; else echo "  HTTP/1.1 200 OK" >&2; fi ;; *) if f health_json; then cat "$FAKE_DIR/health_json"; else rev="$(cat "$FAKE_DIR/health_stuck" 2>/dev/null || cat "$FAKE_DIR/served_rev" 2>/dev/null || cat "$FAKE_DIR/health_rev" 2>/dev/null || echo unknown)"; printf '{"status":"ok","db":"connected","version":"x","revision":"%s"}' "$rev"; fi ;; esac ;;
  *"run --rm --no-deps migrator"*) echo "ENV MIGRATOR RESOLVE=\${ACRA_MIGRATE_AUTO_RESOLVE-unset}" >> "$AUDIT_LOG"; if f migrate_fail; then echo 'CI_MIGRATOR_FAILURE_DETAIL' >&2; exit 1; fi ;;
  *"up -d"*) echo "ENV ACRA_VERSION=$ACRA_VERSION ACRA_REVISION=$ACRA_REVISION RESOLVE=\${ACRA_MIGRATE_AUTO_RESOLVE-unset}" >> "$AUDIT_LOG"; f up_fail && exit 1; if [ -n "$ACRA_REVISION" ] && ! f no_serve; then printf '%s' "$ACRA_REVISION" > "$FAKE_DIR/served_rev"; fi ;;
esac
exit 0
`

export interface Instance {
  root: string; work: string; bin: string; fake: string; audit: string
  shaA: string; shaB: string
  run(script: string, args: string[], env?: Record<string, string>): { status: number | null; stdout: string; stderr: string }
  /** Lancement asynchrone : `onSpawn` reçoit le pid du lanceur (conservé par son `exec`). */
  runAsync(script: string, args: string[], onSpawn: (pid: number) => void): Promise<{ status: number | null; signal: NodeJS.Signals | null; stderr: string }>
  calls(): string[]
  fakeFile(name: string, content?: string): void
  read(rel: string): string
  exists(rel: string): boolean
  gitIn(...args: string[]): string
  cleanup(): void
}

/** Origine nue + clone sur la version A (1.0.4) ; la version B (1.0.5) est publiée sur origin/stable. `scripts` : scripts réels à copier. */
export function makeInstance(opts: { scripts?: string[]; extraFiles?: Record<string, string>; targetFiles?: Record<string, string> } = {}): Instance {
  const root = mkdtempSync(path.join(tmpdir(), 'acra-upd-'))
  const origin = path.join(root, 'origin.git'); const work = path.join(root, 'work'); const bin = path.join(root, 'bin'); const fake = path.join(root, 'fake')
  mkdirSync(bin); mkdirSync(fake)
  git(root, 'init', '-q', '--bare', '-b', 'stable', origin)
  const commit = (dir: string, version: string, extra: Record<string, string> = {}) => {
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'acra', version }, null, 2))
    mkdirSync(path.join(dir, 'scripts'), { recursive: true })
    mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true }); copyFileSync(path.join(REPO, 'scripts', 'lib', 'pg-url.sh'), path.join(dir, 'scripts', 'lib', 'pg-url.sh'))
    for (const s of opts.scripts ?? ['update.sh', 'update-lib.sh', 'update-steps.sh', 'acra-snapshot.sh']) { if (existsSync(path.join(REPO, 'scripts', s))) copyFileSync(path.join(REPO, 'scripts', s), path.join(dir, 'scripts', s)); chmodSync(path.join(dir, 'scripts', s), 0o755) }
    for (const [rel, c] of Object.entries({ ...opts.extraFiles, ...extra })) { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), c) }
    git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', `v${version}`)
  }
  git(root, 'clone', '-q', origin, work); git(work, 'checkout', '-q', '-b', 'stable')
  commit(work, '1.0.4'); git(work, 'push', '-q', 'origin', 'stable')
  const shaA = git(work, 'rev-parse', 'HEAD')
  const other = path.join(root, 'other'); git(root, 'clone', '-q', origin, other); git(other, 'checkout', '-q', 'stable')
  commit(other, '1.0.5', { 'CHANGED.txt': 'b', ...opts.targetFiles }); git(other, 'push', '-q', 'origin', 'stable')
  const shaB = git(other, 'rev-parse', 'HEAD')
  writeFileSync(path.join(bin, 'docker'), FAKE_DOCKER, { mode: 0o755 })
  writeFileSync(path.join(bin, 'df'), '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nx 1 1 %s 1%% /\\n" "$(cat "$FAKE_DIR/df_host" 2>/dev/null || echo 99999999)"\n', { mode: 0o755 })
  writeFileSync(path.join(fake, 'served_rev'), shaA)
  const audit = path.join(root, 'calls'); writeFileSync(audit, '')
  const env = (extra: Record<string, string> = {}) => ({ ...process.env, ...GIT_ENV, PATH: `${bin}:${process.env.PATH}`, AUDIT_LOG: audit, FAKE_DIR: fake, ACRA_HEALTH_RETRIES: '2', ACRA_HEALTH_INTERVAL: '0', ...extra })
  return {
    root, work, bin, fake, audit, shaA, shaB,
    run: (script, args, extra) => { const r = spawnSync('bash', [path.isAbsolute(script) ? script : path.join(work, script), ...args], { cwd: work, env: env(extra), encoding: 'utf8', timeout: RUN_TIMEOUT_MS }); return { status: r.status, stdout: r.stdout, stderr: r.stderr } },
    runAsync: (script, args, onSpawn) => new Promise(resolve => {
      const c = spawn('bash', [path.join(work, script), ...args], { cwd: work, env: env() })
      let stderr = ''; c.stderr.on('data', d => { stderr += d }); c.stdout.resume()
      onSpawn(c.pid as number)
      c.on('close', (status, signal) => resolve({ status, signal, stderr }))
    }),
    calls: () => readFileSync(audit, 'utf8').split('\n').filter(Boolean),
    fakeFile: (name, content = '1') => writeFileSync(path.join(fake, name), content),
    read: rel => readFileSync(path.join(work, rel), 'utf8'),
    exists: rel => existsSync(path.join(work, rel)),
    gitIn: (...args) => git(work, ...args),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}
export const listDir = (d: string) => (existsSync(d) ? readdirSync(d) : [])
