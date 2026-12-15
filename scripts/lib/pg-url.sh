# shellcheck shell=bash
# ─── Connexion PostgreSQL sans secret dans argv — sourcé par acra-snapshot.sh et acra-restore-ha.sh (SEC-4) ───────────
# Une URL postgresql://utilisateur:motdepasse@hote:port/base?sslmode=… ne doit JAMAIS être passée en argument de
# pg_dump / pg_restore / psql (visible dans `ps` et /proc). On la décompose et on transmet les éléments par l'ENVIRONNEMENT
# du seul sous-processus client (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE, PGSSLMODE, PGCONNECT_TIMEOUT) ; avec Docker,
# `-e NOM` (sans valeur) recopie la variable depuis l'environnement du client docker : aucune valeur n'apparaît dans argv.
# Les composantes encodées en pourcent (mot de passe, utilisateur, base) sont décodées. Aucune fonction n'affiche l'URL.

# Image du conteneur client servant à SONDER la version du serveur (SHOW server_version_num) ; alignée sur docker-compose*.yml.
# Les opérations elles-mêmes tournent dans postgres:<majeure du serveur>-alpine (voir pg_docker_prefix).
PG_PROBE_IMAGE="${ACRA_PG_PROBE_IMAGE:-postgres:16-alpine}"
PG_DOCKER_ENV=(-e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE -e PGSSLMODE -e PGCONNECT_TIMEOUT)

# Décodage pourcent → REPLY (code 1 si l'encodage est invalide ou contient %00).
pg_pct_decode() {
  local s="$1"
  case "$s" in *%*) ;; *) REPLY="$s"; return 0 ;; esac
  # Chaque « % » doit être suivi de deux chiffres hexadécimaux, et jamais de 00.
  if printf '%s' "$s" | grep -Eq '%($|.$|[^0-9A-Fa-f]|[0-9A-Fa-f][^0-9A-Fa-f]|00)'; then return 1; fi
  s="${s//\\/\\\\}"
  printf -v REPLY '%b' "${s//%/\\x}"
}

# Décompose une URL postgres(ql):// dans PGU_HOST PGU_PORT PGU_USER PGU_PASS PGU_DB PGU_SSLMODE PGU_TIMEOUT (code 1 si invalide).
pg_url_parse() {
  local url="$1" rest auth hp userinfo="" query="" path="" pair k v
  PGU_HOST=""; PGU_PORT=""; PGU_USER=""; PGU_PASS=""; PGU_DB=""; PGU_SSLMODE=""; PGU_TIMEOUT=""
  case "$url" in postgres://*|postgresql://*) ;; *) return 1 ;; esac
  rest="${url#*://}"; rest="${rest%%#*}"
  case "$rest" in *\?*) query="${rest#*\?}"; rest="${rest%%\?*}" ;; esac
  case "$rest" in */*) auth="${rest%%/*}"; path="${rest#*/}" ;; *) auth="$rest" ;; esac
  case "$auth" in *@*) userinfo="${auth%@*}"; hp="${auth##*@}" ;; *) hp="$auth" ;; esac
  if [ -n "$userinfo" ]; then
    pg_pct_decode "${userinfo%%:*}" || return 1; PGU_USER="$REPLY"
    case "$userinfo" in *:*) pg_pct_decode "${userinfo#*:}" || return 1; PGU_PASS="$REPLY" ;; esac
  fi
  case "$hp" in
    \[*\]*) PGU_HOST="${hp%%]*}"; PGU_HOST="${PGU_HOST#\[}"; hp="${hp#*]}"; PGU_PORT="${hp#:}" ;;
    *:*) PGU_HOST="${hp%%:*}"; PGU_PORT="${hp#*:}" ;;
    *) PGU_HOST="$hp" ;;
  esac
  case "$PGU_PORT" in ""|*[!0-9]*) [ -z "$PGU_PORT" ] || return 1 ;; esac
  pg_pct_decode "$PGU_HOST" || return 1; PGU_HOST="$REPLY"
  pg_pct_decode "$path" || return 1; PGU_DB="$REPLY"
  local IFS='&'
  for pair in $query; do
    k="${pair%%=*}"; v=""; case "$pair" in *=*) v="${pair#*=}" ;; esac
    pg_pct_decode "$v" || return 1; v="$REPLY"
    case "$k" in
      sslmode) case "$v" in disable|allow|prefer|require|verify-ca|verify-full) PGU_SSLMODE="$v" ;; *) return 1 ;; esac ;;
      connect_timeout) case "$v" in ""|*[!0-9]*) return 1 ;; *) PGU_TIMEOUT="$v" ;; esac ;;
    esac
  done
  return 0
}

# Nom de base sûr (jamais pris pour une chaîne de connexion « clé=valeur » ni pour une option).
pg_valid_dbname() { case "$1" in ""|-*|*[!A-Za-z0-9_.\$-]*) return 1 ;; esac; }

# pg_run <url> <base|""> <commande…> : exécute la commande avec les variables PG* dans son seul environnement (sous-shell).
# La base est celle demandée, sinon celle de l'URL. L'entrée et la sortie standard sont transmises telles quelles.
pg_run() {
  local url="$1" db="$2"; shift 2
  pg_url_parse "$url" || { echo "✗ URL PostgreSQL invalide (postgresql://[utilisateur[:motdepasse]@]hôte[:port]/base[?sslmode=…])." >&2; return 10; }
  [ -n "$db" ] || db="$PGU_DB"
  pg_valid_dbname "$db" || { echo "✗ Nom de base PostgreSQL invalide." >&2; return 10; }
  (
    [ -z "$PGU_HOST" ] || export PGHOST="$PGU_HOST"
    [ -z "$PGU_PORT" ] || export PGPORT="$PGU_PORT"
    [ -z "$PGU_USER" ] || export PGUSER="$PGU_USER"
    [ -z "$PGU_PASS" ] || export PGPASSWORD="$PGU_PASS"
    [ -z "$PGU_SSLMODE" ] || export PGSSLMODE="$PGU_SSLMODE"
    [ -z "$PGU_TIMEOUT" ] || export PGCONNECT_TIMEOUT="$PGU_TIMEOUT"
    export PGDATABASE="$db"
    "$@"
  )
}

# Nom de la base d'une URL (décodé), sans secret.
pg_url_dbname() { pg_url_parse "$1" || return 1; printf '%s' "$PGU_DB"; }

# Préfixe de commande client dans un conteneur postgres:<majeure>-alpine (variables PG* transmises par nom, jamais par valeur).
pg_docker_prefix() { PG_PREFIX=(docker run --rm -i --network host "${PG_DOCKER_ENV[@]}" "postgres:$1-alpine"); }
pg_docker_probe_prefix() { PG_PROBE=(docker run --rm -i --network host "${PG_DOCKER_ENV[@]}" "$PG_PROBE_IMAGE"); }
