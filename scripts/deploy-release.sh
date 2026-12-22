#!/usr/bin/env bash
# Serveur Linux : déploiement d'une image stable déjà qualifiée, sans git pull ni build.
set -Eeuo pipefail
umask 077
mode="${1:-}"
state_dir=".release-state"
mkdir -p "$state_dir"
exec 9>"$state_dir/deploy.lock"
flock -n 9 || { echo 'Un déploiement est déjà en cours.' >&2; exit 1; }
compose=(docker compose --env-file .env -f docker-compose.yml -f docker-compose.demo.yml -f docker-compose.release.yml)
# Points de restauration (scripts/acra-snapshot.sh, docs/specs/sauvegarde-rollback-spec.md) : mêmes fichiers compose.
snapshot() { ACRA_COMPOSE_FILES="--env-file .env -f docker-compose.yml -f docker-compose.demo.yml -f docker-compose.release.yml" ACRA_BACKUP_DIR="$state_dir/backups" ACRA_RUN_OWNER=1 bash scripts/acra-snapshot.sh "$@"; }
SNAP_RE='^[0-9]{8}T[0-9]{6}Z-pre-update-[0-9A-Za-z.+-]{1,40}$'
load_state() {
  local file="$1"
  # Fichiers générés par ce script exclusivement, sans valeur saisie librement.
  read -r ACRA_IMAGE < "$file"
  VERSION="$(sed -n '2p' "$file")"
  REVISION="$(sed -n '3p' "$file")"
  MIGRATIONS_HASH="$(sed -n '4p' "$file")"
  export ACRA_IMAGE
}
validate() {
  [[ "$ACRA_IMAGE" =~ ^ghcr\.io/bdudout/acra@sha256:[a-f0-9]{64}$ ]]
  [[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
  [[ "$REVISION" =~ ^[a-f0-9]{40}$ && "$MIGRATIONS_HASH" =~ ^[a-f0-9]{64}$ ]]
}
check_health() {
  "${compose[@]}" exec -T -e EXPECT_VERSION="$VERSION" -e EXPECT_REVISION="$REVISION" app node -e '
    fetch("http://127.0.0.1:3000/api/health").then(async r => {
      const h = await r.json(); if (!r.ok || h.status !== "ok" || h.db !== "connected" || h.version !== process.env.EXPECT_VERSION || h.revision !== process.env.EXPECT_REVISION) process.exit(1)
    }).catch(() => process.exit(1))'
}
rollback() {
  [[ -f "$state_dir/previous" && -f "$state_dir/pending" ]] || { "${compose[@]}" stop app; echo 'Aucune version précédente qualifiée ; application arrêtée, intervention requise.' >&2; return 1; }
  if [[ "$(sed -n '4p' "$state_dir/previous")" != "$(sed -n '4p' "$state_dir/pending")" ]]; then
    # Les migrations ont changé : l'ancienne image ne lit plus la base migrée. On restaure le point de restauration
    # (base + documents) créé avant la migration, puis on relance l'image précédente.
    local snap_id=""
    [[ -f "$state_dir/snapshot" ]] && snap_id="$(head -c 100 "$state_dir/snapshot" | tr -d '\r\n')"
    if [[ ! "$snap_id" =~ $SNAP_RE ]]; then
      echo 'Migrations différentes et aucun point de restauration valide : restauration manuelle requise, application arrêtée.' >&2
      "${compose[@]}" stop app
      return 1
    fi
    "${compose[@]}" stop app scheduler cron || true
    snapshot restore "$snap_id" --yes || {
      echo 'Restauration du point en échec : application arrêtée, procédure manuelle (docs/runbook-exploitation.md § 6).' >&2
      "${compose[@]}" stop app
      return 1
    }
  fi
  load_state "$state_dir/previous"
  validate
  "${compose[@]}" up -d --no-build --no-deps --wait app
  check_health
  "${compose[@]}" up -d --no-build --no-deps caddy scheduler cron
  cp "$state_dir/previous" "$state_dir/current"
  rm -f "$state_dir/pending"
  echo 'Version précédente restaurée ; déploiement considéré en échec.'
}
# Fichiers lus SUR LE SERVEUR (non contenus dans l'image) : ils doivent être ceux de la révision déployée,
# sinon la nouvelle image tourne avec un planificateur, des compose ou un Caddyfile périmés (relecture 1.0.6).
# Comparaison par git avec la révision du manifeste, sans jamais modifier l'arbre (aucun pull automatique).
SERVER_FILES=(scripts 'docker-compose*.yml' Caddyfile)
check_server_files() {
  local sync="git fetch origin && git checkout $REVISION -- scripts 'docker-compose*.yml' Caddyfile"
  if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "Le répertoire de déploiement n'est pas un dépôt git : impossible de vérifier scripts/, docker-compose*.yml et Caddyfile." >&2
    echo "Synchroniser ces fichiers sur la révision $REVISION, puis relancer." >&2
    return 1
  fi
  if ! git cat-file -e "$REVISION^{commit}" 2>/dev/null; then
    echo "Révision $REVISION ($VERSION) absente du dépôt du serveur. Synchroniser les fichiers du serveur, puis relancer :" >&2
    echo "  $sync" >&2
    return 1
  fi
  local ecarts
  ecarts="$(git diff --name-only "$REVISION" -- "${SERVER_FILES[@]}")"
  if [[ -n "$ecarts" ]]; then
    echo "Fichiers du serveur différents de la révision $REVISION ($VERSION) :" >&2
    sed 's/^/  /' <<< "$ecarts" >&2
    echo "Les synchroniser (aucune mise à jour automatique), puis relancer :" >&2
    echo "  git checkout $REVISION -- scripts 'docker-compose*.yml' Caddyfile" >&2
    return 1
  fi
}
# Clé de chaînage du journal d'audit : obligatoire en mode release (démo/production) avant le premier scellement.
# Seule sa PRÉSENCE est testée ; la valeur n'est jamais lue dans une variable affichée ni journalisée.
check_audit_key() {
  [[ -n "${AUDIT_CHAIN_KEY:-}" ]] && return 0
  [[ -f .env ]] && grep -Eq '^[[:space:]]*(export[[:space:]]+)?AUDIT_CHAIN_KEY=["'"'"']?[^"'"'"'[:space:]#]' .env && return 0
  echo 'AUDIT_CHAIN_KEY absente de .env : le journal d'"'"'audit serait chaîné sans clé secrète.' >&2
  echo 'Générer la clé UNE fois, la conserver au coffre, puis l'"'"'ajouter à .env (mode 600) sans l'"'"'afficher :' >&2
  echo '  printf "AUDIT_CHAIN_KEY=%s\n" "$(openssl rand -base64 32)" >> .env' >&2
  echo 'Ne jamais la changer ensuite (docs/runbook-exploitation.md).' >&2
  return 1
}
rollback_image() {
  # Retour par l'IMAGE SEULE après finalize : la base et les documents sont conservés (aucune restauration,
  # aucun migrator). Possible seulement si les migrations apparues depuis sont additives (runbook § retour arrière).
  [[ ! -f "$state_dir/pending" ]] || { echo 'Une livraison attend une recette : utiliser « rollback ».' >&2; return 1; }
  [[ -f "$state_dir/current" && -f "$state_dir/previous" ]] || { echo 'Aucune version précédente qualifiée : retour par l'"'"'image impossible.' >&2; return 1; }
  local cur_hash prev_hash
  cur_hash="$(sed -n '4p' "$state_dir/current")"; prev_hash="$(sed -n '4p' "$state_dir/previous")"
  load_state "$state_dir/previous"
  validate || { echo 'Manifeste de la version précédente invalide.' >&2; return 1; }
  if [[ "$cur_hash" != "$prev_hash" && "${1:-}" != "--migrations-additives" ]]; then
    echo "Les migrations ont changé depuis $VERSION. Vérifier qu'elles sont toutes additives (notes de version)," >&2
    echo 'puis relancer avec --migrations-additives. Sinon : restauration (dernier recours, perd les écritures postérieures).' >&2
    return 1
  fi
  "${compose[@]}" config --quiet
  if ! { "${compose[@]}" up -d --no-build --no-deps --wait app && check_health; }; then
    echo "L'image $VERSION ne démarre pas sainement : relance de l'image courante." >&2
    load_state "$state_dir/current"
    "${compose[@]}" up -d --no-build --no-deps --wait app || true
    return 1
  fi
  "${compose[@]}" up -d --no-build --no-deps caddy scheduler cron
  cp "$state_dir/current" "$state_dir/rolled-back"
  cp "$state_dir/previous" "$state_dir/current"
  echo "Retour à $VERSION par l'image seule : base et documents conservés, aucune migration rejouée."
  if [[ "$cur_hash" != "$prev_hash" ]]; then
    echo "Noter l'heure UTC du retour : à la prochaine montée de version, jouer la reprise SQL décrite dans"
    echo "docs/runbook-exploitation.md (« Retour arrière d'une release en mode image »)."
  fi
}
case "$mode" in
  rollback)
    load_state "$state_dir/pending"
    rollback
    exit 0
    ;;
  rollback-image)
    rollback_image "${2:-}"
    exit $?
    ;;
  finalize)
    load_state "$state_dir/pending"
    validate
    check_health
    "${compose[@]}" up -d --no-build --no-deps scheduler cron
    mv "$state_dir/pending" "$state_dir/current"
    snapshot prune >/dev/null 2>&1 || true
    echo 'Release confirmée après recette publique.'
    exit 0
    ;;
  stage)
    ACRA_IMAGE="${2:-}" VERSION="${3:-}" REVISION="${4:-}" MIGRATIONS_HASH="${5:-}"
    export ACRA_IMAGE
    validate || { echo 'Paramètres de release invalides.' >&2; exit 1; }
    [[ ! -f "$state_dir/pending" ]] || { echo 'Une livraison attend une recette ou une restauration.' >&2; exit 1; }
    check_server_files || exit 1
    check_audit_key || exit 1
    ;;
  *) echo 'Usage : deploy-release.sh stage IMAGE VERSION SHA MIGRATIONS_HASH | finalize | rollback | rollback-image [--migrations-additives]' >&2; exit 1 ;;
esac
"${compose[@]}" config --quiet
if [[ ! -f "$state_dir/current" && -n "$("${compose[@]}" ps -q app)" ]]; then
  echo 'Installation existante sans manifeste : sauvegarder base et fichiers, puis qualifier la migration initiale manuellement.' >&2
  exit 1
fi
"${compose[@]}" pull app migrator
# Ne pas arrêter une instance si l'image n'est pas disponible.
[[ ! -f "$state_dir/current" ]] || cp "$state_dir/current" "$state_dir/previous"
printf '%s\n' "$ACRA_IMAGE" "$VERSION" "$REVISION" "$MIGRATIONS_HASH" > "$state_dir/pending"
trap 'echo "Échec du déploiement." >&2; rollback || true; exit 1' ERR
"${compose[@]}" up -d --wait db
"${compose[@]}" stop app scheduler cron
# Point de restauration vérifié (base au format custom + documents + clone), application déjà arrêtée.
prev_version="unknown"
[[ -f "$state_dir/previous" ]] && prev_version="$(sed -n '2p' "$state_dir/previous" | sed 's/^v//')"
snap_out="$(snapshot create --reason pre-update --from-version "$prev_version" --to-version "${VERSION#v}")"
snap_id="$(printf '%s\n' "$snap_out" | tail -1)"
[[ "$snap_id" =~ $SNAP_RE ]] || { echo 'Identifiant de point de restauration illisible.' >&2; false; }
printf '%s\n' "$snap_id" > "$state_dir/snapshot"
# Migration explicite : aucun marquage automatique d'une migration en échec.
"${compose[@]}" run --rm --no-deps migrator
"${compose[@]}" up -d --no-build --no-deps --wait app
check_health
"${compose[@]}" up -d --no-build --no-deps caddy
trap - ERR
echo 'Image saine ; recette publique obligatoire avant finalize.'
